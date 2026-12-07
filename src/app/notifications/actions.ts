"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { dbError, fail, ok, type ActionResult } from "@/lib/actions";

const uuid = z.string().uuid();

export async function markNotificationRead(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, user } = await requireUser("/notifications");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return fail("Invalid notification.");
  const read = form.get("read") !== "false";
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: read ? new Date().toISOString() : null })
    .eq("id", id.data)
    .eq("user_id", user.id);
  if (error) return fail(dbError(error));
  revalidatePath("/notifications");
  return ok();
}

export async function markAllNotificationsRead(_prev?: ActionResult | null, _form?: FormData): Promise<ActionResult> {
  void _prev;
  void _form;
  const { supabase } = await requireUser("/notifications");
  const { data, error } = await supabase.rpc("mark_all_notifications_read");
  if (error) return fail(dbError(error));
  revalidatePath("/notifications");
  return ok(`${data ?? 0} marked as read.`);
}

export async function deleteNotification(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, user } = await requireUser("/notifications");
  const id = uuid.safeParse(form.get("id"));
  if (!id.success) return fail("Invalid notification.");
  const { error } = await supabase.from("notifications").delete().eq("id", id.data).eq("user_id", user.id);
  if (error) return fail(dbError(error));
  revalidatePath("/notifications");
  return ok();
}

export async function deleteReadNotifications(_prev?: ActionResult | null, _form?: FormData): Promise<ActionResult> {
  void _prev;
  void _form;
  const { supabase, user } = await requireUser("/notifications");
  const { error } = await supabase.from("notifications").delete().eq("user_id", user.id).not("read_at", "is", null);
  if (error) return fail(dbError(error));
  revalidatePath("/notifications");
  return ok("Read notifications cleared.");
}

export async function savePreferences(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, user } = await requireUser("/notifications/preferences");
  const { data: types, error: typesErr } = await supabase.from("notification_types").select("code");
  if (typesErr) return fail(dbError(typesErr));
  const rows = ((types as { code: string }[]) ?? []).map((t) => ({
    user_id: user.id,
    type: t.code,
    in_app: form.get(`type:${t.code}`) === "on",
    email: form.get(`email:${t.code}`) === "on",
    updated_at: new Date().toISOString(),
  }));
  const { error } = await supabase.from("notification_preferences").upsert(rows, { onConflict: "user_id,type" });
  if (error) return fail(dbError(error));
  revalidatePath("/notifications/preferences");
  return ok("Preferences saved.");
}
