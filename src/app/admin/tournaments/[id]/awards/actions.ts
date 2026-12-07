"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireTournamentAdmin } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";

const uuid = z.string().uuid();
const AWARDS = ["winner", "runner_up", "player_of_tournament", "best_batsman", "best_bowler", "best_fielder"] as const;

function done(tid: string, slug: string) {
  revalidatePath(`/admin/tournaments/${tid}/awards`);
  revalidatePath(`/tournaments/${slug}`, "layout");
}

export async function setAward(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const award = str(form, "award_type") as (typeof AWARDS)[number];
  if (!uuid.safeParse(tid).success || !AWARDS.includes(award)) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const target = str(form, "target");
  if (!uuid.safeParse(target).success) return fail("Choose a recipient.");
  const isTeam = award === "winner" || award === "runner_up";
  const citation = str(form, "citation").slice(0, 200) || null;
  const { error } = await supabase.rpc("set_tournament_award", {
    p_tournament: tid,
    p_award: award,
    p_team: isTeam ? target : null,
    p_player: isTeam ? null : target,
    p_citation: citation,
  });
  if (error) return fail(dbError(error));
  done(tid, tournament.slug);
  return ok("Award saved. Achievements and certificates issued.");
}

export async function removeAward(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const award = str(form, "award_type") as (typeof AWARDS)[number];
  if (!uuid.safeParse(tid).success || !AWARDS.includes(award)) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { error } = await supabase.rpc("remove_tournament_award", { p_tournament: tid, p_award: award });
  if (error) return fail(dbError(error));
  done(tid, tournament.slug);
  return ok("Award removed; related achievements and certificates revoked.");
}

export async function awardSpecial(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const player = str(form, "player_id");
  const note = str(form, "note").slice(0, 300);
  if (!uuid.safeParse(tid).success || !uuid.safeParse(player).success) return fail("Choose a player.");
  if (note.length < 3) return fail("Add a short note explaining the recognition.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { data, error } = await supabase.rpc("award_manual_achievement", {
    p_player: player,
    p_tournament: tid,
    p_code: "special_recognition",
    p_note: note,
  });
  if (error) return fail(dbError(error));
  done(tid, tournament.slug);
  return ok(data ? "Special Recognition awarded." : "This player already has this recognition for the tournament.");
}

export async function issueParticipation(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  if (!uuid.safeParse(tid).success) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { data, error } = await supabase.rpc("issue_participation_certificates", { p_tournament: tid });
  if (error) return fail(dbError(error));
  done(tid, tournament.slug);
  return ok(`${data ?? 0} participation certificates issued.`);
}

export async function revokeCertificate(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const cert = str(form, "certificate_id");
  if (!uuid.safeParse(tid).success || !uuid.safeParse(cert).success) return fail("Invalid request.");
  const reason = str(form, "reason").slice(0, 200);
  if (reason.length < 3) return fail("Give a reason for revoking.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { error } = await supabase.rpc("revoke_certificate", { p_certificate: cert, p_reason: reason });
  if (error) return fail(dbError(error));
  done(tid, tournament.slug);
  return ok("Certificate revoked.");
}

export async function revokeAchievement(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const id = str(form, "achievement_id");
  if (!uuid.safeParse(tid).success || !uuid.safeParse(id).success) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const { error } = await supabase.rpc("revoke_achievement", { p_achievement: id });
  if (error) return fail(dbError(error));
  done(tid, tournament.slug);
  return ok("Achievement revoked.");
}
