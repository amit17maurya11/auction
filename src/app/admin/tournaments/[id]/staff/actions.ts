"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireTournamentAdmin } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";

export async function addStaff(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const parsed = z
    .object({ email: z.string().trim().email("Enter a valid email"), role: z.enum(["admin", "scorer"]) })
    .safeParse({ email: str(form, "email"), role: str(form, "role") });
  if (!z.string().uuid().safeParse(tid).success) return fail("Invalid tournament.");
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const { supabase, user } = await requireTournamentAdmin(tid);
  const { data, error: findErr } = await supabase.rpc("find_user_by_email", { p_email: parsed.data.email });
  if (findErr) return fail(dbError(findErr));
  const target = (data as { id: string }[] | null)?.[0];
  if (!target) return fail("No account found with that email. Ask them to sign up first.");
  const { error } = await supabase
    .from("tournament_staff")
    .upsert({ tournament_id: tid, user_id: target.id, role: parsed.data.role, added_by: user.id }, { onConflict: "tournament_id,user_id" });
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${tid}/staff`);
  return ok(`Added as ${parsed.data.role}.`);
}

export async function removeStaff(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const tid = str(form, "tournament_id");
  const uid = str(form, "user_id");
  if (!z.string().uuid().safeParse(tid).success || !z.string().uuid().safeParse(uid).success) return fail("Invalid request.");
  const { supabase } = await requireTournamentAdmin(tid);
  const { error } = await supabase.from("tournament_staff").delete().eq("tournament_id", tid).eq("user_id", uid);
  if (error) return fail(dbError(error));
  revalidatePath(`/admin/tournaments/${tid}/staff`);
  return ok("Removed.");
}
