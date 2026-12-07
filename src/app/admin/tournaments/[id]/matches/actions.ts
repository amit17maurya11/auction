"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireTournamentAdmin } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";

const uuid = z.string().uuid();

const fixtureSchema = z
  .object({
    team_a_id: uuid,
    team_b_id: uuid,
    scheduled_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time"),
    venue: z.string().trim().max(120),
    stage: z.string().trim().min(1).max(40),
    match_no: z.string().trim().regex(/^\d{0,4}$/, "Match number must be a number"),
  })
  .refine((v) => v.team_a_id !== v.team_b_id, { message: "Choose two different teams", path: ["team_b_id"] });

function fixtureRow(form: FormData) {
  const parsed = fixtureSchema.safeParse({
    team_a_id: str(form, "team_a_id"),
    team_b_id: str(form, "team_b_id"),
    scheduled_at: str(form, "scheduled_at"),
    venue: str(form, "venue"),
    stage: str(form, "stage") || "League",
    match_no: str(form, "match_no"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const d = parsed.data;
  return {
    row: {
      team_a_id: d.team_a_id,
      team_b_id: d.team_b_id,
      scheduled_at: new Date(`${d.scheduled_at}:00+05:30`).toISOString(),
      venue: d.venue || null,
      stage: d.stage,
      match_no: d.match_no ? Number(d.match_no) : null,
    },
  };
}

export async function saveFixture(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const matchId = str(form, "match_id");
  if (!uuid.safeParse(tid).success) return fail("Invalid tournament.");
  const { supabase, user, tournament } = await requireTournamentAdmin(tid);
  const r = fixtureRow(form);
  if ("error" in r) return fail(r.error!);
  const { error } = matchId
    ? await supabase.from("matches").update(r.row).eq("id", matchId).eq("tournament_id", tid)
    : await supabase.from("matches").insert({ ...r.row, tournament_id: tid, created_by: user.id });
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${tid}/matches`, "layout");
  revalidatePath(`/tournaments/${tournament.slug}`, "layout");
  return ok(matchId ? "Fixture updated." : "Fixture created. Both squads are notified.");
}

export async function deleteFixture(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const matchId = str(form, "match_id");
  if (!uuid.safeParse(tid).success || !uuid.safeParse(matchId).success) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { error, count } = await supabase.from("matches").delete({ count: "exact" }).eq("id", matchId).eq("stats_verified", false);
  if (error) return fail(dbError(error));
  if (!count) return fail("Verified matches cannot be deleted. Unlock the statistics first.");
  revalidatePath(`/admin/tournaments/${tid}/matches`);
  revalidatePath(`/tournaments/${tournament.slug}`, "layout");
  return ok("Fixture deleted.");
}
