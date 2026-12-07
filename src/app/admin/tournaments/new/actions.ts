"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { dbError, fail, type ActionResult } from "@/lib/actions";
import { slugify } from "@/lib/format";
import { parseTournamentForm } from "@/lib/admin/tournament-form";

export async function createTournament(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, user, profile } = await requireUser();
  if (profile.role !== "organizer" && profile.role !== "admin") return fail("Only organisers can create tournaments.");
  if (!String(form.get("slug") ?? "").trim()) form.set("slug", slugify(String(form.get("name") ?? "")));
  const parsed = parseTournamentForm(form);
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const { data, error } = await supabase
    .from("tournaments")
    .insert({ ...parsed.data, created_by: user.id, status: "draft" })
    .select("id")
    .single();
  if (error) return fail(error.code === "23505" ? "That URL slug is already taken." : dbError(error));
  redirect(`/admin/tournaments/${data.id}`);
}
