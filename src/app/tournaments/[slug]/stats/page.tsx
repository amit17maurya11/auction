import Link from "next/link";
import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { getTournamentBySlug } from "@/lib/admin/data";
import type { Player, TournamentStats } from "@/lib/types";
import { bestBowling, fmtNum, oversFromBalls } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/card";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { BarChart3, Gauge, Hand, Snowflake, Star, Swords, Target } from "lucide-react";
import { cn } from "@/components/ui/cn";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const t = await getTournamentBySlug((await params).slug);
  return { title: `Leaderboard · ${t.name}`, description: `Top batsmen, bowlers and fielders of ${t.name}.` };
}

type P = Pick<Player, "id" | "full_name" | "player_code" | "photo_url">;

export default async function StatsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTournamentBySlug(slug);
  const { supabase } = await getSession();
  const { data } = await supabase.from("player_tournament_stats").select("*").eq("tournament_id", t.id);
  const stats = (data as TournamentStats[]) ?? [];
  if (stats.length === 0) {
    return <EmptyState title="No verified statistics yet" description="Leaderboards appear once match statistics are verified by the organisers." icon={<BarChart3 />} />;
  }
  const { data: pl } = await supabase.from("players").select("id, full_name, player_code, photo_url").in("id", stats.map((s) => s.player_id));
  const players = new Map(((pl as P[]) ?? []).map((p) => [p.id, p]));

  const top = (list: TournamentStats[], n = 10) => list.slice(0, n);
  const batsmen = top([...stats].filter((s) => s.runs > 0).sort((a, b) => b.runs - a.runs || (b.strike_rate ?? 0) - (a.strike_rate ?? 0)));
  const bowlers = top([...stats].filter((s) => s.wickets > 0).sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99)));
  const fielders = top([...stats].filter((s) => s.catches + s.stumpings + s.run_outs > 0).sort((a, b) => b.catches + b.stumpings + b.run_outs - (a.catches + a.stumpings + a.run_outs)));
  const strikers = top([...stats].filter((s) => s.balls_faced >= 30).sort((a, b) => (b.strike_rate ?? 0) - (a.strike_rate ?? 0)), 5);
  const economical = top([...stats].filter((s) => s.balls_bowled >= 24).sort((a, b) => (a.economy ?? 99) - (b.economy ?? 99)), 5);
  const potm = top([...stats].filter((s) => s.player_of_match_awards > 0).sort((a, b) => b.player_of_match_awards - a.player_of_match_awards), 5);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Board
        title="Top batsmen" icon={<Swords />}
        cols={["Runs", "Inns", "Avg", "SR", "HS"]}
        rows={batsmen.map((s) => ({ s, vals: [s.runs, s.innings, fmtNum(s.batting_average), fmtNum(s.strike_rate), s.highest_score ?? "—"] }))}
        players={players}
      />
      <Board
        title="Top bowlers" icon={<Target />}
        cols={["Wkts", "Overs", "Econ", "Best"]}
        rows={bowlers.map((s) => ({ s, vals: [s.wickets, oversFromBalls(s.balls_bowled), fmtNum(s.economy), bestBowling(s.best_bowling_wickets, s.best_bowling_runs)] }))}
        players={players}
      />
      <Board
        title="Fielding" icon={<Hand />}
        cols={["Ct", "St", "RO"]}
        rows={fielders.map((s) => ({ s, vals: [s.catches, s.stumpings, s.run_outs] }))}
        players={players}
      />
      <Board title="Player of the Match awards" icon={<Star />} cols={["Awards", "Matches"]} rows={potm.map((s) => ({ s, vals: [s.player_of_match_awards, s.matches] }))} players={players} />
      <Board title="Best strike rate" note="min 30 balls" icon={<Gauge />} cols={["SR", "Runs", "Balls"]} rows={strikers.map((s) => ({ s, vals: [fmtNum(s.strike_rate), s.runs, s.balls_faced] }))} players={players} />
      <Board title="Best economy" note="min 4 overs" icon={<Snowflake />} cols={["Econ", "Wkts", "Overs"]} rows={economical.map((s) => ({ s, vals: [fmtNum(s.economy), s.wickets, oversFromBalls(s.balls_bowled)] }))} players={players} />
    </div>
  );
}

const MEDAL = ["bg-gradient-to-br from-gold-300 to-gold-500 text-ink-950", "bg-gradient-to-br from-slate-200 to-slate-400 text-slate-900", "bg-gradient-to-br from-amber-500 to-amber-700 text-white"];

function Board({
  title,
  icon,
  note,
  cols,
  rows,
  players,
}: {
  title: string;
  icon: React.ReactNode;
  note?: string;
  cols: string[];
  rows: { s: TournamentStats; vals: React.ReactNode[] }[];
  players: Map<string, P>;
}) {
  return (
    <Card>
      <CardHeader title={title} icon={icon} description={note} />
      {rows.length === 0 ? (
        <p className="px-6 py-6 text-sm text-slate-500">No qualifying players yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="w-12 px-4 py-2.5">#</th>
                <th className="px-2 py-2.5">Player</th>
                {cols.map((c) => (
                  <th key={c} className="px-3 py-2.5 text-right">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(({ s, vals }, i) => {
                const p = players.get(s.player_id);
                return (
                  <tr key={s.player_id} className={cn("transition-colors hover:bg-slate-50", i === 0 && "bg-gold-50/50")}>
                    <td className="px-4 py-2.5">
                      {i < 3 ? (
                        <span className={cn("flex size-7 items-center justify-center rounded-full font-display text-sm font-bold shadow-sm", MEDAL[i])}>{i + 1}</span>
                      ) : (
                        <span className="flex size-7 items-center justify-center font-display text-sm font-bold text-slate-400">{i + 1}</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5">
                      {p ? (
                        <Link href={`/players/${p.player_code}`} className="flex items-center gap-2.5 font-medium text-slate-900 hover:underline">
                          <Avatar src={p.photo_url} name={p.full_name} size={30} />
                          <span className="truncate">{p.full_name}</span>
                        </Link>
                      ) : (
                        "Player"
                      )}
                    </td>
                    {vals.map((v, j) => (
                      <td key={j} className={cn("px-3 py-2.5 text-right tabular-nums", j === 0 ? "font-display text-lg font-bold text-slate-900" : "text-slate-600")}>
                        {v}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
