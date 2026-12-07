"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireTournamentAdmin } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";
import type { AuctionStatus } from "@/lib/types";

const uuid = z.string().uuid();

function paths(tid: string, slug: string) {
  revalidatePath(`/admin/tournaments/${tid}/auction`);
  revalidatePath(`/tournaments/${slug}`, "layout");
}

export async function saveAuctionSettings(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  if (!uuid.safeParse(tid).success) return fail("Invalid tournament.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const when = str(form, "scheduled_at");
  const increment = Number(str(form, "bid_increment"));
  if (!Number.isInteger(increment) || increment <= 0) return fail("Bid increment must be a positive whole number.");
  let scheduledIso: string | null = null;
  if (when) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when)) return fail("Invalid date/time.");
    scheduledIso = new Date(`${when}:00+05:30`).toISOString();
  }
  const { data: existing } = await supabase.from("auctions").select("status").eq("tournament_id", tid).maybeSingle<{ status: AuctionStatus }>();
  const { error } = await supabase.rpc("set_auction_status", {
    p_tournament: tid,
    p_status: existing?.status ?? "scheduled",
    p_scheduled_at: scheduledIso,
  });
  if (error) return fail(dbError(error));
  const { error: incErr } = await supabase.from("auctions").update({ bid_increment: increment }).eq("tournament_id", tid);
  if (incErr) return fail(dbError(incErr));
  paths(tid, tournament.slug);
  return ok("Auction settings saved. Players and owners are notified of the date.");
}

export async function generateLots(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  if (!uuid.safeParse(tid).success) return fail("Invalid tournament.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { data, error } = await supabase.rpc("generate_auction_lots", { p_tournament: tid });
  if (error) return fail(dbError(error));
  paths(tid, tournament.slug);
  return ok(data ? `${data} players added to the auction queue.` : "No new approved players to add.");
}

export async function setAuctionStatus(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const status = str(form, "status") as AuctionStatus;
  if (!uuid.safeParse(tid).success || !["live", "paused", "completed", "scheduled"].includes(status)) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { error } = await supabase.rpc("set_auction_status", { p_tournament: tid, p_status: status, p_scheduled_at: null });
  if (error) return fail(dbError(error));
  paths(tid, tournament.slug);
  return ok(`Auction ${status}.`);
}

export async function openLot(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const lot = str(form, "lot_id");
  if (!uuid.safeParse(tid).success || !uuid.safeParse(lot).success) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { error } = await supabase.rpc("open_lot", { p_lot: lot });
  if (error) return fail(dbError(error));
  paths(tid, tournament.slug);
  return ok("Player is on the block.");
}

export async function closeLot(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const lot = str(form, "lot_id");
  const result = str(form, "result");
  if (!uuid.safeParse(tid).success || !uuid.safeParse(lot).success || !["sold", "unsold"].includes(result)) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { error } = await supabase.rpc("close_lot", { p_lot: lot, p_result: result });
  if (error) return fail(dbError(error));
  paths(tid, tournament.slug);
  return ok(result === "sold" ? "SOLD!" : "Marked unsold.");
}

export async function removeLot(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const lot = str(form, "lot_id");
  if (!uuid.safeParse(tid).success || !uuid.safeParse(lot).success) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { error } = await supabase.from("auction_lots").delete().eq("id", lot).eq("status", "queued");
  if (error) return fail(dbError(error));
  paths(tid, tournament.slug);
  return ok("Removed from queue.");
}

export async function moveLot(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const lot = str(form, "lot_id");
  const dir = str(form, "dir");
  if (!uuid.safeParse(tid).success || !uuid.safeParse(lot).success || !["up", "down"].includes(dir)) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { data } = await supabase.from("auction_lots").select("id, lot_order").eq("tournament_id", tid).eq("status", "queued").order("lot_order");
  const list = (data as { id: string; lot_order: number }[]) ?? [];
  const i = list.findIndex((l) => l.id === lot);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return ok();
  const a = list[i]!;
  const b = list[j]!;
  const r1 = await supabase.from("auction_lots").update({ lot_order: b.lot_order }).eq("id", a.id);
  const r2 = await supabase.from("auction_lots").update({ lot_order: a.lot_order }).eq("id", b.id);
  if (r1.error || r2.error) return fail(dbError(r1.error ?? r2.error));
  paths(tid, tournament.slug);
  return ok();
}
