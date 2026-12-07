"use server";

import { revalidatePath } from "@/lib/revalidate";
import { z } from "zod";
import { requireTeamMember } from "@/lib/auth";
import { dbError, fail, ok, str, type ActionResult } from "@/lib/actions";
import { askClaude, buildAssistantContext, contextForModel, ruleBasedAdvice } from "@/lib/team/assistant";
import type { AssistantMessage } from "@/lib/types";

const schema = z.object({
  team_id: z.string().uuid(),
  question: z.string().trim().min(3, "Ask a question (at least 3 characters).").max(2000, "Question is too long."),
});

/**
 * Answers a team owner's question. Advice only: this action never touches
 * auction tables, it only reads team data and writes assistant_messages.
 */
export async function askAssistant(_: ActionResult | null, form: FormData): Promise<ActionResult> {
  const parsed = schema.safeParse({ team_id: str(form, "team_id"), question: str(form, "question") });
  if (!parsed.success) return fail(parsed.error.issues[0]!.message);
  const { supabase, team, tournament, user } = await requireTeamMember(parsed.data.team_id);

  const { data: allowed, error: rateErr } = await supabase.rpc("assistant_rate_ok");
  if (rateErr) return fail(dbError(rateErr));
  if (allowed === false) return fail("You've reached the limit of 20 assistant questions per hour. Please try again later.");

  const ctx = await buildAssistantContext(supabase, team, tournament);
  let answer: string;
  let model: string;
  if (process.env.ANTHROPIC_API_KEY) {
    const { data: hist } = await supabase
      .from("assistant_messages")
      .select("question, answer")
      .eq("team_id", team.id)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(3);
    const history = ((hist as Pick<AssistantMessage, "question" | "answer">[]) ?? []).reverse();
    const res = await askClaude(contextForModel(ctx, team, tournament), parsed.data.question, history);
    if (!res.ok) return fail(res.error);
    answer = res.text;
    model = res.model;
  } else {
    answer = ruleBasedAdvice(ctx, tournament.currency);
    model = "rule-based";
  }

  const { error } = await supabase.from("assistant_messages").insert({
    team_id: team.id,
    user_id: user.id,
    question: parsed.data.question,
    answer,
    model,
    context_summary: {
      remaining: ctx.analysis.remaining,
      squad: ctx.analysis.total,
      max_bid: ctx.analysis.maxBidNow,
      pool: ctx.pool.length,
      shortlist: ctx.shortlist.length,
    },
  });
  if (error) return fail(dbError(error));
  revalidatePath(`/teams/${team.id}/assistant`);
  return ok("Answer ready.");
}
