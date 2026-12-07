import type { CareerStats, TournamentStats } from "@/lib/types";
import { bestBowling, fmtNum, highestScore, oversFromBalls } from "@/lib/format";
import { StatCard } from "@/components/ui/misc";
import { Activity, Crosshair, Flame, Gauge, Hand, Star, Target, TrendingUp, Trophy, Zap } from "lucide-react";

/** The ten headline numbers of the Player Performance Dashboard. */
export function CareerStatsGrid({ stats }: { stats: CareerStats | null | undefined }) {
  const s = stats;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <StatCard label="Matches" icon={<Activity />} value={s?.matches ?? 0} hint={`${s?.tournaments ?? 0} tournaments`} />
      <StatCard label="Runs" icon={<Trophy />} value={s?.runs ?? 0} hint={`${s?.innings ?? 0} inns · ${s?.fifties ?? 0}×50 · ${s?.hundreds ?? 0}×100`} />
      <StatCard label="Batting avg" icon={<TrendingUp />} value={fmtNum(s?.batting_average)} hint={`${s?.dismissals ?? 0} dismissals`} />
      <StatCard label="Strike rate" icon={<Zap />} value={fmtNum(s?.strike_rate)} hint={`${s?.fours ?? 0}×4 · ${s?.sixes ?? 0}×6`} />
      <StatCard label="Highest score" icon={<Flame />} value={highestScore(s?.highest_score, s?.highest_score_not_out)} />
      <StatCard label="Wickets" icon={<Target />} value={s?.wickets ?? 0} hint={`${oversFromBalls(s?.balls_bowled ?? 0)} overs`} />
      <StatCard label="Economy" icon={<Gauge />} value={fmtNum(s?.economy)} hint={`Avg ${fmtNum(s?.bowling_average)}`} />
      <StatCard label="Best bowling" icon={<Crosshair />} value={bestBowling(s?.best_bowling_wickets, s?.best_bowling_runs)} />
      <StatCard label="Catches" icon={<Hand />} value={s?.catches ?? 0} hint={`${s?.stumpings ?? 0} st · ${s?.run_outs ?? 0} ro`} />
      <StatCard label="Player of Match" icon={<Star />} value={s?.player_of_match_awards ?? 0} />
    </div>
  );
}

/** Compact per-tournament row values for tables. */
export function tournamentRow(s: TournamentStats) {
  return {
    matches: s.matches,
    runs: s.runs,
    avg: fmtNum(s.batting_average),
    sr: fmtNum(s.strike_rate),
    hs: s.highest_score ?? "—",
    wkts: s.wickets,
    econ: fmtNum(s.economy),
    bb: bestBowling(s.best_bowling_wickets, s.best_bowling_runs),
    ct: s.catches,
    potm: s.player_of_match_awards,
  };
}
