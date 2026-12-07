import Link from "next/link";
import { CalendarClock, MapPin, Star, Trophy } from "lucide-react";
import type { Match, Team } from "@/lib/types";
import { formatDateTime, MATCH_STATUS } from "@/lib/format";
import { StatusBadge } from "@/components/ui/badge";
import { cn } from "@/components/ui/cn";
import { TeamLogo } from "./team-logo";

/** Scoreboard-style fixture / result card. */
export function MatchCard({
  match,
  teams,
  slug,
  potm,
  adminHref,
}: {
  match: Match;
  teams: Map<string, Team>;
  slug: string;
  potm?: { full_name: string; player_code: string } | null;
  adminHref?: string;
}) {
  const a = teams.get(match.team_a_id);
  const b = teams.get(match.team_b_id);
  const live = match.status === "live";
  const decided = Boolean(match.winner_team_id);
  const row = (team: Team | undefined, score: string | null, isWinner: boolean) => (
    <div className={cn("flex items-center gap-3", decided && !isWinner && "opacity-70")}>
      {team ? (
        <TeamLogo name={team.short_name || team.name} color={team.primary_color} logo={team.logo_url} size={36} />
      ) : (
        <span className="size-9 shrink-0 rounded-xl bg-slate-100" aria-hidden />
      )}
      {team ? (
        <Link href={`/tournaments/${slug}/teams/${team.slug}`} className={cn("flex-1 truncate hover:underline", isWinner ? "font-semibold text-slate-900" : "font-medium text-slate-800")}>
          {team.name}
        </Link>
      ) : (
        <span className="flex-1 text-slate-400">TBA</span>
      )}
      {isWinner && <Trophy className="size-4 shrink-0 text-gold-500" aria-label="Winner" />}
      <span className={cn("min-w-16 text-right font-display text-2xl leading-none tabular-nums", isWinner ? "font-bold text-slate-900" : "font-semibold text-slate-600", !score && "text-slate-300")}>
        {score || "—"}
      </span>
    </div>
  );
  return (
    <article
      className={cn(
        "overflow-hidden rounded-2xl border bg-white shadow-card transition-shadow hover:shadow-raised",
        live ? "border-red-300 ring-1 ring-red-200" : "border-slate-200/80",
      )}
    >
      <header className={cn("flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs", live ? "bg-red-50 text-red-800" : "bg-slate-50 text-slate-500")}>
        <span className="font-semibold uppercase tracking-wider">
          {match.match_no ? `Match ${match.match_no} · ` : ""}
          {match.stage}
        </span>
        <StatusBadge status={match.status} label={MATCH_STATUS[match.status]} />
      </header>
      <div className="space-y-3 p-4">
        {row(a, match.team_a_score, match.winner_team_id === match.team_a_id)}
        {row(b, match.team_b_score, match.winner_team_id === match.team_b_id)}
      </div>
      {(live && match.live_note) || match.result_text ? (
        <p className={cn("mx-4 mb-3 rounded-lg px-3 py-2 text-sm font-medium", live ? "bg-red-50 text-red-800" : "bg-brand-50 text-brand-900")}>
          {live && match.live_note ? match.live_note : match.result_text}
        </p>
      ) : null}
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <CalendarClock className="size-3.5" aria-hidden />
          {formatDateTime(match.scheduled_at)}
        </span>
        {match.venue && (
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-3.5" aria-hidden />
            {match.venue}
          </span>
        )}
        {potm && (
          <span className="inline-flex items-center gap-1.5">
            <Star className="size-3.5 fill-gold-400 text-gold-500" aria-hidden />
            POTM:{" "}
            <Link href={`/players/${potm.player_code}`} className="font-semibold text-slate-800 hover:underline">
              {potm.full_name}
            </Link>
          </span>
        )}
        {adminHref && (
          <Link href={adminHref} className="ml-auto inline-flex min-h-8 items-center font-semibold text-brand-700 hover:underline">
            Scorecard →
          </Link>
        )}
      </footer>
    </article>
  );
}
