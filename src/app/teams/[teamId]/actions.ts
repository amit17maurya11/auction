"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { bool, dbError, fail, ok, str, type ActionResult } from "@/lib/actions";
import { ROLES } from "@/lib/team/squad-analysis";

const uuid = z.string().uuid("Invalid id");

function teamPaths(teamId: string) {
  revalidatePath(`/teams/${teamId}`, "layout");
}

// ------------------------------------------------------------ members
const memberSchema = z.object({
  team_id: uuid,
  email: z.string().trim().email("Enter a valid email"),
  role: z.enum(["manager", "analyst"]),
});

export async function addMember(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const parsed = memberSchema.safeParse({ team_id: str(form, "team_id"), email: str(form, "email"), role: str(form, "role") });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const { data: found, error: findErr } = await supabase.rpc("find_user_by_email", { p_email: parsed.data.email });
  if (findErr) return fail(dbError(findErr));
  const user = (found as { id: string; full_name: string }[] | null)?.[0];
  if (!user) return fail("No account found with that email. Ask them to sign up first.");
  const { error } = await supabase
    .from("team_members")
    .insert({ team_id: parsed.data.team_id, user_id: user.id, role: parsed.data.role });
  if (error) return fail(error.code === "23505" ? "That person is already a team member." : dbError(error));
  teamPaths(parsed.data.team_id);
  return ok(`${user.full_name || parsed.data.email} added as ${parsed.data.role}.`);
}

export async function removeMember(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const teamId = uuid.safeParse(str(form, "team_id"));
  const userId = uuid.safeParse(str(form, "user_id"));
  if (!teamId.success || !userId.success) return fail("Invalid request.");
  const { error, count } = await supabase
    .from("team_members")
    .delete({ count: "exact" })
    .eq("team_id", teamId.data)
    .eq("user_id", userId.data)
    .neq("role", "owner");
  if (error) return fail(dbError(error));
  if (!count) return fail("You cannot remove this member.");
  teamPaths(teamId.data);
  return ok("Member removed.");
}

// ---------------------------------------------------------- shortlist
export async function addToShortlist(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const teamId = uuid.safeParse(str(form, "team_id"));
  const playerId = uuid.safeParse(str(form, "player_id"));
  if (!teamId.success || !playerId.success) return fail("Invalid request.");
  const desired = bool(form, "desired");
  const { data: existing } = await supabase
    .from("shortlists")
    .select("id")
    .eq("team_id", teamId.data)
    .eq("player_id", playerId.data)
    .maybeSingle();
  if (existing) {
    if (!desired) return ok("Already on your shortlist.");
    const { error } = await supabase.from("shortlists").update({ in_desired_squad: true }).eq("id", existing.id);
    if (error) return fail(dbError(error));
  } else {
    const { error } = await supabase
      .from("shortlists")
      .insert({ team_id: teamId.data, player_id: playerId.data, in_desired_squad: desired });
    if (error) return fail(dbError(error));
  }
  teamPaths(teamId.data);
  return ok(desired ? "Added to desired squad." : "Added to shortlist.");
}

const shortlistUpdate = z.object({
  id: uuid,
  team_id: uuid,
  note: z.string().max(2000, "Note is too long"),
  priority: z.coerce.number().int().min(1).max(3),
  max_bid: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 0), "Max bid must be a whole, non-negative amount"),
});

export async function updateShortlist(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const parsed = shortlistUpdate.safeParse({
    id: str(form, "id"),
    team_id: str(form, "team_id"),
    note: str(form, "note"),
    priority: str(form, "priority") || "2",
    max_bid: str(form, "max_bid"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const { error } = await supabase
    .from("shortlists")
    .update({
      note: parsed.data.note || null,
      priority: parsed.data.priority,
      max_bid: parsed.data.max_bid,
      in_desired_squad: bool(form, "in_desired_squad"),
    })
    .eq("id", parsed.data.id)
    .eq("team_id", parsed.data.team_id);
  if (error) return fail(dbError(error));
  teamPaths(parsed.data.team_id);
  return ok("Saved.");
}

export async function setDesired(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = uuid.safeParse(str(form, "id"));
  const teamId = uuid.safeParse(str(form, "team_id"));
  if (!id.success || !teamId.success) return fail("Invalid request.");
  const { error } = await supabase
    .from("shortlists")
    .update({ in_desired_squad: str(form, "value") === "true" })
    .eq("id", id.data)
    .eq("team_id", teamId.data);
  if (error) return fail(dbError(error));
  teamPaths(teamId.data);
  return ok();
}

export async function removeFromShortlist(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = uuid.safeParse(str(form, "id"));
  const teamId = uuid.safeParse(str(form, "team_id"));
  if (!id.success || !teamId.success) return fail("Invalid request.");
  const { error } = await supabase.from("shortlists").delete().eq("id", id.data).eq("team_id", teamId.data);
  if (error) return fail(dbError(error));
  teamPaths(teamId.data);
  return ok("Removed from shortlist.");
}

/** Scouting page note: creates the shortlist entry if needed. */
export async function savePlayerNote(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const teamId = uuid.safeParse(str(form, "team_id"));
  const playerId = uuid.safeParse(str(form, "player_id"));
  if (!teamId.success || !playerId.success) return fail("Invalid request.");
  const note = str(form, "note");
  if (note.length > 2000) return fail("Note is too long.");
  const { error } = await supabase
    .from("shortlists")
    .upsert({ team_id: teamId.data, player_id: playerId.data, note: note || null }, { onConflict: "team_id,player_id" });
  if (error) return fail(dbError(error));
  teamPaths(teamId.data);
  return ok("Private note saved (player is on your shortlist).");
}

// -------------------------------------------------------- requirements
export async function saveRequirements(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const teamId = uuid.safeParse(str(form, "team_id"));
  if (!teamId.success) return fail("Invalid request.");
  const rows = [];
  for (const role of ROLES) {
    const min = Number(str(form, `min_${role}`) || 0);
    const target = Number(str(form, `target_${role}`) || 0);
    if (![min, target].every((n) => Number.isInteger(n) && n >= 0 && n <= 30)) return fail("Counts must be whole numbers between 0 and 30.");
    if (target < min) return fail("Each target must be at least the minimum.");
    rows.push({ team_id: teamId.data, playing_role: role, min_count: min, target_count: target, updated_by: user.id });
  }
  const { error } = await supabase.from("team_role_requirements").upsert(rows, { onConflict: "team_id,playing_role" });
  if (error) return fail(dbError(error));
  teamPaths(teamId.data);
  return ok("Role requirements saved.");
}

export async function resetRequirements(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const teamId = uuid.safeParse(str(form, "team_id"));
  if (!teamId.success) return fail("Invalid request.");
  const { error } = await supabase.from("team_role_requirements").delete().eq("team_id", teamId.data);
  if (error) return fail(dbError(error));
  teamPaths(teamId.data);
  return ok("Reset to recommended defaults.");
}
