"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requirePlayer } from "@/lib/auth";
import { dbError, fail, ok, type ActionResult } from "@/lib/actions";
import { VIDEO_MAX_BYTES, VIDEO_MIME_TYPES, parseVideoLink } from "@/lib/passport/video";

const MAX_VIDEOS = 10;
const visibility = z.enum(["public", "teams", "private"], { message: "Choose who can watch" });
const meta = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(100, "Title is too long"),
  description: z
    .string()
    .trim()
    .max(500, "Description must be under 500 characters")
    .transform((v) => v || null),
  visibility,
});

function refresh(code: string) {
  revalidatePath("/passport/highlights");
  revalidatePath(`/players/${code}`);
}

async function underLimit(supabase: Awaited<ReturnType<typeof requirePlayer>>["supabase"], playerId: string) {
  const { count } = await supabase.from("player_videos").select("id", { count: "exact", head: true }).eq("player_id", playerId);
  return (count ?? 0) < MAX_VIDEOS;
}

export async function addVideoLink(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, player } = await requirePlayer();
  const parsed = meta.safeParse({
    title: form.get("title") ?? "",
    description: form.get("description") ?? "",
    visibility: form.get("visibility"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const link = parseVideoLink(String(form.get("url") ?? ""));
  if (!link) return fail("Paste a valid YouTube or Vimeo link.");
  if (!(await underLimit(supabase, player.id))) return fail(`You can have at most ${MAX_VIDEOS} highlight videos.`);
  const { error } = await supabase.from("player_videos").insert({
    player_id: player.id,
    source: link.source,
    external_id: link.externalId,
    ...parsed.data,
  });
  if (error) return fail(dbError(error));
  refresh(player.player_code);
  return ok("Link added. It will appear on your profile once an organiser approves it.");
}

/**
 * Called after the browser uploaded a file into highlights/<uid>/…: confirm the
 * object really exists and matches our limits before registering it.
 */
export async function finalizeVideoUpload(input: {
  path: string;
  title: string;
  description: string;
  visibility: string;
}): Promise<ActionResult> {
  const { supabase, player, user } = await requirePlayer();
  const parsed = meta.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);

  const pathRe = new RegExp(`^${user.id}/[0-9a-f-]{36}\\.(mp4|webm|mov)$`);
  if (!pathRe.test(input.path)) return fail("Invalid upload path.");
  const fileName = input.path.split("/")[1]!;

  const removeUpload = () => supabase.storage.from("highlights").remove([input.path]);

  const { data: objects, error: listErr } = await supabase.storage.from("highlights").list(user.id, { search: fileName, limit: 5 });
  if (listErr) return fail(listErr.message);
  const obj = objects?.find((o) => o.name === fileName);
  if (!obj) return fail("Upload not found. Please try again.");
  const size = Number(obj.metadata?.size ?? 0);
  const mime = String(obj.metadata?.mimetype ?? "");
  if (!VIDEO_MIME_TYPES.includes(mime as (typeof VIDEO_MIME_TYPES)[number]) || size <= 0 || size > VIDEO_MAX_BYTES) {
    await removeUpload();
    return fail("The uploaded file is not a supported video (MP4/WebM/MOV, max 100 MB).");
  }
  if (!(await underLimit(supabase, player.id))) {
    await removeUpload();
    return fail(`You can have at most ${MAX_VIDEOS} highlight videos.`);
  }
  const { error } = await supabase.from("player_videos").insert({
    player_id: player.id,
    source: "upload",
    storage_path: input.path,
    mime_type: mime,
    size_bytes: size,
    ...parsed.data,
  });
  if (error) {
    await removeUpload();
    return fail(dbError(error));
  }
  refresh(player.player_code);
  return ok("Uploaded. Your highlight is waiting for organiser approval.");
}

export async function updateVideo(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, player } = await requirePlayer();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return fail("Invalid video.");
  const parsed = meta.safeParse({
    title: form.get("title") ?? "",
    description: form.get("description") ?? "",
    visibility: form.get("visibility"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const { data: before } = await supabase.from("player_videos").select("title, description").eq("id", id.data).maybeSingle();
  if (!before) return fail("Video not found.");
  const { error } = await supabase.from("player_videos").update(parsed.data).eq("id", id.data).eq("player_id", player.id);
  if (error) return fail(dbError(error));
  refresh(player.player_code);
  const textChanged = before.title !== parsed.data.title || (before.description ?? null) !== parsed.data.description;
  return ok(textChanged ? "Saved. Edited highlights go back to moderation." : "Privacy updated.");
}

export async function deleteVideo(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase, player } = await requirePlayer();
  const id = z.string().uuid().safeParse(form.get("id"));
  if (!id.success) return fail("Invalid video.");
  const { data: video } = await supabase
    .from("player_videos")
    .select("id, storage_path")
    .eq("id", id.data)
    .eq("player_id", player.id)
    .maybeSingle<{ id: string; storage_path: string | null }>();
  if (!video) return fail("Video not found.");
  const { error } = await supabase.from("player_videos").delete().eq("id", video.id);
  if (error) return fail(dbError(error));
  if (video.storage_path) await supabase.storage.from("highlights").remove([video.storage_path]);
  refresh(player.player_code);
  return ok("Highlight deleted.");
}
