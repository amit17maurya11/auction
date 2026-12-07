import Link from "next/link";
import type { Metadata } from "next";
import { requirePlayer } from "@/lib/auth";
import type { CareerStats, Match, PlayerMatchStat, Team, Tournament, TournamentStats } from "@/lib/types";
import { bestBowling, fmtNum, formatDate, oversFromBalls } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { BarChart3, ListOrdered, Star, Trophy } from "lucide-react";
import { EmptyState, PageHeader, Pagination, parsePage } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { CareerStatsGrid } from "@/components/player/career-stats-grid";
import { PassportNav } from "@/components/passport/passport-nav";

export const metadata: Metadata = { title: "My statistics" };

const PAGE_SIZE = 15;
type MatchLogRow = PlayerMatchStat & { match_date: string; is_player_of_match: boolean };

export default async function MyStatsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { supabase, player } = await requirePlayer();
  const page = parsePage((await searchParams).page);
  const from = (page - 1) * PAGE_SIZE;

  const [{ data: career }, { data: perTournament }, { data: log, count }] = await Promise.all([
    supabase.from("player_career_stats").select("*").eq("player_id", player.id).maybeSingle<CareerStats>(),
    supabase.from("player_tournament_stats").select("*").eq("player_id", player.id),
    supabase
      .from("verified_match_stats")
      .select("*", { count: "exact" })
      .eq("player_id", player.id)
      .order("match_date", { ascending: false })
      .range(from, from + PAGE_SIZE - 1),
  ]);
  const tStats = (perTournament as TournamentStats[] | null) ?? [];
  const rows = (log as MatchLogRow[] | null) ?? [];

  const tournamentIds = [...new Set([...tStats.map((t) => t.tournament_id), ...rows.map((r) => r.tournament_id)])];
  const matchIds = rows.map((r) => r.match_id);
  const [{ data: tournaments }, { data: matches }] = await Promise.all([
    tournamentIds.length
      ? supabase.from("tournaments").select("id, name, slug, start_date").in("id", tournamentIds)
      : Promise.resolve({ data: [] }),
    matchIds.length
      ? supabase.from("matches").select("id, team_a_id, team_b_id, stage, match_no, result_text").in("id", matchIds)
      : Promise.resolve({ data: [] }),
  ]);
  const tMap = new Map(((tournaments as Pick<Tournament, "id" | "name" | "slug" | "start_date">[]) ?? []).map((t) => [t.id, t]));
  const mList = (matches as Pick<Match, "id" | "team_a_id" | "team_b_id" | "stage" | "match_no" | "result_text">[]) ?? [];
  const mMap = new Map(mList.map((m) => [m.id, m]));
  const teamIds = [...new Set(mList.flatMap((m) => [m.team_a_id, m.team_b_id]))];
  const { data: teams } = teamIds.length
    ? await supabase.from("teams").select("id, name, short_name").in("id", teamIds)
    : { data: [] };
  const teamMap = new Map(((teams as Pick<Team, "id" | "name" | "short_name">[]) ?? []).map((t) => [t.id, t]));

  return (
    <div>
      <PageHeader
        eyebrow={player.player_code}
        title="Performance dashboard"
        description="Career statistics across every tournament. Only matches verified by tournament administrators are counted."
      />
      <PassportNav />
      <div className="space-y-6">
        <CareerStatsGrid stats={career} />

        <Card>
          <CardHeader icon={<Trophy />} title="By tournament" description="Verified numbers for each tournament you played." />
          <CardBody className="overflow-x-auto p-0">
            {tStats.length === 0 ? (
              <div className="p-5">
                <EmptyState title="No verified matches yet" description="Statistics appear here once organisers verify your match scorecards." icon={<BarChart3 />} />
              </div>
            ) : (
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Tournament</th>
                    <Th>M</Th>
                    <Th>Runs</Th>
                    <Th>HS</Th>
                    <Th>Avg</Th>
                    <Th>SR</Th>
                    <Th>Wkts</Th>
                    <Th>Econ</Th>
                    <Th>BB</Th>
                    <Th>Ct</Th>
                    <Th>PoM</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tStats.map((s) => {
                    const t = tMap.get(s.tournament_id);
                    return (
                      <tr key={s.tournament_id}>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {t ? (
                            <Link href={`/tournaments/${t.slug}`} className="hover:underline">
                              {t.name}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                        <Td>{s.matches}</Td>
                        <Td>{s.runs}</Td>
                        <Td>{s.highest_score ?? "—"}</Td>
                        <Td>{fmtNum(s.batting_average)}</Td>
                        <Td>{fmtNum(s.strike_rate)}</Td>
                        <Td>{s.wickets}</Td>
                        <Td>{fmtNum(s.economy)}</Td>
                        <Td>{bestBowling(s.best_bowling_wickets, s.best_bowling_runs)}</Td>
                        <Td>{s.catches}</Td>
                        <Td>{s.player_of_match_awards}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader icon={<ListOrdered />} title="Verified match log" description={`${count ?? 0} matches`} />
          <CardBody className="overflow-x-auto p-0">
            {rows.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">No verified matches yet.</p>
            ) : (
              <table className="w-full min-w-[760px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Match</th>
                    <Th>Batting</Th>
                    <Th>Bowling</Th>
                    <Th>Fielding</Th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => {
                    const m = mMap.get(r.match_id);
                    const opp = m ? teamMap.get(m.team_a_id === r.team_id ? m.team_b_id : m.team_a_id) : null;
                    const t = tMap.get(r.tournament_id);
                    return (
                      <tr key={r.id}>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(r.match_date)}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium">vs {opp?.name ?? "—"}</div>
                          <div className="text-xs text-slate-500">
                            {t?.name}
                            {m && ` · ${m.stage}${m.match_no ? ` #${m.match_no}` : ""}`}
                          </div>
                        </td>
                        <Td>
                          {r.batted ? (
                            <>
                              {r.runs}
                              {!r.is_out && "*"} <span className="text-slate-500">({r.balls_faced})</span>
                            </>
                          ) : (
                            <span className="text-slate-400">DNB</span>
                          )}
                        </Td>
                        <Td>
                          {r.balls_bowled > 0 ? (
                            <>
                              {r.wickets}/{r.runs_conceded} <span className="text-slate-500">({oversFromBalls(r.balls_bowled)})</span>
                            </>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </Td>
                        <Td>
                          {r.catches}c {r.stumpings > 0 && `${r.stumpings}st`} {r.run_outs > 0 && `${r.run_outs}ro`}
                        </Td>
                        <td className="px-4 py-3 text-right">{r.is_player_of_match && <Badge tone="gold"><Star aria-hidden /> PoM</Badge>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardBody>
        </Card>
        <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} basePath="/passport/stats" />
      </div>
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="px-3 py-3 text-right">{children}</th>;
}
function Td({ children }: { children: React.ReactNode }) {
  return <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-slate-700">{children}</td>;
}
