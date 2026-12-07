"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";

export async function moderate(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const parsed = z
    .object({ video_id: z.string().uuid(), decision: z.enum(["approved", "rejected"]), reason: z.string().trim().max(300) })
    .safeParse({ video_id: str(form, "video_id"), decision: str(form, "decision"), reason: str(form, "reason") });
  if (!parsed.success) return fail("Invalid request.");
  const d = parsed.data;
  if (d.decision === "rejected" && d.reason.length < 3) return fail("Give the player a reason for rejecting.");
  const { error } = await supabase.rpc("moderate_video", {
    p_video: d.video_id,
    p_status: d.decision,
    p_reason: d.decision === "rejected" ? d.reason : null,
  });
  if (error) return fail(dbError(error));
  revalidatePath("/admin/moderation");
  return ok(d.decision === "approved" ? "Approved." : "Rejected.");
}
