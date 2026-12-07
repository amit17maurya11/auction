"use server";

import { revalidatePath } from "@/lib/revalidate";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";
import { formatMoney } from "@/lib/format";
import { runBotWar, teamStates } from "@/lib/team/simulator";
import type { SimPlayer, SimSession, SimTeam } from "@/lib/types";

// NOTE: every write here targets sim_* tables only. Practice results can
// never modify real tournaments, auctions, bids or squads.

async function load(supabase: SupabaseClient, id: string) {
  const [{ data: session }, { data: teams }, { data: players }] = await Promise.all([
    supabase.from("sim_sessions").select("*").eq("id", id).maybeSingle<SimSession>(),
    supabase.from("sim_teams").select("*").eq("session_id", id),
    supabase.from("sim_players").select("*").eq("session_id", id).order("lot_order"),
  ]);
  if (!session) return null;
  const ps = (players as SimPlayer[]) ?? [];
  const minBase = ps.length ? Math.min(...ps.map((p) => p.base_price)) : 0;
  return { session, teams: (teams as SimTeam[]) ?? [], players: ps, minBase };
}
type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>;

function sessionId(form: FormData) {
  const r = z.string().uuid().safeParse(str(form, "id"));
  return r.success ? r.data : null;
}

/** Persist bot bids for the current player and update its leader. */
async function applyBots(supabase: SupabaseClient, s: Loaded, player: SimPlayer) {
  const states = teamStates(s.session, s.teams, s.players, s.minBase);
  const war = runBotWar(player, s.session, states, s.minBase, player.current_bid, player.current_team_id);
  if (war.bids.length === 0) return null;
  const { error } = await supabase
    .from("sim_bids")
    .insert(war.bids.map((b) => ({ session_id: s.session.id, sim_player_id: player.id, sim_team_id: b.sim_team_id, amount: b.amount })));
  if (error) return error;
  const { error: uErr } = await supabase
    .from("sim_players")
    .update({ current_bid: war.currentBid, current_team_id: war.leader })
    .eq("id", player.id);
  player.current_bid = war.currentBid;
  player.current_team_id = war.leader;
  return uErr;
}

/** Opens the next queued player (or completes the session). */
async function openNext(supabase: SupabaseClient, s: Loaded) {
  const next = s.players.find((p) => p.status === "queued");
  const userState = teamStates(s.session, s.teams, s.players, s.minBase).find((t) => t.team.is_user);
  const botsCanBuy = teamStates(s.session, s.teams, s.players, s.minBase).some((t) => !t.team.is_user && t.maxBid > 0);
  if (!next || (!botsCanBuy && (!userState || userState.maxBid === 0))) {
    // unsold leftovers stay queued → mark unsold for the report
    await supabase.from("sim_players").update({ status: "unsold" }).eq("session_id", s.session.id).eq("status", "queued");
    await supabase
      .from("sim_sessions")
      .update({ status: "completed", current_player_id: null, completed_at: new Date().toISOString() })
      .eq("id", s.session.id);
    return null;
  }
  await supabase.from("sim_players").update({ status: "live" }).eq("id", next.id);
  next.status = "live";
  await supabase.from("sim_sessions").update({ status: "live", current_player_id: next.id }).eq("id", s.session.id);
  s.session.current_player_id = next.id;
  await applyBots(supabase, s, next);
  return next;
}

/** Closes the live player: sold to the leader, or unsold if nobody bid. */
async function closeCurrent(supabase: SupabaseClient, s: Loaded) {
  const cur = s.players.find((p) => p.id === s.session.current_player_id && p.status === "live");
  if (!cur) return;
  if (cur.current_team_id && cur.current_bid !== null) {
    await supabase
      .from("sim_players")
      .update({ status: "sold", sold_to_team_id: cur.current_team_id, sold_price: cur.current_bid })
      .eq("id", cur.id);
    cur.status = "sold";
    cur.sold_to_team_id = cur.current_team_id;
    cur.sold_price = cur.current_bid;
  } else {
    await supabase.from("sim_players").update({ status: "unsold" }).eq("id", cur.id);
    cur.status = "unsold";
  }
}

