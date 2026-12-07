import { z } from "zod";

const roles = ["batsman", "bowler", "all_rounder", "wicket_keeper"] as const;
const batting = ["right_hand", "left_hand"] as const;
const bowling = [
  "none",
  "right_arm_fast",
  "right_arm_medium",
  "right_arm_off_spin",
  "right_arm_leg_spin",
  "left_arm_fast",
  "left_arm_medium",
  "left_arm_orthodox",
  "left_arm_wrist_spin",
] as const;

export const passportSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your full name").max(80, "Name is too long"),
  date_of_birth: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => {
      if (!v) return true;
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) return false;
      const age = (Date.now() - d.getTime()) / (365.25 * 24 * 3600 * 1000);
      return age >= 5 && age <= 100;
    }, "Enter a valid date of birth"),
  city: z
    .string()
    .trim()
    .max(60, "City is too long")
    .optional()
    .transform((v) => (v ? v : null)),
  playing_role: z.enum(roles, { message: "Choose your playing role" }),
  batting_style: z.enum(batting, { message: "Choose your batting style" }),
  bowling_style: z.enum(bowling, { message: "Choose your bowling style" }),
  bio: z
    .string()
    .trim()
    .max(1000, "Bio must be under 1000 characters")
    .optional()
    .transform((v) => (v ? v : null)),
  photo_url: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null)),
  is_public: z.boolean(),
});

export type PassportInput = z.infer<typeof passportSchema>;
