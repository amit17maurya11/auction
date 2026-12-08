"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Auction, AuctionLot, Bid, CareerStats, Player, Team } from "@/lib/types";
import {
  AUCTION_STATUS,
  BATTING_STYLES,
  BOWLING_STYLES,
  PLAYING_ROLES,
  fmtNum,
  formatDateTime,
  formatMoney,
  highestScore,
  timeAgo,
} from "@/lib/format";
import { placeBid } from "@/app/teams/[teamId]/auction/actions";
import { Card, CardHeader } from "@/components/ui/card";
import { Alert, Avatar, EmptyState, Spinner } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { RoleBadge, VerifiedBadge } from "@/components/player/role-badge";
import { cn } from "@/components/ui/cn";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Crown,
  ExternalLink,
  Gavel,
  History,
  Hourglass,
  ListOrdered,
  Lock,
  ShieldCheck,
  Star,
  Trophy,
  Wallet,
  Wifi,
  WifiOff,
  XCircle,
} from "lucide-react";

export type ShortlistInfo = { note: string | null; max_bid: number | null; priority: number; in_desired_squad: boolean };

type LotPlayer = Pick<Player, "id" | "full_name" | "player_code" | "photo_url" | "playing_role" | "batting_style" | "bowling_style" | "is_verified">;
type LotRow = AuctionLot & { player: LotPlayer | null };
type SquadRow = { team_id: string; price: number; player_id: string };

interface Props {
  tournament: { id: string; slug: string; currency: string; min_squad_size: number; max_squad_size: number; min_base_price: number };
  myTeamId: string;
  canBid: boolean;
  teams: Team[];
  shortlist: Record<string, ShortlistInfo>;
}