export async function startSimulation(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = sessionId(form);
  if (!id) return fail("Invalid session.");
  const { supabase } = await requireUser("/simulator");
  const s = await load(supabase, id);
  if (!s) return fail("Session not found.");
  if (s.session.status !== "setup") return fail("This session has already started.");
  await openNext(supabase, s);
  revalidatePath(`/simulator/${id}`);
  return ok("Auction started.");
}

export async function simBid(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = sessionId(form);
  if (!id) return fail("Invalid session.");
  const amount = Number(str(form, "amount"));
  const { supabase } = await requireUser("/simulator");
  const s = await load(supabase, id);
  if (!s) return fail("Session not found.");
  if (s.session.status !== "live") return fail("The simulation is not live.");
  const cur = s.players.find((p) => p.id === s.session.current_player_id && p.status === "live");
  if (!cur) return fail("No player on the block.");
  const me = teamStates(s.session, s.teams, s.players, s.minBase).find((t) => t.team.is_user);
  if (!me) return fail("Your team is missing.");
  if (cur.current_team_id === me.team.id) return fail("You already hold the highest bid.");
  const min = cur.current_bid === null ? cur.base_price : cur.current_bid + s.session.bid_increment;
  if (!Number.isInteger(amount) || amount < min) return fail(`Bid must be at least ${formatMoney(min)}.`);
  if (amount > me.maxBid) return fail(`Insufficient budget: your max allowed bid is ${formatMoney(me.maxBid)}.`);

  const { error } = await supabase.from("sim_bids").insert({ session_id: id, sim_player_id: cur.id, sim_team_id: me.team.id, amount });
  if (error) return fail(dbError(error));
  await supabase.from("sim_players").update({ current_bid: amount, current_team_id: me.team.id }).eq("id", cur.id);
  cur.current_bid = amount;
  cur.current_team_id = me.team.id;
  const botErr = await applyBots(supabase, s, cur);
  if (botErr) return fail(dbError(botErr));
  revalidatePath(`/simulator/${id}`);
  return ok(cur.current_team_id === me.team.id ? "You lead! Hammer it down or wait." : "Outbid by another team.");
}

/** Hammer: sell/unsold the current player and bring up the next. */
export async function simHammer(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = sessionId(form);
  if (!id) return fail("Invalid session.");
  const { supabase } = await requireUser("/simulator");
  const s = await load(supabase, id);
  if (!s) return fail("Session not found.");
  if (s.session.status !== "live") return fail("The simulation is not live.");
  await closeCurrent(supabase, s);
  await openNext(supabase, s);
  revalidatePath(`/simulator/${id}`);
  return ok();
}

/** Let bots finish the rest of the auction (you pass on every remaining player). */
export async function simAutoFinish(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = sessionId(form);
  if (!id) return fail("Invalid session.");
  const { supabase } = await requireUser("/simulator");
  const s = await load(supabase, id);
  if (!s) return fail("Session not found.");
  if (s.session.status === "completed") return fail("Already completed.");
  if (s.session.status === "setup") await openNext(supabase, s);
  for (let i = 0; i < 400 && s.session.current_player_id; i++) {
    await closeCurrent(supabase, s);
    const next = await openNext(supabase, s);
    if (!next) break;
  }
  revalidatePath(`/simulator/${id}`);
  return ok("Simulation completed.");
}

export async function simRestart(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const id = sessionId(form);
  if (!id) return fail("Invalid session.");
  const { supabase } = await requireUser("/simulator");
  const s = await load(supabase, id);
  if (!s) return fail("Session not found.");
  const { error } = await supabase.from("sim_bids").delete().eq("session_id", id);
  if (error) return fail(dbError(error));
  await supabase
    .from("sim_players")
    .update({ status: "queued", current_bid: null, current_team_id: null, sold_to_team_id: null, sold_price: null })
    .eq("session_id", id);
  await supabase.from("sim_sessions").update({ status: "setup", current_player_id: null, completed_at: null }).eq("id", id);
  revalidatePath(`/simulator/${id}`);
  return ok("Session reset.");
}
