import Link from "next/link";
import type { Metadata } from "next";
import { z } from "zod";
import { requireTeamMember } from "@/lib/auth";
import { loadAuctionHistory, loadPool, loadShortlist } from "@/lib/team/data";
import { fetchCareerStatsMap, fetchTournamentStatsMap } from "@/lib/queries";
import { playerRating } from "@/lib/team/squad-analysis";
import type { Player } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, bestBowling, fmtNum, formatMoney, highestScore } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, Avatar, EmptyState } from "@/components/ui/misc";
import { Button, LinkButton } from "@/components/ui/button";
import { RoleBadge, VerifiedBadge } from "@/components/player/role-badge";
import { ArrowLeftRight, Columns3, Crown, Scale } from "lucide-react";

export const metadata: Metadata = { title: "Compare players" };

type Better = "high" | "low" | null;
type Row = { label: string; values: (number | null)[]; display: string[]; better: Better };

export default async function ComparePage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ ids?: string | string[] }>;
}) {
  const { teamId } = await params;
  const sp = await searchParams;
  const { supabase, team, tournament } = await requireTeamMember(teamId);
  const raw = (Array.isArray(sp.ids) ? sp.ids : sp.ids ? sp.ids.split(",") : []).filter((id) => z.string().uuid().safeParse(id).success);
  const ids = Array.from(new Set(raw)).slice(0, 4);
  const truncated = new Set(raw).size > 4;
  const shortlist = await loadShortlist(supabase, team.id);

  if (ids.length < 2) {
    return (
      <Card>
        <CardHeader title="Compare players" description="Choose 2–4 shortlisted players to compare side by side." icon={<Scale />} />
        <CardBody>
          {shortlist.length < 2 ? (
            <EmptyState
              title="Shortlist at least two players first"
              action={<LinkButton href={`/teams/${team.id}/planner`}>Browse player pool</LinkButton>}
              icon={<Scale />}
            />
          ) : (
            <form method="get" className="space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {shortlist.map((s) => (
                  <label
                    key={s.id}
                    className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 transition-colors hover:border-brand-300 hover:bg-brand-50/40 has-[:checked]:border-brand-400 has-[:checked]:bg-brand-50"
                  >
                    <input type="checkbox" name="ids" value={s.player_id} defaultChecked={ids.includes(s.player_id)} className="size-[18px] accent-brand-700" />
                    <Avatar src={s.player.photo_url} name={s.player.full_name} size={36} />
                    <span className="text-sm font-semibold text-slate-900">{s.player.full_name}</span>
                  </label>
                ))}
              </div>
              <Button type="submit">
                <Columns3 aria-hidden /> Compare
              </Button>
            </form>
          )}
        </CardBody>
      </Card>
    );
  }

  const [{ data: playersData }, career, tourn, history, pool, { data: achData }, { data: vidData }] = await Promise.all([
    supabase.from("players").select("*").in("id", ids),
    fetchCareerStatsMap(supabase, ids),
    fetchTournamentStatsMap(supabase, tournament.id, ids),
    loadAuctionHistory(supabase, ids),
    loadPool(supabase, tournament),
    supabase.from("player_achievements").select("player_id").in("player_id", ids),
    supabase.from("player_videos").select("player_id").in("player_id", ids).eq("status", "approved"),
  ]);
  const byId = new Map(((playersData as Player[]) ?? []).map((p) => [p.id, p]));
  const players = ids.map((id) => byId.get(id)).filter((p): p is Player => Boolean(p));
  const count = (rows: { player_id: string }[] | null, id: string) => (rows ?? []).filter((r) => r.player_id === id).length;
  const poolMap = new Map(pool.map((p) => [p.id, p]));
  const noteMap = new Map(shortlist.map((s) => [s.player_id, s]));

  const metric = (label: string, get: (id: string) => number | null, fmt: (v: number | null, id: string) => string, better: Better): Row => {
    const values = players.map((p) => get(p.id));
    return { label, values, display: players.map((p, i) => fmt(values[i]!, p.id)), better };
  };
  const plain = (v: number | null) => (v === null ? "—" : String(v));

  const sections: { title: string; rows: Row[] }[] = [
    {
      title: "Career (verified)",
      rows: [
        metric("Rating", (id) => playerRating(career.get(id), byId.get(id)!.playing_role), (v) => (v === null ? "—" : v.toFixed(0)), "high"),
        metric("Matches", (id) => career.get(id)?.matches ?? 0, plain, "high"),
        metric("Runs", (id) => career.get(id)?.runs ?? 0, plain, "high"),
        metric("Batting average", (id) => career.get(id)?.batting_average ?? null, (v) => fmtNum(v), "high"),
        metric("Strike rate", (id) => career.get(id)?.strike_rate ?? null, (v) => fmtNum(v), "high"),
        metric("Highest score", (id) => career.get(id)?.highest_score ?? null, (_, id) => highestScore(career.get(id)?.highest_score, career.get(id)?.highest_score_not_out), "high"),
        metric("50s / 100s", (id) => (career.get(id)?.fifties ?? 0) + (career.get(id)?.hundreds ?? 0) * 2, (_, id) => `${career.get(id)?.fifties ?? 0} / ${career.get(id)?.hundreds ?? 0}`, "high"),
        metric("Wickets", (id) => career.get(id)?.wickets ?? 0, plain, "high"),
        metric("Economy", (id) => career.get(id)?.economy ?? null, (v) => fmtNum(v), "low"),
        metric("Best bowling", (id) => career.get(id)?.best_bowling_wickets ?? null, (_, id) => bestBowling(career.get(id)?.best_bowling_wickets, career.get(id)?.best_bowling_runs), "high"),
        metric("Catches", (id) => career.get(id)?.catches ?? 0, plain, "high"),
        metric("Player of the Match", (id) => career.get(id)?.player_of_match_awards ?? 0, plain, "high"),
      ],
    },
    {
      title: `This tournament — ${tournament.name}`,
      rows: [
        metric("Matches", (id) => tourn.get(id)?.matches ?? 0, plain, "high"),
        metric("Runs", (id) => tourn.get(id)?.runs ?? 0, plain, "high"),
        metric("Strike rate", (id) => tourn.get(id)?.strike_rate ?? null, (v) => fmtNum(v), "high"),
        metric("Wickets", (id) => tourn.get(id)?.wickets ?? 0, plain, "high"),
        metric("Economy", (id) => tourn.get(id)?.economy ?? null, (v) => fmtNum(v), "low"),
      ],
    },
    {
      title: "Auction & profile",
      rows: [
        metric("Base price here", (id) => poolMap.get(id)?.base_price ?? null, (v) => (v === null ? "Not available" : formatMoney(v, tournament.currency)), "low"),
        metric("Times sold", (id) => history.filter((h) => h.player_id === id && h.status === "sold").length, plain, null),
        metric("Highest auction price", (id) => {
          const prices = history.filter((h) => h.player_id === id && h.sold_price !== null).map((h) => h.sold_price!);
          return prices.length ? Math.max(...prices) : null;
        }, (v) => (v === null ? "—" : formatMoney(v)), null),
        metric("Times unsold", (id) => history.filter((h) => h.player_id === id && h.status === "unsold").length, plain, null),
        metric("Achievements", (id) => count(achData as { player_id: string }[] | null, id), plain, "high"),
        metric("Highlight videos", (id) => count(vidData as { player_id: string }[] | null, id), plain, null),
      ],
    },
  ];

  const bestIndex = (row: Row) => {
    if (!row.better) return -1;
    const vals = row.values.map((v, i) => ({ v, i })).filter((x) => x.v !== null && x.v !== 0) as { v: number; i: number }[];
    if (vals.length < 2) return -1;
    const best = row.better === "high" ? Math.max(...vals.map((x) => x.v)) : Math.min(...vals.map((x) => x.v));
    const winners = vals.filter((x) => x.v === best);
    return winners.length === 1 ? winners[0]!.i : -1;
  };

  return (
    <div className="space-y-4">
      {truncated && <Alert tone="warning">Only the first 4 selected players are compared.</Alert>}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="sticky left-0 z-10 w-44 bg-white px-4 py-4" />
              {players.map((p) => (
                <th key={p.id} className="px-4 py-4 text-left align-top font-normal">
                  <Link href={`/teams/${team.id}/players/${p.id}`} className="group flex items-center gap-3">
                    <Avatar src={p.photo_url} name={p.full_name} size={48} />
                    <span className="font-display text-lg font-bold leading-tight tracking-tight text-slate-900 group-hover:text-brand-800">{p.full_name}</span>
                  </Link>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <RoleBadge role={p.playing_role} />
                    <VerifiedBadge verified={p.is_verified} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {BATTING_STYLES[p.batting_style]}
                    {p.bowling_style !== "none" && ` · ${BOWLING_STYLES[p.bowling_style]}`}
                  </p>
                </th>
              ))}
            </tr>
          </thead>
          {sections.map((sec) => (
            <tbody key={sec.title} className="divide-y divide-slate-100">
              <tr className="bg-slate-50">
                <th colSpan={players.length + 1} className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  {sec.title}
                </th>
              </tr>
              {sec.rows.map((row) => {
                const best = bestIndex(row);
                return (
                  <tr key={row.label} className="transition-colors hover:bg-slate-50/60">
                    <th className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-medium text-slate-600">{row.label}</th>
                    {row.display.map((d, i) => (
                      <td key={i} className="px-4 py-2.5 tabular-nums text-slate-800">
                        {i === best ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 font-semibold text-brand-800 ring-1 ring-inset ring-brand-200">
                            <Crown className="size-3.5 text-gold-500" aria-hidden />
                            {d}
                            <span className="sr-only">(best)</span>
                          </span>
                        ) : (
                          d
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          ))}
          <tbody>
            <tr className="bg-slate-50">
              <th colSpan={players.length + 1} className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Your private notes
              </th>
            </tr>
            <tr>
              <th className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-medium text-slate-600">Notes / max bid</th>
              {players.map((p) => {
                const s = noteMap.get(p.id);
                return (
                  <td key={p.id} className="whitespace-pre-line px-4 py-2 align-top text-xs text-slate-700">
                    {s?.note || <span className="text-slate-400">No notes</span>}
                    {s?.max_bid ? <div className="mt-1.5 font-semibold text-slate-900">Max bid: {formatMoney(s.max_bid, tournament.currency)}</div> : null}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          <Crown className="size-3.5 text-gold-500" aria-hidden /> marks the best value in each row
        </p>
        <LinkButton href={`/teams/${team.id}/compare`} variant="outline" size="sm">
          <ArrowLeftRight aria-hidden /> Choose different players
        </LinkButton>
      </div>
    </div>
  );
}
