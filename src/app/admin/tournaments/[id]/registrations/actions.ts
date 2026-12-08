"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";

const schema = z.object({
  registration_id: z.string().uuid(),
  tournament_id: z.string().uuid(),
  action: z.enum(["verify_payment", "approve", "reject", "set_base_price"]),
  reason: z.string().trim().max(500).optional(),
  base_price: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? Number(v) : null))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 0), "Base price must be a whole number ≥ 0"),
  verify_identity: z.boolean(),
});

export async function reviewRegistration(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const parsed = schema.safeParse({
    registration_id: str(form, "registration_id"),
    tournament_id: str(form, "tournament_id"),
    action: str(form, "action"),
    reason: str(form, "reason") || undefined,
    base_price: str(form, "base_price") || undefined,
    verify_identity: form.get("verify_identity") === "on",
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const d = parsed.data;
  if (d.action === "reject" && !d.reason) return fail("Give a reason so the player knows what to fix.");
  if (d.action === "set_base_price" && d.base_price === null) return fail("Enter a base price.");
  const { error } = await supabase.rpc("review_registration", {
    p_registration: d.registration_id,
    p_action: d.action,
    p_reason: d.reason ?? null,
    p_base_price: d.base_price,
    p_verify_identity: d.verify_identity,
  });
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${d.tournament_id}/registrations`);
  const labels = { verify_payment: "Payment verified.", approve: "Registration approved.", reject: "Registration rejected.", set_base_price: "Base price updated." };
  return ok(labels[d.action]);
}

const assignSchema = z.object({
  registration_id: z.string().uuid(),
  tournament_id: z.string().uuid(),
  team_id: z.string().uuid({ message: "Choose a team" }),
  price: z.coerce.number().int().min(0),
});

export async function assignToTeam(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const parsed = assignSchema.safeParse({
    registration_id: str(form, "registration_id"),
    tournament_id: str(form, "tournament_id"),
    team_id: str(form, "team_id"),
    price: str(form, "price") || "0",
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const d = parsed.data;
  const { error } = await supabase.rpc("assign_player_to_team", { p_registration: d.registration_id, p_team: d.team_id, p_price: d.price });
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${d.tournament_id}`, "layout");
  return ok("Player assigned to team.");
}

// ---------------------------------------------------------------------------
// Admin CRUD: add a player manually, edit an entry, delete an entry
// ---------------------------------------------------------------------------
const ROLES = ["batsman", "bowler", "all_rounder", "wicket_keeper"] as const;
const BATS = ["right_hand", "left_hand"] as const;
const BOWLS = ["none", "right_arm_fast", "right_arm_medium", "right_arm_off_spin", "right_arm_leg_spin", "left_arm_fast", "left_arm_medium", "left_arm_orthodox", "left_arm_wrist_spin"] as const;

const playerFields = z.object({
  full_name: z.string().trim().min(2, "Enter the player's full name").max(80),
  mobile: z.string().trim().transform((v) => v.replace(/[\s-]/g, "")).refine((v) => /^\+?\d{10,13}$/.test(v), "Enter a valid 10-digit mobile number"),
  age: z.coerce.number({ message: "Enter the age" }).int().min(5, "Enter a valid age (5–80)").max(80, "Enter a valid age (5–80)"),
  playing_role: z.enum(ROLES, { message: "Choose a playing role" }),
  batting_style: z.enum(BATS),
  bowling_style: z.enum(BOWLS),
  city: z.string().trim().max(60).optional(),
  jersey_name: z.string().trim().min(1, "Enter the jersey name").max(20, "Jersey name: max 20 letters"),
  jersey_number: z.coerce.number({ message: "Enter the jersey number" }).int().min(0).max(999),
  jersey_size: z.enum(["XS", "S", "M", "L", "XL", "XXL", "XXXL"], { message: "Choose a jersey size" }),
  base_price: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? Number(v) : null))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 0), "Base price must be a whole number ≥ 0"),
});

