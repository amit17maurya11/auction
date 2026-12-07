"use server";

import { revalidatePath } from "@/lib/revalidate";
import { redirect } from "next/navigation";
import { requireUser, getMyPlayer } from "@/lib/auth";
import { dbError, fail, ok, bool, type ActionResult } from "@/lib/actions";
import { passportSchema } from "@/lib/passport/schema";

export async function savePassport(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, user } = await requireUser("/passport/edit");
  const parsed = passportSchema.safeParse({
    full_name: form.get("full_name") ?? "",
    date_of_birth: form.get("date_of_birth") ?? "",
    city: form.get("city") ?? "",
    playing_role: form.get("playing_role"),
    batting_style: form.get("batting_style"),
    bowling_style: form.get("bowling_style"),
    bio: form.get("bio") ?? "",
    photo_url: form.get("photo_url") ?? "",
    is_public: bool(form, "is_public"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const data = parsed.data;

  // Photos must come from this user's folder in the avatars bucket.
  if (data.photo_url) {
    const prefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${user.id}/`;
    if (!data.photo_url.startsWith(prefix)) return fail("Please upload your photo using the upload button.");
  }

  const existing = await getMyPlayer();
  if (existing) {
    const { error } = await supabase.from("players").update(data).eq("id", existing.id);
    if (error) return fail(dbError(error));
    revalidatePath("/passport", "layout");
    revalidatePath(`/players/${existing.player_code}`);
    const resetVerification =
      existing.is_verified && (existing.full_name !== data.full_name || (existing.date_of_birth ?? null) !== data.date_of_birth);
    return ok(
      resetVerification
        ? "Saved. Because you changed your name or date of birth, your passport needs to be re-verified by an organiser."
        : "Passport saved.",
    );
  }

  const { error } = await supabase.from("players").insert({ ...data, user_id: user.id });
  if (error) return fail(dbError(error));
  revalidatePath("/", "layout");
  redirect("/passport?welcome=1");
}
