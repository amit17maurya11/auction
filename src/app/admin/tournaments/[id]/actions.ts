"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireTournamentAdmin } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";
import { parseTournamentForm } from "@/lib/admin/tournament-form";
import { isOwnStorageUrl } from "@/lib/admin/data";
import type { TournamentStatus } from "@/lib/types";

const id = z.string().uuid();

export async function updateTournament(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  if (!id.safeParse(tid).success) return fail("Invalid tournament.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const parsed = parseTournamentForm(form);
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const banner = str(form, "banner_url");
  if (banner && !isOwnStorageUrl(banner, "tournament-assets")) return fail("Invalid banner image.");
  const paymentQr = str(form, "payment_qr_url");
  if (paymentQr && !isOwnStorageUrl(paymentQr, "tournament-assets")) return fail("Invalid payment QR image.");
  const { error } = await supabase
    .from("tournaments")
    .update({ ...parsed.data, banner_url: banner || null, payment_qr_url: paymentQr || null })
    .eq("id", tid);
  if (error) return fail(error.code === "23505" ? "That URL slug is already taken." : dbError(error));
  revalidatePath(`/admin/tournaments/${tid}`, "layout");
  revalidatePath(`/tournaments/${tournament.slug}`, "layout");
  revalidatePath(`/tournaments/${parsed.data.slug}`, "layout");
  return ok("Tournament saved.");
}

const STATUSES: TournamentStatus[] = ["draft", "registration", "auction", "ongoing", "completed"];

export async function setTournamentStatus(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const status = str(form, "status") as TournamentStatus;
  if (!id.safeParse(tid).success || !STATUSES.includes(status)) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const patch: { status: TournamentStatus; registration_open?: boolean } = { status };
  if (status !== "registration") patch.registration_open = false;
  const { error } = await supabase.from("tournaments").update(patch).eq("id", tid);
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${tid}`, "layout");
  revalidatePath(`/tournaments/${tournament.slug}`, "layout");
  return ok(`Status changed to ${status}.`);
}

export async function toggleRegistration(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  if (!id.safeParse(tid).success) return fail("Invalid tournament.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const open = str(form, "open") === "1";
  const patch = open
    ? { registration_open: true, status: tournament.status === "draft" ? ("registration" as const) : tournament.status }
    : { registration_open: false };
  if (open && patch.status !== "registration") return fail("Registration can only be opened before the auction starts.");
  const { error } = await supabase.from("tournaments").update(patch).eq("id", tid);
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${tid}`, "layout");
  revalidatePath(`/tournaments/${tournament.slug}`, "layout");
  return ok(open ? "Registration opened." : "Registration closed.");
}
