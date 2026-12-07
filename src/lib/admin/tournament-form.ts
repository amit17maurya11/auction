import { z } from "zod";
import { slugify } from "@/lib/format";

const money = z.coerce.number().int().min(0).max(1_000_000_000_000);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));
const optDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Invalid date");

export const tournamentSchema = z
  .object({
    name: z.string().trim().min(3, "Name must be at least 3 characters").max(120),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Slug may contain lowercase letters, numbers and single dashes")
      .max(60),
    description: optText(4000),
    city: optText(80),
    venue: optText(120),
    format: z.string().trim().min(1).max(30),
    start_date: optDate,
    end_date: optDate,
    is_public: z.boolean(),
    registration_fee: money,
    payment_instructions: optText(2000),
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code"),
    team_budget: money.refine((v) => v > 0, "Team budget must be positive"),
    min_base_price: money,
    min_squad_size: z.coerce.number().int().min(1).max(40),
    max_squad_size: z.coerce.number().int().min(1).max(40),
  })
  .refine((v) => v.max_squad_size >= v.min_squad_size, { message: "Max squad size must be ≥ min squad size", path: ["max_squad_size"] })
  .refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, { message: "End date must be after start date", path: ["end_date"] })
  .refine((v) => v.min_base_price * v.min_squad_size <= v.team_budget, {
    message: "Team budget must cover the minimum squad at minimum base price",
    path: ["team_budget"],
  });

export function parseTournamentForm(form: FormData) {
  const get = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
  return tournamentSchema.safeParse({
    name: get("name"),
    // Accept anything typed ("/KPL-cup-2027/", "KPL Cup 2027") and normalise it.
    slug: slugify(get("slug")) || slugify(get("name")),
    description: get("description"),
    city: get("city"),
    venue: get("venue"),
    format: get("format") || "T20",
    start_date: get("start_date"),
    end_date: get("end_date"),
    is_public: form.get("is_public") === "on",
    registration_fee: get("registration_fee") || "0",
    payment_instructions: get("payment_instructions"),
    currency: get("currency") || "INR",
    team_budget: get("team_budget"),
    min_base_price: get("min_base_price") || "0",
    min_squad_size: get("min_squad_size"),
    max_squad_size: get("max_squad_size"),
  });
}
