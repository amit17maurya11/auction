"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { getMyPlayer, requireUser } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";

const JERSEY_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"] as const;

const schema = z.object({
  tournamentId: z.string().uuid(),
  slug: z.string().max(80),
  // passport
  full_name: z.string().trim().min(2, "Enter your full name").max(80, "Name is too long"),
  photo_url: z.string().trim().min(1, "Upload your photo"),
  playing_role: z.enum(["batsman", "bowler", "all_rounder", "wicket_keeper"], { message: "Choose your playing role" }),
  batting_style: z.enum(["right_hand", "left_hand"], { message: "Choose your batting style" }),
  bowling_style: z.enum(
    ["none", "right_arm_fast", "right_arm_medium", "right_arm_off_spin", "right_arm_leg_spin", "left_arm_fast", "left_arm_medium", "left_arm_orthodox", "left_arm_wrist_spin"],
    { message: "Choose your bowling style" },
  ),
  city: z.string().trim().max(60).optional(),
  // private registration details
  mobile: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ""))
    .refine((v) => /^(\+91)?[6-9]\d{9}$/.test(v) || /^\+?\d{10,13}$/.test(v), "Enter a valid 10-digit mobile number"),
  date_of_birth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your date of birth")
    .refine((v) => {
      const age = (Date.now() - new Date(v).getTime()) / (365.25 * 24 * 3600 * 1000);
      return age >= 8 && age <= 80;
    }, "Enter a valid date of birth"),
  jersey_name: z
    .string()
    .trim()
    .min(1, "Enter the name to print on your jersey")
    .max(20, "Jersey name can be at most 20 characters")
    .regex(/^[A-Za-z0-9 .'-]+$/, "Jersey name can only use letters, numbers, spaces and . ' -"),
  jersey_number: z.coerce.number({ message: "Enter your jersey number" }).int().min(0, "Jersey number must be 0–999").max(999, "Jersey number must be 0–999"),
  jersey_size: z.enum(JERSEY_SIZES, { message: "Choose your jersey size" }),
  // payment
  proofPath: z.string().max(300).nullable(),
  reference: z.string().trim().max(120).optional(),
});

export type RegistrationInput = z.input<typeof schema>;

/**
 * Saves the player's passport (creating it on first registration) and submits
 * the registration with payment screenshot + private details in one go.
 * Called from the client after the screenshot upload finished.
 */
export async function submitRegistration(input: RegistrationInput): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const d = parsed.data;

  const avatarPrefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${user.id}/`;
  if (!d.photo_url.startsWith(avatarPrefix)) return fail("Please upload your photo using the upload button.");
  if (d.proofPath && !d.proofPath.startsWith(`${user.id}/`)) return fail("Invalid payment screenshot.");

  const passport = {
    full_name: d.full_name,
    photo_url: d.photo_url,
    playing_role: d.playing_role,
    batting_style: d.batting_style,
    bowling_style: d.bowling_style,
    city: d.city || null,
  };
  const existing = await getMyPlayer();
  const { error: passportError } = existing
    ? await supabase.from("players").update(passport).eq("id", existing.id)
    : await supabase.from("players").insert({ ...passport, user_id: user.id });
  if (passportError) return fail(dbError(passportError));

  const { error } = await supabase.rpc("submit_tournament_registration", {
    p_tournament: d.tournamentId,
    p_mobile: d.mobile,
    p_date_of_birth: d.date_of_birth,
    p_jersey_name: d.jersey_name,
    p_jersey_number: d.jersey_number,
    p_jersey_size: d.jersey_size,
    p_proof_path: d.proofPath,
    p_reference: d.reference || null,
  });
  if (error) return fail(dbError(error));

  revalidatePath(`/register/${d.slug}`);
  revalidatePath("/dashboard");
  revalidatePath("/passport", "layout");
  return ok("Registration submitted! The organisers will verify your payment and approve your entry.");
}

export async function withdrawAction(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = str(form, "registration_id");
  if (!z.string().uuid().safeParse(id).success) return fail("Invalid registration.");
  const { error } = await supabase.rpc("withdraw_registration", { p_registration: id });
  if (error) return fail(dbError(error));
  revalidatePath(`/register/${str(form, "slug")}`);
  revalidatePath("/dashboard");
  return ok("Registration withdrawn.");
}
