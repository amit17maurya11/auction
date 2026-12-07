"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requirePlayer } from "@/lib/auth";
import { dbError, fail, ok, type ActionResult } from "@/lib/actions";

export async function withdrawRegistration(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requirePlayer();
  const id = z.string().uuid().safeParse(form.get("registration_id"));
  if (!id.success) return fail("Invalid registration.");
  const { error } = await supabase.rpc("withdraw_registration", { p_registration: id.data });
  if (error) return fail(dbError(error));
  revalidatePath("/passport");
  return ok("Registration withdrawn.");
}
