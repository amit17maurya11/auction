"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requirePlayer } from "@/lib/auth";
import { dbError, fail, ok, type ActionResult } from "@/lib/actions";

export async function setAchievementDisplay(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, player } = await requirePlayer();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return fail("Invalid achievement.");
  const display = form.get("display") === "true";
  const { error } = await supabase
    .from("player_achievements")
    .update({ is_displayed: display })
    .eq("id", id.data)
    .eq("player_id", player.id);
  if (error) return fail(dbError(error));
  revalidatePath("/passport/achievements");
  revalidatePath(`/players/${player.player_code}`);
  return ok(display ? "Shown on your profile." : "Hidden from your profile.");
}