export function BiddingRoom({ tournament, myTeamId, canBid, teams, shortlist }: Props) {
  const supabase = createClient();
  const [auction, setAuction] = useState<Auction | null>(null);
  const [lots, setLots] = useState<LotRow[]>([]);
  const [squads, setSquads] = useState<SquadRow[]>([]);
  const [bids, setBids] = useState<Bid[]>([]);
  const [stats, setStats] = useState<CareerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [custom, setCustom] = useState("");
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const liveLot = useMemo(() => lots.find((l) => l.status === "live") ?? null, [lots]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const refresh = useCallback(async () => {
    const [a, l, s] = await Promise.all([
      supabase.from("auctions").select("*").eq("tournament_id", tournament.id).maybeSingle(),
      supabase
        .from("auction_lots")
        .select("*, player:players(id, full_name, player_code, photo_url, playing_role, batting_style, bowling_style, is_verified)")
        .eq("tournament_id", tournament.id)
        .order("lot_order"),
      supabase.from("squad_players").select("team_id, price, player_id").eq("tournament_id", tournament.id),
    ]);
    if (a.error || l.error || s.error) {
      setLoadError("Could not load auction data. Retrying when updates arrive…");
    } else {
      setLoadError(null);
    }
    setAuction((a.data as Auction | null) ?? null);
    const lotRows = (l.data as unknown as LotRow[]) ?? [];
    setLots(lotRows);
    setSquads((s.data as SquadRow[]) ?? []);
    const live = lotRows.find((x) => x.status === "live");
    if (live) {
      const { data: b } = await supabase.from("bids").select("*").eq("lot_id", live.id).order("amount", { ascending: false }).limit(25);
      setBids((b as Bid[]) ?? []);
    } else {
      setBids([]);
    }
    setLoading(false);
  }, [supabase, tournament.id]);

  const scheduleRefresh = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(refresh, 120);
  }, [refresh]);

  useEffect(() => {
    refresh();
    const filter = `tournament_id=eq.${tournament.id}`;
    const channel = supabase
      .channel(`auction-room:${tournament.id}:${myTeamId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "auctions", filter }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "auction_lots", filter }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "squad_players", filter }, scheduleRefresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "bids", filter }, (payload: { new: unknown }) => {
        const bid = payload.new as Bid;
        setBids((prev) => (prev.some((b) => b.id === bid.id) ? prev : [bid, ...prev].sort((x, y) => y.amount - x.amount)));
        setLots((prev) => prev.map((l) => (l.id === bid.lot_id ? { ...l, current_bid: bid.amount, current_team_id: bid.team_id } : l)));
      })
      .subscribe((status: string) => setConnected(status === "SUBSCRIBED"));
    return () => {
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [supabase, tournament.id, myTeamId, refresh, scheduleRefresh]);

  // stats for the player on the block
  const livePlayerId = liveLot?.player_id;
  useEffect(() => {
    setStats(null);
    setCustom("");
    setMessage(null);
    if (!livePlayerId) return;
    supabase
      .from("player_career_stats")
      .select("*")
      .eq("player_id", livePlayerId)
      .maybeSingle()
      .then(({ data }: { data: unknown }) => setStats((data as CareerStats | null) ?? null));
  }, [supabase, livePlayerId]);

  const purse = useMemo(() => {
    return teams.map((t) => {
      const mine = squads.filter((s) => s.team_id === t.id);
      const spent = mine.reduce((s, r) => s + r.price, 0);
      const remaining = t.budget - spent;
      const count = mine.length;
      const reserve = Math.max(tournament.min_squad_size - count - 1, 0) * tournament.min_base_price;
      const maxBid = count >= tournament.max_squad_size ? 0 : Math.max(0, remaining - reserve);
      return { team: t, spent, remaining, count, maxBid };
    });
  }, [teams, squads, tournament]);
  const me = purse.find((p) => p.team.id === myTeamId);

  const increment = auction?.bid_increment ?? 0;
  const nextBid = liveLot ? (liveLot.current_bid === null ? liveLot.base_price : liveLot.current_bid + increment) : 0;
  const iLead = liveLot?.current_team_id === myTeamId;
  const plan = liveLot ? shortlist[liveLot.player_id] : undefined;

  const blockReason = !canBid
    ? "Analysts can follow the auction but cannot bid."
    : !auction || auction.status !== "live"
      ? "Bidding opens when the auction is live."
      : !liveLot
        ? "Waiting for the auctioneer to put the next player on the block."
        : iLead
          ? "You hold the highest bid."
          : me && me.count >= tournament.max_squad_size
            ? "Your squad is full."
            : me && nextBid > me.maxBid
              ? `The next bid exceeds your maximum allowed bid (${formatMoney(me.maxBid, tournament.currency)}).`
              : null;

  function bid(amount: number) {
    if (!liveLot) return;
    setMessage(null);
    startTransition(async () => {
      const res = await placeBid({ lotId: liveLot.id, teamId: myTeamId, amount });
      setMessage(res.ok ? { ok: true, text: `Bid of ${formatMoney(amount, tournament.currency)} placed.` } : { ok: false, text: res.error });
      if (res.ok) setCustom("");
      scheduleRefresh();
    });
  }

  if (loading) {
    return (
      <div className="surface-stadium flex items-center justify-center gap-3 rounded-2xl px-6 py-20 text-sm text-slate-300">
        <Spinner className="text-brand-400" /> Connecting to the auction room…
      </div>
    );
  }

  if (!auction) {
    return (
      <EmptyState
        title="The auction hasn't been set up yet"
        description="Organisers will schedule the auction. You'll get a notification with the date."
        icon={<Gavel />}
      />
    );
  }

  const upcoming = lots.filter((l) => l.status === "queued").slice(0, 6);
  const recent = lots
    .filter((l) => l.status === "sold" || l.status === "unsold")
    .sort((a, b) => (b.closed_at ?? "").localeCompare(a.closed_at ?? ""))
    .slice(0, 6);
  const quick = [nextBid, nextBid + increment, nextBid + increment * 3, nextBid + increment * 5];
  const cur = tournament.currency;
  const isLive = auction.status === "live";
  const leader = liveLot?.current_team_id ? teamById.get(liveLot.current_team_id) : undefined;
  const meterPct = me && me.maxBid > 0 ? Math.min(100, Math.round((nextBid / me.maxBid) * 100)) : 100;
  const overMax = me ? nextBid > me.maxBid : true;
  const purseSorted = [...purse].sort((a, b) => b.remaining - a.remaining);
  const darkOutline =
    "border-white/20 bg-white/5 text-white shadow-none hover:border-white/40 hover:bg-white/10 active:bg-white/15 disabled:border-white/10 disabled:bg-white/[0.03] disabled:text-white/35 disabled:hover:bg-white/[0.03]";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge status={auction.status} label={`Auction ${AUCTION_STATUS[auction.status].toLowerCase()}`} />
          {auction.status === "scheduled" && auction.scheduled_at && (
            <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
              <CalendarClock className="size-4 text-slate-400" aria-hidden /> Starts {formatDateTime(auction.scheduled_at)}
            </span>
          )}
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset",
              connected ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-slate-100 text-slate-500 ring-slate-200",
            )}
          >
            {connected ? <Wifi className="size-3.5" aria-hidden /> : <WifiOff className="size-3.5" aria-hidden />}
            {connected ? "Live updates on" : "Connecting…"}
          </span>
        </div>
        <Link
          href={`/tournaments/${tournament.slug}/auction`}
          className="inline-flex items-center gap-1 rounded-lg text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
        >
          Public auction board <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      </div>
      {loadError && <Alert tone="warning">{loadError}</Alert>}
      <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
        <ShieldCheck className="size-4 text-brand-600" aria-hidden />
        All bids are placed manually by you. The assistant and planner only advise — nothing bids automatically.
      </p>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* ------------------------------------------------ the block */}
        <section
          aria-label="Player on the block"
          className="surface-stadium pitch-stripes relative overflow-hidden rounded-2xl p-5 text-white shadow-raised ring-1 ring-white/10 sm:p-7 lg:col-span-2"
        >
          {!liveLot || !liveLot.player ? (
            <div className="flex min-h-72 flex-col items-center justify-center text-center">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-white/10 text-brand-300" aria-hidden>
                {auction.status === "completed" ? <Trophy className="size-7" /> : <Hourglass className="size-7" />}
              </span>
              <h2 className="mt-4 font-display text-3xl font-bold tracking-tight">
                {auction.status === "completed" ? "The auction is complete" : "No player on the block"}
              </h2>
              <p className="mt-1 max-w-sm text-sm text-slate-300">
                {auction.status === "completed" ? "Check your final squad on the overview tab." : "The next player will appear here instantly."}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {isLive && (
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-white animate-pulse-ring">
                      <span className="size-1.5 rounded-full bg-white" aria-hidden /> Live
                    </span>
                  )}
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-300">Lot #{liveLot.lot_order}</span>
                </div>
                <Link
                  href={`/teams/${myTeamId}/players/${liveLot.player.id}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-300 hover:text-brand-200 hover:underline"
                  target="_blank"
                >
                  Open scouting view <ExternalLink className="size-3.5" aria-hidden />
                </Link>
              </div>

              <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <Avatar src={liveLot.player.photo_url} name={liveLot.player.full_name} size={96} className="ring-4 ring-white/15" />
                  <div className="min-w-0">
                    <h2 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{liveLot.player.full_name}</h2>
                    <p className="font-mono text-[11px] tracking-wide text-slate-400">{liveLot.player.player_code}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <RoleBadge role={liveLot.player.playing_role} />
                      <VerifiedBadge verified={liveLot.player.is_verified} />
                      {plan && (
                        <Badge tone="gold">
                          <Star aria-hidden /> {plan.in_desired_squad ? "Desired squad" : "Shortlisted"}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-2 text-sm text-slate-300">
                      {BATTING_STYLES[liveLot.player.batting_style]}
                      {liveLot.player.bowling_style !== "none" && ` · ${BOWLING_STYLES[liveLot.player.bowling_style]}`}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 rounded-2xl bg-black/30 px-5 py-4 ring-1 ring-white/10 sm:min-w-56 sm:text-right">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">
                    {liveLot.current_bid === null ? "Base price" : "Current bid"}
                  </p>
                  <p
                    key={liveLot.current_bid ?? "base"}
                    className={cn(
                      "animate-pop font-display text-5xl font-bold leading-none tabular-nums sm:text-6xl",
                      liveLot.current_bid === null ? "text-white" : "text-gold-300",
                    )}
                    aria-live="polite"
                  >
                    {formatMoney(liveLot.current_bid ?? liveLot.base_price, cur)}
                  </p>
                  <div className="mt-3 flex sm:justify-end">
                    {leader ? (
                      <span
                        className={cn(
                          "inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ring-1",
                          iLead ? "bg-brand-500/20 text-brand-200 ring-brand-400/40" : "bg-white/10 text-white ring-white/20",
                        )}
                      >
                        <span className="size-2.5 shrink-0 rounded-full ring-2 ring-white/30" style={{ background: leader.primary_color || "#16a34a" }} aria-hidden />
                        <span className="truncate">{iLead ? "You lead" : `${leader.name} leads`}</span>
                      </span>
                    ) : (
                      <span className="text-sm text-slate-400">No bids yet</span>
                    )}
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-white/10 text-center sm:grid-cols-6">
                <Mini label="Matches" value={stats?.matches ?? 0} />
                <Mini label="Runs" value={stats?.runs ?? 0} />
                <Mini label="HS" value={highestScore(stats?.highest_score, stats?.highest_score_not_out)} />
                <Mini label="SR" value={fmtNum(stats?.strike_rate, 1)} />
                <Mini label="Wkts" value={stats?.wickets ?? 0} />
                <Mini label="Econ" value={fmtNum(stats?.economy)} />
              </dl>

              {plan && (
                <div className="rounded-xl border border-gold-400/30 bg-gold-400/10 px-4 py-3 text-sm">
                  <p className="flex flex-wrap items-center gap-x-2 font-semibold text-gold-100">
                    <ClipboardList className="size-4 text-gold-300" aria-hidden />
                    Your plan: {plan.max_bid ? `max ${formatMoney(plan.max_bid, cur)}` : "no max bid set"} · priority{" "}
                    {plan.priority === 1 ? "high" : plan.priority === 2 ? "medium" : "low"}
                  </p>
                  {plan.note && <p className="mt-1 whitespace-pre-line text-slate-200">{plan.note}</p>}
                  {plan.max_bid !== null && nextBid > plan.max_bid && (
                    <p className="mt-1.5 flex items-center gap-1.5 font-semibold text-amber-300">
                      <AlertTriangle className="size-4" aria-hidden /> Next bid is above your planned maximum.
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2 text-sm">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Next valid bid</p>
                    <p className="font-display text-2xl font-bold tabular-nums">{formatMoney(nextBid, cur)}</p>
                  </div>
                  {me && (
                    <div className="text-right">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Your max allowed bid</p>
                      <p className="font-display text-2xl font-bold tabular-nums">{formatMoney(me.maxBid, cur)}</p>
                    </div>
                  )}
                </div>
                {me && (
                  <div>
                    <div
                      className="h-2 overflow-hidden rounded-full bg-white/10"
                      role="meter"
                      aria-label="Next bid as a share of your maximum allowed bid"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={meterPct}
                    >
                      <div
                        className={cn("h-full rounded-full transition-[width] duration-300", overMax ? "bg-red-500" : meterPct > 80 ? "bg-gold-400" : "bg-brand-500")}
                        style={{ width: `${meterPct}%` }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Keeps enough purse to complete your minimum squad of {tournament.min_squad_size}.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {quick.map((amt, i) => (
                    <Button
                      key={amt}
                      type="button"
                      size="lg"
                      variant={i === 0 ? "gold" : "outline"}
                      className={cn("h-14 font-display text-lg tabular-nums", i !== 0 && darkOutline)}
                      disabled={Boolean(blockReason) || pending || (me ? amt > me.maxBid : true)}
                      onClick={() => bid(amt)}
                    >
                      {formatMoney(amt, cur)}
                    </Button>
                  ))}
                </div>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const n = Number(custom);
                    if (!Number.isInteger(n) || n < nextBid) {
                      setMessage({ ok: false, text: `Enter a whole amount of at least ${formatMoney(nextBid, cur)}.` });
                      return;
                    }
                    bid(n);
                  }}
                >
                  <Input
                    type="number"
                    min={nextBid}
                    step={increment || 1}
                    value={custom}
                    onChange={(e) => setCustom(e.target.value)}
                    placeholder={`Custom amount (≥ ${nextBid})`}
                    disabled={Boolean(blockReason) || pending}
                    aria-label="Custom bid amount"
                    className="h-12 border-white/20 bg-white/5 text-white placeholder:text-slate-400 hover:border-white/40 focus:border-brand-400 focus:ring-brand-400/25 disabled:bg-white/[0.03] disabled:text-slate-500"
                  />
                  <Button type="submit" variant="light" size="lg" disabled={Boolean(blockReason) || pending || custom === ""} className="min-w-24">
                    {pending ? <Spinner /> : (
                      <>
                        <Gavel aria-hidden /> Bid
                      </>
                    )}
                  </Button>
                </form>
                {blockReason && (
                  <p className="flex items-start gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm text-slate-200 ring-1 ring-inset ring-white/10">
                    {iLead ? <Crown className="mt-0.5 size-4 shrink-0 text-gold-300" aria-hidden /> : <Lock className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />}
                    {blockReason}
                  </p>
                )}
                {message && (
                  <p role="status" className={cn("flex items-center gap-1.5 text-sm font-medium", message.ok ? "text-emerald-300" : "text-red-300")}>
                    {message.ok ? <CheckCircle2 className="size-4" aria-hidden /> : <XCircle className="size-4" aria-hidden />}
                    {message.text}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* ------------------------------------------------ bid ticker */}
        <Card className="flex flex-col">
          <CardHeader title="Bid history" description={liveLot?.player ? liveLot.player.full_name : "Waiting for the next lot"} icon={<History />} />
          <ol className="max-h-[32rem] flex-1 divide-y divide-slate-100 overflow-y-auto" aria-live="polite">
            {bids.length === 0 && <li className="px-5 py-10 text-center text-sm text-slate-500">No bids on this lot yet.</li>}
            {bids.map((b, i) => {
              const t = teamById.get(b.team_id);
              return (
                <li
                  key={b.id}
                  className={cn("flex items-center justify-between gap-3 px-5 py-2.5 text-sm", i === 0 ? "animate-fade-up bg-gold-50" : "")}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: t?.primary_color || "#16a34a" }} aria-hidden />
                    <span className={cn("truncate", b.team_id === myTeamId ? "font-semibold text-brand-800" : "text-slate-700")}>
                      {t?.name ?? "Team"}
                      {b.team_id === myTeamId && " (you)"}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={cn("block font-display text-base font-bold tabular-nums", i === 0 ? "text-slate-900" : "text-slate-600")}>
                      {formatMoney(b.amount, cur)}
                    </span>
                    <span className="text-[11px] text-slate-400">{timeAgo(b.created_at)}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
      </div>

      {/* ------------------------------------------------ purses */}
      <Card>
        <CardHeader title="Team purses" description={`Squad size ${tournament.min_squad_size}–${tournament.max_squad_size} · sorted by purse remaining`} icon={<Wallet />} />
        <ul className="divide-y divide-slate-100">
          {purseSorted.map((p, idx) => {
            const pct = p.team.budget > 0 ? Math.max(0, Math.min(100, Math.round((p.remaining / p.team.budget) * 100))) : 0;
            const mine = p.team.id === myTeamId;
            return (
              <li key={p.team.id} className={cn("grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3 sm:grid-cols-[auto_1fr_auto_auto_auto]", mine && "bg-brand-50/60")}>
                <span className="w-5 text-center font-display text-lg font-bold text-slate-400 tabular-nums">{idx + 1}</span>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 truncate text-sm font-semibold text-slate-900">
                    <span className="size-3 shrink-0 rounded-full ring-2 ring-white" style={{ background: p.team.primary_color || "#16a34a" }} aria-hidden />
                    <span className="truncate">{p.team.name}</span>
                    {mine && <Badge tone="brand">You</Badge>}
                  </p>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: p.team.primary_color || "#16a34a" }} />
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-display text-lg font-bold leading-6 tabular-nums text-slate-900">{formatMoney(p.remaining, cur)}</p>
                  <p className="text-[11px] text-slate-500">left · max bid {formatMoney(p.maxBid, cur)}</p>
                </div>
                <div className="hidden text-right text-sm sm:block">
                  <p className="font-semibold tabular-nums text-slate-700">
                    {p.count}/{tournament.max_squad_size}
                  </p>
                  <p className="text-[11px] text-slate-500">squad</p>
                </div>
                <div className="hidden text-right text-sm sm:block">
                  <p className="font-semibold tabular-nums text-slate-700">{formatMoney(p.spent, cur)}</p>
                  <p className="text-[11px] text-slate-500">spent</p>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Card>
          <CardHeader title="Coming up" icon={<ListOrdered />} />
          <ul className="divide-y divide-slate-100">
            {upcoming.length === 0 && <li className="px-5 py-6 text-sm text-slate-500">No queued players.</li>}
            {upcoming.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="w-8 shrink-0 font-mono text-xs text-slate-400">#{l.lot_order}</span>
                  <span className="truncate font-medium text-slate-800">{l.player?.full_name}</span>
                  {shortlist[l.player_id] && (
                    <Star className="size-4 shrink-0 fill-gold-400 text-gold-500" aria-label="On your shortlist" />
                  )}
                </span>
                <span className="shrink-0 text-xs text-slate-500">
                  {l.player && PLAYING_ROLES[l.player.playing_role]} · <span className="tabular-nums">{formatMoney(l.base_price, cur)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Recent results" icon={<Gavel />} />
          <ul className="divide-y divide-slate-100">
            {recent.length === 0 && <li className="px-5 py-6 text-sm text-slate-500">No players sold yet.</li>}
            {recent.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="truncate font-medium text-slate-800">{l.player?.full_name}</span>
                <span className="flex shrink-0 items-center gap-2 text-xs">
                  {l.status === "sold" ? (
                    <>
                      <span className={cn("truncate", l.sold_to_team_id === myTeamId ? "font-semibold text-brand-800" : "text-slate-600")}>
                        {teamById.get(l.sold_to_team_id ?? "")?.name}
                      </span>
                      <Badge tone="gold" className="tabular-nums">
                        {formatMoney(l.sold_price, cur)}
                      </Badge>
                    </>
                  ) : (
                    <StatusBadge status="unsold" />
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-ink-900/80 px-2 py-2.5">
      <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</dt>
      <dd className="font-display text-xl font-bold leading-6 tabular-nums text-white">{value}</dd>
    </div>
  );
}
