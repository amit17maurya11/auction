"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, str, type ActionResult } from "@/lib/actions";

function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export async function signIn(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const email = str(form, "email");
  const password = str(form, "password");
  if (!email || !password) return fail("Enter your email and password.");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return fail(error.message === "Invalid login credentials" ? "Incorrect email or password." : error.message);
  redirect(safeNext(str(form, "next")));
}

const signUpSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name").max(80),
  email: z.string().trim().email("Enter a valid email"),
  phone: z
    .string()
    .trim()
    .regex(/^[+0-9 -]{7,16}$/, "Enter a valid phone number")
    .optional()
    .or(z.literal("")),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function signUp(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const next = safeNext(str(form, "next") || "/passport/edit?new=1");
  const parsed = signUpSchema.safeParse({
    full_name: form.get("full_name"),
    email: form.get("email"),
    phone: form.get("phone") ?? "",
    password: form.get("password"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const supabase = await createClient();
  const origin = (await headers()).get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.full_name, phone: parsed.data.phone || null },
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return fail(error.message);
  if (!data.session) {
    return { ok: true, message: "Check your inbox to confirm your email, then sign in." };
  }
  redirect(next);
}
