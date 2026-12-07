"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireTournamentAdmin } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";
import type { MatchStatus } from "@/lib/types";

const uuid = z.string().uuid();

function revalidate(tid: string, matchId: string, slug: string) {
  revalidatePath(`/admin/tournaments/${tid}/matches`);
  revalidatePath(`/admin/tournaments/${tid}/matches/${matchId}`);
  revalidatePath(`/tournaments/${slug}`, "layout");
}

const liveSchema = z.object({
  status: z.enum(["scheduled", "live", "completed", "abandoned"]),
  team_a_score: z.string().trim().max(40),
  team_b_score: z.string().trim().max(40),
  live_note: z.string().trim().max(200),
  result_text: z.string().trim().max(200),
  winner_team_id: z.string(),
  player_of_match_id: z.string(),
});

export async function updateLiveScore(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const matchId = str(form, "match_id");
  if (!uuid.safeParse(tid).success || !uuid.safeParse(matchId).success) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid, { allowScorer: true });
  const parsed = liveSchema.safeParse({
    status: str(form, "status"),
    team_a_score: str(form, "team_a_score"),
    team_b_score: str(form, "team_b_score"),
    live_note: str(form, "live_note"),
    result_text: str(form, "result_text"),
    winner_team_id: str(form, "winner_team_id"),
    player_of_match_id: str(form, "player_of_match_id"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const d = parsed.data;
  if (d.winner_team_id && !uuid.safeParse(d.winner_team_id).success) return fail("Invalid winner.");
  if (d.player_of_match_id && !uuid.safeParse(d.player_of_match_id).success) return fail("Invalid player of the match.");
  const patch: Record<string, unknown> = {
    status: d.status as MatchStatus,
    team_a_score: d.team_a_score || null,
    team_b_score: d.team_b_score || null,
    live_note: d.live_note || null,
    result_text: d.result_text || null,
    winner_team_id: d.winner_team_id || null,
  };
  if (form.get("potm_locked") !== "1") patch.player_of_match_id = d.player_of_match_id || null;
  const { error } = await supabase.from("matches").update(patch).eq("id", matchId);
  if (error) return fail(dbError(error));
  revalidate(tid, matchId, tournament.slug);
  return ok("Match updated.");
}

const statRow = z
  .object({
    batted: z.boolean(),
    runs: z.number().int().min(0).max(400),
    balls_faced: z.number().int().min(0).max(400),
    fours: z.number().int().min(0).max(100),
    sixes: z.number().int().min(0).max(100),
    is_out: z.boolean(),
    balls_bowled: z.number().int().min(0).max(300),
    maidens: z.number().int().min(0).max(50),
    runs_conceded: z.number().int().min(0).max(400),
    wickets: z.number().int().min(0).max(10),
    hat_tricks: z.number().int().min(0).max(3),
    catches: z.number().int().min(0).max(20),
    stumpings: z.number().int().min(0).max(20),
    run_outs: z.number().int().min(0).max(20),
  })
  .refine((r) => r.fours * 4 + r.sixes * 6 <= r.runs, "Boundaries exceed runs")
  .refine((r) => r.batted || (r.runs === 0 && r.balls_faced === 0 && !r.is_out), "Runs/balls entered but 'batted' not ticked")
  .refine((r) => r.maidens * 6 <= r.balls_bowled, "Maidens exceed overs bowled")
  .refine((r) => r.hat_tricks * 3 <= r.wickets, "Hat-tricks need at least 3 wickets each");

/** Parses cricket overs notation ("3.4") into balls. */
function oversToBalls(v: string) {
  if (!v) return 0;
  const m = /^(\d{1,2})(?:\.([0-5]))?$/.exec(v);
  if (!m) return NaN;
  return Number(m[1]) * 6 + Number(m[2] ?? 0);
}

export async function saveTeamStats(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const matchId = str(form, "match_id");
  const teamId = str(form, "team_id");
  if (![tid, matchId, teamId].every((v) => uuid.safeParse(v).success)) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid, { allowScorer: true });
  const playerIds = form.getAll("player_id").map(String).filter((v) => uuid.safeParse(v).success);
  const num = (pid: string, k: string) => {
    const v = str(form, `${pid}.${k}`);
    return v === "" ? 0 : Number(v);
  };

  const upserts: Record<string, unknown>[] = [];
  const removals: string[] = [];
  for (const pid of playerIds) {
    if (form.get(`${pid}.played`) !== "on") {
      removals.push(pid);
      continue;
    }
    const balls = oversToBalls(str(form, `${pid}.overs`));
    const name = str(form, `${pid}.name`) || "a player";
    if (Number.isNaN(balls)) return fail(`Overs for ${name} must look like 3 or 3.4`);
    const parsed = statRow.safeParse({
      batted: form.get(`${pid}.batted`) === "on",
      runs: num(pid, "runs"),
      balls_faced: num(pid, "balls_faced"),
      fours: num(pid, "fours"),
      sixes: num(pid, "sixes"),
      is_out: form.get(`${pid}.is_out`) === "on",
      balls_bowled: balls,
      maidens: num(pid, "maidens"),
      runs_conceded: num(pid, "runs_conceded"),
      wickets: num(pid, "wickets"),
      hat_tricks: num(pid, "hat_tricks"),
      catches: num(pid, "catches"),
      stumpings: num(pid, "stumpings"),
      run_outs: num(pid, "run_outs"),
    });
    if (!parsed.success) return fail(`${name}: ${parsed.error.issues[0]!.message}`);
    upserts.push({ ...parsed.data, match_id: matchId, tournament_id: tid, team_id: teamId, player_id: pid });
  }

  if (upserts.length) {
    const { error } = await supabase.from("player_match_stats").upsert(upserts, { onConflict: "match_id,player_id" });
    if (error) return fail(dbError(error));
  }
  if (removals.length) {
    const { error } = await supabase.from("player_match_stats").delete().eq("match_id", matchId).eq("team_id", teamId).in("player_id", removals);
    if (error) return fail(dbError(error));
  }
  revalidate(tid, matchId, tournament.slug);
  return ok(`Saved ${upserts.length} player entries.`);
}

export async function setVerified(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const matchId = str(form, "match_id");
  if (!uuid.safeParse(tid).success || !uuid.safeParse(matchId).success) return fail("Invalid request.");
  const { supabase, tournament, isAdmin } = await requireTournamentAdmin(tid, { allowScorer: true });
  if (!isAdmin) return fail("Only tournament admins can verify statistics.");
  const verified = str(form, "verified") === "1";
  const { error } = await supabase.rpc("set_match_stats_verified", { p_match: matchId, p_verified: verified });
  if (error) return fail(dbError(error));
  revalidate(tid, matchId, tournament.slug);
  return ok(verified ? "Statistics verified and published. Achievements and certificates were awarded." : "Statistics unlocked for corrections.");
}
