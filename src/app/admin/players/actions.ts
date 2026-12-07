"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";

export async function setVerified(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = str(form, "player_id");
  if (!z.string().uuid().safeParse(id).success) return fail("Invalid player.");
  const verified = str(form, "verified") === "1";
  const { error } = await supabase.rpc("set_player_verified", { p_player: id, p_verified: verified });
  if (error) return fail(dbError(error));
  revalidatePath("/admin/players");
  return ok(verified ? "Passport verified." : "Verification removed.");
}
