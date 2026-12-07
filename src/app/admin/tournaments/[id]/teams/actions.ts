"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireTournamentAdmin } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";
import { slugify } from "@/lib/format";
import { isOwnStorageUrl } from "@/lib/admin/data";

const teamSchema = z.object({
  name: z.string().trim().min(2, "Team name must be at least 2 characters").max(60),
  short_name: z
    .string()
    .trim()
    .max(6, "Short name: max 6 characters")
    .transform((v) => (v ? v.toUpperCase() : null)),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug may contain lowercase letters, numbers and dashes")
    .max(60),
  primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a valid colour"),
  budget: z.coerce.number().int().positive("Budget must be positive"),
  owner_email: z.string().trim().toLowerCase().email("Enter a valid owner email").or(z.literal("")),
  logo_url: z.string().trim(),
});

async function resolveOwner(supabase: Awaited<ReturnType<typeof requireTournamentAdmin>>["supabase"], email: string) {
  if (!email) return { id: null as string | null };
  const { data, error } = await supabase.rpc("find_user_by_email", { p_email: email });
  if (error) return { error: dbError(error) };
  const row = (data as { id: string }[] | null)?.[0];
  if (!row) return { error: `No account found for ${email}. Ask the owner to sign up first.` };
  return { id: row.id };
}

function parse(form: FormData) {
  const name = str(form, "name");
  return teamSchema.safeParse({
    name,
    short_name: str(form, "short_name"),
    slug: str(form, "slug") || slugify(name),
    primary_color: str(form, "primary_color") || "#0f766e",
    budget: str(form, "budget"),
    owner_email: str(form, "owner_email"),
    logo_url: str(form, "logo_url"),
  });
}

export async function saveTeam(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const teamId = str(form, "team_id");
  if (!z.string().uuid().safeParse(tid).success) return fail("Invalid tournament.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const parsed = parse(form);
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const d = parsed.data;
  if (d.logo_url && !isOwnStorageUrl(d.logo_url, "tournament-assets")) return fail("Invalid logo image.");
  const owner = await resolveOwner(supabase, d.owner_email);
  if ("error" in owner) return fail(owner.error!);
  const row = {
    name: d.name,
    short_name: d.short_name,
    slug: d.slug,
    primary_color: d.primary_color,
    budget: d.budget,
    owner_id: owner.id,
    logo_url: d.logo_url || null,
  };
  const { error } = teamId
    ? await supabase.from("teams").update(row).eq("id", teamId).eq("tournament_id", tid)
    : await supabase.from("teams").insert({ ...row, tournament_id: tid });
  if (error) return fail(error.code === "23505" ? "A team with that name or slug already exists." : dbError(error));
  revalidatePath(`/admin/tournaments/${tid}/teams`);
  revalidatePath(`/tournaments/${tournament.slug}`, "layout");
  return ok(teamId ? "Team updated." : "Team created.");
}

export async function deleteTeam(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const teamId = str(form, "team_id");
  if (!z.string().uuid().safeParse(tid).success || !z.string().uuid().safeParse(teamId).success) return fail("Invalid request.");
  const { supabase, tournament } = await requireTournamentAdmin(tid);
  const [{ count: squad }, { count: matches }] = await Promise.all([
    supabase.from("squad_players").select("id", { count: "exact", head: true }).eq("team_id", teamId),
    supabase.from("matches").select("id", { count: "exact", head: true }).or(`team_a_id.eq.${teamId},team_b_id.eq.${teamId}`),
  ]);
  if ((squad ?? 0) > 0) return fail("This team already has players. Remove them before deleting the team.");
  if ((matches ?? 0) > 0) return fail("This team has fixtures. Delete its matches first.");
  const { error } = await supabase.from("teams").delete().eq("id", teamId).eq("tournament_id", tid);
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${tid}/teams`);
  revalidatePath(`/tournaments/${tournament.slug}`, "layout");
  return ok("Team deleted.");
}

export async function releasePlayer(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const squadId = str(form, "squad_id");
  if (!z.string().uuid().safeParse(tid).success || !z.string().uuid().safeParse(squadId).success) return fail("Invalid request.");
  const { supabase } = await requireTournamentAdmin(tid);
  const { error } = await supabase.from("squad_players").delete().eq("id", squadId).eq("tournament_id", tid);
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${tid}/teams`);
  return ok("Player released from the squad.");
}
