import Link from "next/link";
import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { getAuction, getTeamPurses, getTournamentBySlug, getTournamentTeams } from "@/lib/admin/data";
import type { Bid } from "@/lib/types";
import { AUCTION_STATUS, formatDateTime, formatMoney, LOT_STATUS } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { RealtimeRefresh } from "@/components/tournament/realtime-refresh";
import { LiveLotPanel, type LotWithPlayer } from "@/components/tournament/live-lot";
import { CalendarClock, Gavel, Hourglass, Wallet } from "lucide-react";
import { StatCard } from "@/components/ui/misc";
import { cn } from "@/components/ui/cn";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const t = await getTournamentBySlug((await params).slug);
  return { title: `Auction · ${t.name}`, description: `Live auction board and results for ${t.name}.` };
}

const PLAYER_COLS = "players(id, full_name, player_code, photo_url, playing_role, batting_style, bowling_style, city, is_verified)";

export default async function AuctionBoard({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ view?: string }> }) {
  const { slug } = await params;
  const { view = "results" } = await searchParams;
  const t = await getTournamentBySlug(slug);
  const { supabase, user } = await getSession();
  const [auction, teams, purses] = await Promise.all([getAuction(t.id), getTournamentTeams(t.id), getTeamPurses(t.id)]);
  const teamMap = new Map(teams.map((tm) => [tm.id, tm]));

  if (!auction) {
    return <EmptyState title="Auction not scheduled" description="The organisers have not scheduled the auction yet." icon={<Gavel />} />;
  }

  const { data: lotsData } = await supabase
    .from("auction_lots")
    .select(`*, ${PLAYER_COLS}`)
    .eq("auction_id", auction.id)
    .order("lot_order");
  const lots = (lotsData as unknown as LotWithPlayer[]) ?? [];
  const live = lots.find((l) => l.status === "live") ?? null;
  const { data: bidsData } = live
    ? await supabase.from("bids").select("*").eq("lot_id", live.id).order("amount", { ascending: false }).limit(20)
    : { data: [] };
  const bids = (bidsData as Bid[]) ?? [];

  let myTeamId: string | null = null;
  if (user && teams.length) {
    const { data: mem } = await supabase
      .from("team_members")
      .select("team_id")
      .eq("user_id", user.id)
      .in("team_id", teams.map((tm) => tm.id))
      .limit(1);
    myTeamId = (mem as { team_id: string }[] | null)?.[0]?.team_id ?? null;
  }

  const sold = lots.filter((l) => l.status === "sold").sort((a, b) => (b.closed_at ?? "").localeCompare(a.closed_at ?? ""));
  const unsold = lots.filter((l) => l.status === "unsold");
  const queued = lots.filter((l) => l.status === "queued");
  const totalSpent = sold.reduce((s, l) => s + Number(l.sold_price ?? 0), 0);
  const shown = view === "queue" ? queued : view === "unsold" ? unsold : sold;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={auction.status} label={AUCTION_STATUS[auction.status]} />
          {auction.status === "scheduled" && (
            <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
              <CalendarClock className="size-4 text-slate-400" aria-hidden />
              {auction.scheduled_at ? `Starts ${formatDateTime(auction.scheduled_at)}` : "Date TBA"}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <RealtimeRefresh
            channel={`auction-board-${t.id}`}
            subscriptions={[
              { table: "auctions", filter: `tournament_id=eq.${t.id}` },
              { table: "auction_lots", filter: `tournament_id=eq.${t.id}` },
              { table: "bids", filter: `tournament_id=eq.${t.id}` },
            ]}
          />
          {myTeamId && auction.status !== "completed" && (
            <Link href={`/teams/${myTeamId}/auction`} className={buttonClass("primary", "sm")}>
              Enter bidding room
            </Link>
          )}
        </div>
      </div>

      {auction.status !== "scheduled" && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Sold" value={sold.length} icon={<Gavel />} />
          <StatCard label="Unsold" value={unsold.length} />
          <StatCard label="Still to go" value={queued.length} icon={<Hourglass />} />
          <StatCard label="Total spent" value={formatMoney(totalSpent, t.currency)} icon={<Wallet />} />
        </div>
      )}

      {live ? (
        <LiveLotPanel lot={live} bids={bids} teams={teamMap} currency={t.currency} increment={auction.bid_increment} />
      ) : (
        auction.status === "live" && (
          <div className="surface-stadium flex flex-col items-center justify-center gap-3 rounded-3xl px-6 py-12 text-center text-white">
            <span className="relative flex size-3" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex size-3 rounded-full bg-red-500" />
            </span>
            <p className="font-display text-3xl font-bold uppercase tracking-tight">Auction is live</p>
            <p className="text-sm text-slate-300">The auctioneer is preparing the next player…</p>
          </div>
        )
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Players"
            icon={<Gavel />}
            action={
              <div className="inline-flex rounded-lg bg-slate-100 p-1 text-sm" role="tablist" aria-label="Filter players">
                {(
                  [
                    ["results", `Sold (${sold.length})`],
                    ["unsold", `Unsold (${unsold.length})`],
                    ["queue", `Upcoming (${queued.length})`],
                  ] as const
                ).map(([v, label]) => (
                  <Link
                    key={v}
                    href={`?view=${v}`}
                    scroll={false}
                    role="tab"
                    aria-selected={view === v}
                    className={cn(
                      "inline-flex h-8 items-center rounded-md px-3 font-medium transition-colors",
                      view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    {label}
                  </Link>
                ))}
              </div>
            }
          />
          {shown.length === 0 ? (
            <CardBody className="py-10 text-center text-sm text-slate-500">Nothing here yet.</CardBody>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">Player</th>
                    <th className="px-4 py-2.5">Base</th>
                    <th className="px-4 py-2.5">{view === "results" ? "Sold to" : "Status"}</th>
                    <th className="px-4 py-2.5 text-right">{view === "results" ? "Price" : ""}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((l) => (
                    <tr key={l.id} className="transition-colors hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-display text-base font-bold text-slate-400">{l.lot_order}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/players/${l.players.player_code}`} className="font-medium text-slate-900 hover:underline">
                          {l.players.full_name}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-slate-600">{formatMoney(l.base_price, t.currency)}</td>
                      <td className="px-4 py-2.5">
                        {view === "results" ? teamMap.get(l.sold_to_team_id ?? "")?.name ?? "—" : <StatusBadge status={l.status} label={LOT_STATUS[l.status]} />}
                      </td>
                      <td className="px-4 py-2.5 text-right font-display text-lg font-bold tabular-nums text-slate-900">{view === "results" ? formatMoney(l.sold_price, t.currency) : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Team purses" icon={<Wallet />} />
          <ul className="divide-y divide-slate-100">
            {teams.map((tm) => {
              const p = purses.get(tm.id) ?? { spent: 0, count: 0 };
              const pct = Math.min(100, Math.round((p.spent / tm.budget) * 100));
              return (
                <li key={tm.id} className="px-5 py-3.5 sm:px-6">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <Link href={`/tournaments/${t.slug}/teams/${tm.slug}`} className="inline-flex min-w-0 items-center gap-2 font-medium text-slate-900 hover:underline">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: tm.primary_color || "#15803d" }} aria-hidden />
                      <span className="truncate">{tm.name}</span>
                    </Link>
                    <span className="font-display text-lg font-bold tabular-nums text-slate-900">{formatMoney(tm.budget - p.spent, t.currency)}</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: tm.primary_color || "#059669" }} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {p.count}/{t.max_squad_size} players · {pct}% spent
                  </p>
                </li>
              );
            })}
            {teams.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">No teams yet.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
