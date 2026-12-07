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
