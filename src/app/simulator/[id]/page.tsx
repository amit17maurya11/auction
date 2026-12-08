import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import type { SimPlayer, SimSession, SimTeam } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES, fmtNum, formatMoney } from "@/lib/format";
import { teamStates } from "@/lib/team/simulator";
import { Card, CardHeader } from "@/components/ui/card";
import { Alert, Avatar, PageHeader } from "@/components/ui/misc";
import { Input } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { RoleBadge } from "@/components/player/role-badge";
import { SimReport } from "@/components/simulator/sim-report";
import { cn } from "@/components/ui/cn";
import { deleteSimulation } from "../actions";
import { simAutoFinish, simBid, simHammer, simRestart, startSimulation } from "./actions";
import { ArrowLeft, Bot, Crown, FastForward, Gavel, Hourglass, ListOrdered, Lock, Play, RotateCcw, ShieldCheck, Trash2, Users, Wallet } from "lucide-react";

export const metadata: Metadata = { title: "Practice auction" };
export const dynamic = "force-dynamic";

type SimBidRow = { id: number; sim_team_id: string; amount: number; created_at: string };

export default async function SimSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const { supabase } = await requireUser(`/simulator/${id}`);
  const { data: sessionData } = await supabase.from("sim_sessions").select("*").eq("id", id).maybeSingle<SimSession>();
  if (!sessionData) notFound();
  const session = sessionData;
  const [{ data: teamsData }, { data: playersData }, { data: bidsData }] = await Promise.all([
    supabase.from("sim_teams").select("*").eq("session_id", id).order("is_user", { ascending: false }).order("name"),
    supabase.from("sim_players").select("*").eq("session_id", id).order("lot_order"),
    session.current_player_id
      ? supabase.from("sim_bids").select("id, sim_team_id, amount, created_at").eq("sim_player_id", session.current_player_id).order("id", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] as SimBidRow[] }),
  ]);
  const teams = (teamsData as SimTeam[]) ?? [];
  const players = (playersData as SimPlayer[]) ?? [];
  const bids = (bidsData as SimBidRow[]) ?? [];
  const minBase = players.length ? Math.min(...players.map((p) => p.base_price)) : 0;
  const states = teamStates(session, teams, players, minBase);
  const me = states.find((s) => s.team.is_user);
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const current = players.find((p) => p.id === session.current_player_id && p.status === "live") ?? null;
  const done = players.filter((p) => p.status === "sold" || p.status === "unsold").length;
  const upcoming = players.filter((p) => p.status === "queued").slice(0, 8);

  const hidden = <input type="hidden" name="id" value={session.id} />;
  const next = current ? (current.current_bid === null ? current.base_price : current.current_bid + session.bid_increment) : 0;
  const iLead = current?.current_team_id === me?.team.id;
  const canBid = Boolean(current && me && !iLead && next <= me.maxBid);

  return (
    <div>
      <PageHeader
        eyebrow={
          <Link href="/simulator" className="inline-flex items-center gap-1 hover:underline">
            <ArrowLeft className="size-3.5" aria-hidden /> Auction simulator
          </Link>
        }
        title={session.name}
        description={`${session.source === "sample" ? "Sample player pool" : "Copy of a tournament pool"} · ${teams.length} teams · ${formatMoney(session.budget)} purse · squad ${session.min_squad_size}–${session.max_squad_size} · increment ${formatMoney(session.bid_increment)}`}
        actions={
          <>
            <StatusBadge status={session.status === "setup" ? "scheduled" : session.status} label={session.status === "setup" ? "Not started" : session.status} />
            {session.status !== "setup" && (
              <ActionForm action={simRestart} confirm="Reset this practice auction to the start?">
                {hidden}
                <SubmitButton size="sm" variant="outline">
                  <RotateCcw aria-hidden /> Restart
                </SubmitButton>
              </ActionForm>
            )}
            <ActionForm action={deleteSimulation} confirm="Delete this practice session?">
              {hidden}
              <SubmitButton size="sm" variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700">
                <Trash2 aria-hidden /> Delete
              </SubmitButton>
            </ActionForm>
          </>
        }
      />
      <Alert tone="info">Practice mode — nothing here affects real tournaments, auctions, budgets or squads.</Alert>

      <div className="mt-6">
        {session.status === "setup" && (
          <section className="surface-stadium pitch-stripes overflow-hidden rounded-2xl px-6 py-12 text-center text-white shadow-raised ring-1 ring-white/10">
            <span className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-white/10 text-brand-300 ring-1 ring-white/15" aria-hidden>
              <Gavel className="size-8" />
            </span>
            <div className="mx-auto mt-6 grid max-w-md grid-cols-2 gap-3">
              <div className="rounded-xl bg-white/5 px-4 py-3 ring-1 ring-white/10">
                <p className="font-display text-4xl font-bold tabular-nums">{players.length}</p>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Players ready</p>
              </div>
              <div className="rounded-xl bg-white/5 px-4 py-3 ring-1 ring-white/10">
                <p className="font-display text-4xl font-bold tabular-nums">{teams.length - 1}</p>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">AI teams waiting</p>
              </div>
            </div>
            <p className="sr-only">
              {players.length} players ready · {teams.length - 1} AI teams waiting
            </p>
            <p className="mx-auto mt-5 max-w-md text-sm leading-relaxed text-slate-300">
              AI teams bid using strategies (balanced, batting-heavy, bowling-heavy, value hunter), their role needs and remaining purse.
            </p>
            <ActionForm action={startSimulation} className="mt-6">
              {hidden}
              <SubmitButton size="lg" pendingText="Starting…" className="min-w-64 bg-gold-400 text-ink-950 shadow-sm hover:bg-gold-300 active:bg-gold-500 disabled:bg-gold-400/40 disabled:text-ink-950/60">
                <Play aria-hidden /> Start practice auction
              </SubmitButton>
            </ActionForm>
          </section>
        )}

        {session.status === "completed" && <SimReport session={session} states={states} players={players} minBase={minBase} />}

        {session.status === "live" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-48 flex-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold text-slate-800">
                    Lot {done + 1} of {players.length}
                  </span>
                  <span className="text-xs text-slate-500">{Math.round((done / Math.max(players.length, 1)) * 100)}% complete</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden>
                  <div className="h-full rounded-full bg-brand-600" style={{ width: `${(done / Math.max(players.length, 1)) * 100}%` }} />
                </div>
              </div>
              <ActionForm action={simAutoFinish} confirm="Pass on all remaining players and let the AI teams finish the auction?">
                {hidden}
                <SubmitButton size="sm" variant="outline" pendingText="Simulating…">
                  <FastForward aria-hidden /> Auto-finish (pass the rest)
                </SubmitButton>
              </ActionForm>
            </div>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <section
                aria-label="Player on the block"
                className="surface-stadium pitch-stripes relative overflow-hidden rounded-2xl p-5 text-white shadow-raised ring-1 ring-white/10 sm:p-7 lg:col-span-2"
              >
                {!current ? (
                  <div className="flex min-h-64 flex-col items-center justify-center text-center">
                    <span className="flex size-14 items-center justify-center rounded-2xl bg-white/10 text-brand-300" aria-hidden>
                      <Hourglass className="size-7" />
                    </span>
                    <h2 className="mt-4 font-display text-3xl font-bold">No player on the block</h2>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-gold-400 px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-ink-950">
                        Practice
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-300">On the block</span>
                    </div>
                    <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-4">
                        <Avatar name={current.name} size={88} className="ring-4 ring-white/15" />
                        <div className="min-w-0">
                          <h2 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{current.name}</h2>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <RoleBadge role={current.playing_role} />
                            <Badge tone="gold">Rating {Number(current.rating).toFixed(0)}</Badge>
                            {current.source_player_id === null && <Badge tone="dark">Sample player</Badge>}
                          </div>
                          <p className="mt-2 text-sm text-slate-300">
                            {BATTING_STYLES[current.batting_style]}
                            {current.bowling_style !== "none" && ` · ${BOWLING_STYLES[current.bowling_style]}`}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 rounded-2xl bg-black/30 px-5 py-4 ring-1 ring-white/10 sm:min-w-56 sm:text-right">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">
                          {current.current_bid === null ? "Base price" : "Current bid"}
                        </p>
                        <p
                          key={current.current_bid ?? "base"}
                          className={cn(
                            "animate-pop font-display text-5xl font-bold leading-none tabular-nums",
                            current.current_bid === null ? "text-white" : "text-gold-300",
                          )}
                        >
                          {formatMoney(current.current_bid ?? current.base_price)}
                        </p>
                        <p className={cn("mt-3 text-sm font-semibold", iLead ? "text-brand-300" : "text-slate-300")}>
                          {current.current_team_id ? (iLead ? "You lead" : `by ${teamName.get(current.current_team_id)}`) : "No bids yet"}
                        </p>
                      </div>
                    </div>

                    <dl className="grid grid-cols-5 gap-px overflow-hidden rounded-xl bg-white/10 text-center">
                      {[
                        ["M", current.stats.matches ?? 0],
                        ["Runs", current.stats.runs ?? 0],
                        ["SR", fmtNum(current.stats.strike_rate, 1)],
                        ["Wkts", current.stats.wickets ?? 0],
                        ["Econ", fmtNum(current.stats.economy)],
                      ].map(([k, v]) => (
                        <div key={String(k)} className="bg-ink-900/80 px-1 py-2.5">
                          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{k}</dt>
                          <dd className="font-display text-xl font-bold leading-6 tabular-nums">{v}</dd>
                        </div>
                      ))}
                    </dl>

                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Next valid bid</p>
                        <p className="font-display text-2xl font-bold tabular-nums">{formatMoney(next)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Your max allowed bid</p>
                        <p className="font-display text-2xl font-bold tabular-nums">{formatMoney(me?.maxBid ?? 0)}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {[next, next + session.bid_increment, next + session.bid_increment * 3, next + session.bid_increment * 5].map((amt, i) => (
                        <ActionForm key={amt} action={simBid} hideMessages={i !== 0}>
                          {hidden}
                          <input type="hidden" name="amount" value={amt} />
                          <SubmitButton
                            size="lg"
                            variant={i === 0 ? "primary" : "outline"}
                            className={cn(
                              "h-14 w-full font-display text-lg tabular-nums",
                              i === 0 && "bg-gold-400 text-ink-950 shadow-sm hover:bg-gold-300 active:bg-gold-500 disabled:bg-gold-400/40 disabled:text-ink-950/60",
                              i !== 0 &&
                                "border-white/20 bg-white/5 text-white shadow-none hover:border-white/40 hover:bg-white/10 disabled:border-white/10 disabled:bg-white/[0.03] disabled:text-white/35 disabled:hover:bg-white/[0.03]",
                            )}
                            disabled={!canBid || amt > (me?.maxBid ?? 0)}
                          >
                            {formatMoney(amt)}
                          </SubmitButton>
                        </ActionForm>
                      ))}
                    </div>
                    <ActionForm action={simBid} className="flex gap-2">
                      {hidden}
                      <Input
                        name="amount"
                        type="number"
                        min={next}
                        step={session.bid_increment}
                        placeholder={`Custom (≥ ${next})`}
                        disabled={!canBid}
                        aria-label="Custom bid"
                        className="h-12 border-white/20 bg-white/5 text-white placeholder:text-slate-400 hover:border-white/40 focus:border-brand-400 focus:ring-brand-400/25 disabled:bg-white/[0.03] disabled:text-slate-500"
                      />
                      <SubmitButton size="lg" disabled={!canBid} className="bg-white text-slate-900 hover:bg-brand-50 active:bg-brand-100 disabled:bg-white/60">
                        <Gavel aria-hidden /> Bid
                      </SubmitButton>
                    </ActionForm>
                    {!canBid && (iLead || (me && me.maxBid < next)) && (
                      <p className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm text-slate-200 ring-1 ring-inset ring-white/10">
                        {iLead ? <Crown className="size-4 shrink-0 text-gold-300" aria-hidden /> : <Lock className="size-4 shrink-0 text-slate-400" aria-hidden />}
                        {iLead ? "You hold the highest bid — hammer it down to win." : "This bid exceeds your max allowed bid."}
                      </p>
                    )}
                    <ActionForm action={simHammer}>
                      {hidden}
                      <SubmitButton
                        size="lg"
                        variant={iLead ? "primary" : "outline"}
                        className={cn("w-full", !iLead && "border-white/20 bg-white/5 text-white shadow-none hover:border-white/40 hover:bg-white/10")}
                        pendingText="Next player…"
                      >
                        <Gavel aria-hidden />
                        {iLead
                          ? `Sold to you for ${formatMoney(current.current_bid)} — next player`
                          : current.current_team_id
                            ? `Pass — sell to ${teamName.get(current.current_team_id)} for ${formatMoney(current.current_bid)}`
                            : "Pass — mark unsold"}
                      </SubmitButton>
                    </ActionForm>
                  </div>
                )}
              </section>
              <Card className="flex flex-col">
                <CardHeader title="Bids on this player" icon={<Gavel />} />
                <ol className="max-h-[32rem] flex-1 divide-y divide-slate-100 overflow-y-auto">
                  {bids.length === 0 && <li className="px-5 py-8 text-center text-sm text-slate-500">No bids yet.</li>}
                  {bids.map((b, i) => (
                    <li
                      key={b.id}
                      className={cn(
                        "flex items-center justify-between gap-3 px-5 py-2.5 text-sm",
                        i === 0 && "animate-fade-up bg-gold-50",
                        b.sim_team_id === me?.team.id ? "font-semibold text-brand-800" : "text-slate-700",
                      )}
                    >
                      <span className="truncate">{teamName.get(b.sim_team_id)}</span>
                      <span className="shrink-0 font-display text-base font-bold tabular-nums">{formatMoney(b.amount)}</span>
                    </li>
                  ))}
                </ol>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Purses" icon={<Wallet />} />
                <ul className="divide-y divide-slate-100">
                  {states.map((s) => {
                    const pct = session.budget > 0 ? Math.max(0, Math.min(100, Math.round((s.remaining / session.budget) * 100))) : 0;
                    return (
                      <li key={s.team.id} className={cn("grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3 sm:grid-cols-[1fr_auto_auto_auto]", s.team.is_user && "bg-brand-50/60")}>
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 truncate text-sm font-semibold text-slate-900">
                            {s.team.is_user ? <ShieldCheck className="size-4 shrink-0 text-brand-700" aria-hidden /> : <Bot className="size-4 shrink-0 text-slate-400" aria-hidden />}
                            <span className="truncate">{s.team.name}</span>
                            {s.team.is_user && <Badge tone="brand">You</Badge>}
                          </p>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                            <div className={cn("h-full rounded-full", s.team.is_user ? "bg-brand-600" : "bg-slate-400")} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-display text-lg font-bold leading-6 tabular-nums text-slate-900">{formatMoney(s.remaining)}</p>
                          <p className="text-[11px] text-slate-500">left · max bid {formatMoney(s.maxBid)}</p>
                        </div>
                        <div className="hidden text-right text-sm sm:block">
                          <p className="font-semibold tabular-nums text-slate-700">
                            {s.squad.length}/{session.max_squad_size}
                          </p>
                          <p className="text-[11px] text-slate-500">squad</p>
                        </div>
                        <div className="hidden text-right text-sm sm:block">
                          <p className="font-semibold tabular-nums text-slate-700">{formatMoney(s.spent)}</p>
                          <p className="text-[11px] text-slate-500">spent</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
              <Card>
                <CardHeader title={`Your squad (${me?.squad.length ?? 0})`} icon={<Users />} />
                <ul className="divide-y divide-slate-100">
                  {(me?.squad ?? []).length === 0 && <li className="px-5 py-6 text-sm text-slate-500">No purchases yet.</li>}
                  {(me?.squad ?? []).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                      <span className="min-w-0 truncate">
                        <span className="font-medium text-slate-900">{p.name}</span>{" "}
                        <span className="text-xs text-slate-500">{PLAYING_ROLES[p.playing_role]}</span>
                      </span>
                      <span className="shrink-0 font-display text-base font-bold tabular-nums text-slate-900">{formatMoney(p.sold_price)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>

            <Card>
              <CardHeader title="Coming up" icon={<ListOrdered />} />
              <ul className="grid divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0">
                {upcoming.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">This is the last player.</li>}
                {upcoming.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                    <span className="truncate font-medium text-slate-800">{p.name}</span>
                    <span className="shrink-0 text-xs text-slate-500">
                      {PLAYING_ROLES[p.playing_role]} · {formatMoney(p.base_price)} · <span className="font-semibold text-slate-700">{Number(p.rating).toFixed(0)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
