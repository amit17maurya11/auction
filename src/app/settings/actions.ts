"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { dbError, fail, ok, type ActionResult } from "@/lib/actions";

const schema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name").max(80),
  phone: z
    .string()
    .trim()
    .regex(/^[+0-9 -]{7,16}$/, "Enter a valid phone number")
    .or(z.literal("")),
});

export async function updateAccount(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const parsed = schema.safeParse({ full_name: form.get("full_name"), phone: form.get("phone") ?? "" });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.full_name, phone: parsed.data.phone || null })
    .eq("id", user.id);
  if (error) return fail(dbError(error));
  revalidatePath("/", "layout");
  return ok("Account updated.");
}

export async function changePassword(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return fail("Password must be at least 8 characters.");
  if (password !== form.get("confirm")) return fail("Passwords do not match.");
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return fail(error.message);
  return ok("Password changed.");
}
