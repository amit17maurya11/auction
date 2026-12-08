import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import type { SimSession, Tournament } from "@/lib/types";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState } from "@/components/ui/misc";
import { Field, Input, Select } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { StatusBadge } from "@/components/ui/badge";
import { createSimulation } from "./actions";
import { ArrowRight, Bot, Gamepad2, Play, ShieldCheck, Sparkles } from "lucide-react";
import { SectionTitle } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Auction simulator" };

export default async function SimulatorPage() {
  const { supabase, user } = await requireUser("/simulator");
  const [{ data: sessions }, { data: memberTeams }, { data: openTournaments }] = await Promise.all([
    supabase.from("sim_sessions").select("*").eq("owner_id", user.id).order("created_at", { ascending: false }).limit(50),
    supabase.from("team_members").select("team:teams(tournament:tournaments(*))").eq("user_id", user.id),
    supabase.from("tournaments").select("*").in("status", ["registration", "auction"]).order("created_at", { ascending: false }).limit(30),
  ]);
  // eligible pools: tournaments I'm part of + visible upcoming tournaments
  const pools = new Map<string, Tournament>();
  for (const m of (memberTeams as unknown as { team: { tournament: Tournament | null } | null }[]) ?? []) {
    if (m.team?.tournament) pools.set(m.team.tournament.id, m.team.tournament);
  }
  for (const t of (openTournaments as Tournament[]) ?? []) pools.set(t.id, t);
  const poolList = Array.from(pools.values());
  const counts = new Map<string, number>();
  await Promise.all(
    poolList.map(async (t) => {
      const { count } = await supabase
        .from("registrations")
        .select("id", { count: "exact", head: true })
        .eq("tournament_id", t.id)
        .eq("status", "approved");
      counts.set(t.id, count ?? 0);
    }),
  );
  const eligible = poolList.filter((t) => (counts.get(t.id) ?? 0) >= 2);
  const defaults = eligible[0];
  const list = (sessions as SimSession[]) ?? [];

  return (
    <div>
      <section className="surface-stadium pitch-stripes relative mb-8 overflow-hidden rounded-2xl px-6 py-8 text-white shadow-raised ring-1 ring-white/10 sm:px-8 sm:py-10">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-brand-300">
          <Gamepad2 className="size-4" aria-hidden /> Practice mode
        </p>
        <h1 className="mt-2 font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">Auction simulator</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-slate-300">
          Practise bidding against AI-controlled teams before the real auction. Practice results are stored separately and never affect real
          tournaments, auctions or squads.
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
            <Bot className="size-3.5 text-brand-300" aria-hidden /> Strategy-driven AI teams
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
            <ShieldCheck className="size-3.5 text-brand-300" aria-hidden /> Isolated from real auctions
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
            <Sparkles className="size-3.5 text-gold-300" aria-hidden /> Final squad report
          </span>
        </div>
      </section>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader title="New practice auction" description="Set up the pool, teams and rules" icon={<Play />} />
          <CardBody>
            <ActionForm action={createSimulation} className="space-y-4">
              <Field label="Session name" htmlFor="name">
                <Input id="name" name="name" required defaultValue="Practice auction" maxLength={80} />
              </Field>
              <Field
                label="Player pool"
                htmlFor="pool"
                hint="A tournament pool copies its approved players and verified stats into this practice session."
              >
                <Select id="pool" name="pool" defaultValue={defaults?.id ?? "sample"}>
                  <option value="sample">Sample players (generated for practice)</option>
                  {eligible.map((t) => (
                    <option key={t.id} value={t.id}>
                      Copy of {t.name} pool ({counts.get(t.id)} players)
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Your team name" htmlFor="my_team">
                <Input id="my_team" name="my_team" required defaultValue="My XI" maxLength={40} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Teams (incl. you)" htmlFor="num_teams">
                  <Input id="num_teams" name="num_teams" type="number" min={2} max={12} defaultValue={6} required />
                </Field>
                <Field label="Budget per team" htmlFor="budget">
                  <Input id="budget" name="budget" type="number" min={1} defaultValue={defaults?.team_budget ?? 1000000} required />
                </Field>
                <Field label="Min squad" htmlFor="min_squad">
                  <Input id="min_squad" name="min_squad" type="number" min={1} max={30} defaultValue={defaults?.min_squad_size ?? 11} required />
                </Field>
                <Field label="Max squad" htmlFor="max_squad">
                  <Input id="max_squad" name="max_squad" type="number" min={1} max={30} defaultValue={defaults?.max_squad_size ?? 15} required />
                </Field>
                <Field label="Bid increment" htmlFor="increment">
                  <Input id="increment" name="increment" type="number" min={1} defaultValue={5000} required />
                </Field>
                <Field label="Sample base price" htmlFor="base_price" hint="Used for sample players & reserve">
                  <Input id="base_price" name="base_price" type="number" min={1} defaultValue={defaults?.min_base_price ?? 10000} required />
                </Field>
              </div>
              <Field label="AI team aggression" htmlFor="aggression">
                <Select id="aggression" name="aggression" defaultValue="0.6">
                  <option value="0.3">Cautious</option>
                  <option value="0.6">Balanced</option>
                  <option value="0.9">Aggressive</option>
                </Select>
              </Field>
              <SubmitButton className="w-full" size="lg" pendingText="Setting up…">
                <Play aria-hidden /> Create practice auction
              </SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>

        <div className="space-y-3 lg:col-span-3">
          <SectionTitle title="Your practice sessions" />
          {list.length === 0 ? (
            <EmptyState title="No practice sessions yet" description="Create one to rehearse your bidding strategy." icon={<Gamepad2 />} />
          ) : (
            list.map((s) => (
              <Link
                key={s.id}
                href={`/simulator/${s.id}`}
                className="group flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card transition-[box-shadow,border-color] duration-200 hover:border-brand-300 hover:shadow-raised sm:p-5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-brand-300" aria-hidden>
                    <Gamepad2 className="size-5" />
                  </span>
                  <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900 group-hover:text-brand-800">{s.name}</p>
                  <p className="text-xs text-slate-500">
                    {s.source === "sample" ? "Sample pool" : "Tournament pool copy"} · {s.num_teams} teams · {formatMoney(s.budget)} each ·{" "}
                    {formatDate(s.created_at)}
                  </p>
                  </div>
                </div>
                <span className="flex items-center gap-2">
                  <StatusBadge status={s.status === "setup" ? "scheduled" : s.status} label={s.status === "setup" ? "Not started" : s.status} />
                  <ArrowRight className="size-4 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-brand-700" aria-hidden />
                </span>
              </Link>
            ))
          )}
          <Alert tone="info">
            Tip: build your shortlist and role targets in your team&apos;s squad planner first, then rehearse with a copy of the real pool.
          </Alert>
        </div>
      </div>
    </div>
  );
}