function readPlayerFields(form: FormData) {
  return playerFields.safeParse({
    full_name: str(form, "full_name"),
    mobile: str(form, "mobile"),
    age: str(form, "age"),
    playing_role: str(form, "playing_role"),
    batting_style: str(form, "batting_style") || "right_hand",
    bowling_style: str(form, "bowling_style") || "none",
    city: str(form, "city"),
    jersey_name: str(form, "jersey_name"),
    jersey_number: str(form, "jersey_number"),
    jersey_size: str(form, "jersey_size"),
    base_price: str(form, "base_price") || undefined,
  });
}

export async function adminAddPlayer(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const tid = str(form, "tournament_id");
  if (!z.string().uuid().safeParse(tid).success) return fail("Invalid tournament.");
  const status = str(form, "status");
  if (!["payment_submitted", "payment_verified", "approved"].includes(status)) return fail("Choose the starting status.");
  const parsed = readPlayerFields(form);
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const d = parsed.data;
  const { error } = await supabase.rpc("admin_add_player", {
    p_tournament: tid,
    p_full_name: d.full_name,
    p_mobile: d.mobile,
    p_age: d.age,
    p_playing_role: d.playing_role,
    p_batting_style: d.batting_style,
    p_bowling_style: d.bowling_style,
    p_city: d.city || null,
    p_jersey_name: d.jersey_name,
    p_jersey_number: d.jersey_number,
    p_jersey_size: d.jersey_size,
    p_status: status,
    p_base_price: d.base_price,
  });
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${tid}`, "layout");
  return ok(`${d.full_name} added.`);
}

export async function adminUpdateEntry(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const rid = str(form, "registration_id");
  const tid = str(form, "tournament_id");
  if (!z.string().uuid().safeParse(rid).success) return fail("Invalid entry.");
  const parsed = readPlayerFields(form);
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const d = parsed.data;
  const { error } = await supabase.rpc("admin_update_registration", {
    p_registration: rid,
    p_full_name: d.full_name,
    p_mobile: d.mobile,
    p_age: d.age,
    p_playing_role: d.playing_role,
    p_batting_style: d.batting_style,
    p_bowling_style: d.bowling_style,
    p_city: d.city || null,
    p_jersey_name: d.jersey_name,
    p_jersey_number: d.jersey_number,
    p_jersey_size: d.jersey_size,
    p_base_price: d.base_price,
  });
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${tid}`, "layout");
  return ok("Changes saved.");
}

export async function adminDeleteEntry(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const rid = str(form, "registration_id");
  const tid = str(form, "tournament_id");
  if (!z.string().uuid().safeParse(rid).success) return fail("Invalid entry.");
  const { data: reg } = await supabase
    .from("registrations")
    .select("payment_proof_path, player_id, tournament_id")
    .eq("id", rid)
    .maybeSingle<{ payment_proof_path: string | null; player_id: string; tournament_id: string }>();
  if (!reg) return fail("Entry not found.");
  // Same safety checks as the database function, done first so the screenshot
  // is only removed when the entry really can be deleted.
  const [{ count: inSquad }, { count: live }] = await Promise.all([
    supabase.from("squad_players").select("id", { count: "exact", head: true }).eq("tournament_id", reg.tournament_id).eq("player_id", reg.player_id),
    supabase.from("auction_lots").select("id", { count: "exact", head: true }).eq("registration_id", rid).eq("status", "live"),
  ]);
  if (inSquad) return fail("This player is already in a team squad. Release them from the team first.");
  if (live) return fail("This player is on the auction block right now.");
  // Storage only lets organisers delete a screenshot while its entry exists.
  if (reg.payment_proof_path) await supabase.storage.from("payment-proofs").remove([reg.payment_proof_path]);
  const { error } = await supabase.rpc("admin_delete_registration", { p_registration: rid });
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${tid}`, "layout");
  return ok("Entry deleted.");
}
