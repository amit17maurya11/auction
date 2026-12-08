"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";

const ROLE_LABEL = { user: "Player / user", organizer: "Organiser", admin: "Platform admin" } as const;

async function requirePlatformAdmin() {
  const session = await requireUser("/admin/users");
  if (session.profile.role !== "admin") throw new Error("Only platform admins can manage users.");
  return session;
}

export async function setUserRole(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requirePlatformAdmin();
  const userId = str(form, "user_id");
  const role = str(form, "role") as keyof typeof ROLE_LABEL;
  if (!z.string().uuid().safeParse(userId).success || !(role in ROLE_LABEL)) return fail("Invalid request.");
  const { error } = await supabase.rpc("admin_set_user_role", { p_user: userId, p_role: role });
  if (error) return fail(dbError(error));
  revalidatePath("/admin/users");
  return ok(`Role changed to ${ROLE_LABEL[role]}.`);
}

export async function deleteUser(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requirePlatformAdmin();
  const userId = str(form, "user_id");
  if (!z.string().uuid().safeParse(userId).success) return fail("Invalid user.");
  // Payment screenshots can only be removed while their entries still exist,
  // so collect and delete them first (platform admins may manage every tournament).
  const { data: player } = await supabase.from("players").select("id").eq("user_id", userId).maybeSingle<{ id: string }>();
  if (player) {
    const [{ count: inSquad }, { data: regs }] = await Promise.all([
      supabase.from("squad_players").select("id", { count: "exact", head: true }).eq("player_id", player.id),
      supabase.from("registrations").select("payment_proof_path").eq("player_id", player.id).not("payment_proof_path", "is", null),
    ]);
    if (inSquad) return fail("This player is in a team squad. Release them from the team first.");
    const paths = ((regs as { payment_proof_path: string }[]) ?? []).map((r) => r.payment_proof_path);
    if (paths.length) await supabase.storage.from("payment-proofs").remove(paths);
  }
  const { error } = await supabase.rpc("admin_delete_user", { p_user: userId });
  if (error) return fail(dbError(error));
  revalidatePath("/admin/users");
  return ok("Account deleted.");
}
