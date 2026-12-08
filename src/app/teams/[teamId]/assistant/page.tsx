import Link from "next/link";
import type { Metadata } from "next";
import { requireTeamMember } from "@/lib/auth";
import { buildAssistantContext } from "@/lib/team/assistant";
import type { AssistantMessage } from "@/lib/types";
import { PLAYING_ROLES, formatMoney, timeAgo } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { AnalysisPanel } from "@/components/team/analysis-panel";
import { AssistantForm } from "@/components/team/assistant-form";
import { Bot, Cpu, MessagesSquare, ShieldCheck, Sparkles, Target, ThumbsUp, User } from "lucide-react";
import { SectionTitle } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Auction Intelligence Assistant" };

export default async function AssistantPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const { supabase, team, tournament } = await requireTeamMember(teamId);
  const [ctx, { data: hist }] = await Promise.all([
    buildAssistantContext(supabase, team, tournament),
    supabase.from("assistant_messages").select("*").eq("team_id", team.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const history = (hist as AssistantMessage[]) ?? [];
  const cur = tournament.currency;
  const aiEnabled = Boolean(process.env.ANTHROPIC_API_KEY);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-5 sm:flex-row sm:items-center">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-700 text-white shadow-sm" aria-hidden>
          <Bot className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">Auction Intelligence Assistant</h2>
          <p className="mt-0.5 text-sm leading-relaxed text-slate-600">
            Analyses your squad, purse, role needs, shortlist and the verified statistics of the available pool.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-brand-800 ring-1 ring-brand-200 sm:self-center">
          <ShieldCheck className="size-4" aria-hidden /> Advice only — never bids
        </span>
      </div>
      <Alert tone="info">It only gives advice — it never places bids. Every bid stays under your control.</Alert>

      <AnalysisPanel analysis={ctx.analysis} currency={cur} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Best available fits" description="Ranked by role need, verified performance and affordability" icon={<Target />} />
          {ctx.fits.length === 0 ? (
            <CardBody>
              <p className="text-sm text-slate-500">No affordable available players match your outstanding role needs.</p>
            </CardBody>
          ) : (
            <ul className="divide-y divide-slate-100">
              {ctx.fits.map((f) => (
                <li key={f.player.id}>
                  <Link href={`/teams/${team.id}/players/${f.player.id}`} className="flex min-h-14 items-center justify-between gap-3 px-5 py-2.5 text-sm transition-colors hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-900">{f.player.full_name}</span>
                      <span className="text-xs text-slate-500">
                        {PLAYING_ROLES[f.player.playing_role]} · {f.player.stats?.matches ?? 0} verified matches
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-xs">
                      <span className="block font-display text-lg font-bold leading-5 tabular-nums text-slate-900">{f.rating.toFixed(0)}<span className="ml-1 font-sans text-[10px] font-semibold uppercase tracking-wider text-slate-500">rating</span></span>
                      <span className="text-slate-500">base {formatMoney(f.player.base_price, cur)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Shortlist fit" description="Which shortlisted players suit your current strategy" icon={<ThumbsUp />} />
          {ctx.shortlistFit.length === 0 ? (
            <CardBody>
              <p className="text-sm text-slate-500">
                Your shortlist is empty. <Link href={`/teams/${team.id}/planner`} className="text-brand-700 hover:underline">Add players</Link>.
              </p>
            </CardBody>
          ) : (
            <ul className="divide-y divide-slate-100">
              {ctx.shortlistFit.map((s) => (
                <li key={s.entry.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                  <span className="font-semibold text-slate-900">{s.entry.player.full_name}</span>
                  <span className="flex flex-wrap gap-1">
                    {!s.available ? (
                      <Badge tone="slate">Unavailable</Badge>
                    ) : (
                      <>
                        <Badge tone={s.fillsGap ? "green" : "slate"}>{s.fillsGap ? "Fills a need" : "Role covered"}</Badge>
                        <Badge tone={s.affordable ? "green" : "red"}>{s.affordable ? "Affordable" : "Over max bid"}</Badge>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {ctx.comparables.length > 0 && (
            <CardBody className="border-t border-slate-100">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Comparable alternatives</h3>
              <ul className="space-y-1.5 text-sm">
                {ctx.comparables.map((c) => (
                  <li key={c.player.id}>
                    <span className="font-medium">{c.player.full_name}</span>
                    <span className="text-slate-500"> → {c.similar.map((s) => s.full_name).join(", ") || "no close match"}</span>
                  </li>
                ))}
              </ul>
            </CardBody>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Ask the assistant"
          description={aiEnabled ? "AI-written advice grounded in your team data" : "AI advice is not configured — answers use the rule-based analysis"}
          icon={<Sparkles />}
          action={
            <Badge tone={aiEnabled ? "purple" : "slate"}>
              {aiEnabled ? <Sparkles aria-hidden /> : <Cpu aria-hidden />} {aiEnabled ? "AI enabled" : "Rule-based"}
            </Badge>
          }
        />
        <CardBody>
          <AssistantForm teamId={team.id} />
        </CardBody>
      </Card>

      <section aria-label="Conversation history">
        <SectionTitle title="Conversation history" action={history.length > 0 ? <span className="text-xs text-slate-500">Most recent first</span> : undefined} />
        {history.length === 0 ? (
          <EmptyState title="No questions yet" description="Ask about role needs, budget split or which shortlisted players fit." icon={<MessagesSquare />} />
        ) : (
          <ol className="space-y-6">
            {history.map((m) => (
              <li key={m.id} className="space-y-3">
                <div className="flex justify-end gap-2.5">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-slate-900 px-4 py-3 text-sm leading-relaxed text-white shadow-sm">
                    {m.question}
                  </div>
                  <span className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600" aria-hidden>
                    <User className="size-4" />
                  </span>
                </div>
                <div className="flex gap-2.5">
                  <span className="mt-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white" aria-hidden>
                    <Bot className="size-4" />
                  </span>
                  <div className="min-w-0 max-w-[90%] rounded-2xl rounded-tl-md border border-slate-200/80 bg-white px-4 py-3 shadow-card">
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{m.answer}</div>
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-400">
                      {m.model === "rule-based" ? <Cpu className="size-3.5" aria-hidden /> : <Sparkles className="size-3.5" aria-hidden />}
                      {timeAgo(m.created_at)} · {m.model === "rule-based" ? "Rule-based analysis" : `AI (${m.model})`}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
