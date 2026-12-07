import Link from "next/link";
import type { CareerStats, Player } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, fmtNum } from "@/lib/format";
import { Avatar } from "@/components/ui/misc";
import { RoleBadge, VerifiedBadge } from "./role-badge";

export function PlayerCard({
  player,
  stats,
  href,
  footer,
  teamName,
}: {
  player: Pick<Player, "id" | "player_code" | "full_name" | "photo_url" | "city" | "playing_role" | "batting_style" | "bowling_style" | "is_verified">;
  stats?: CareerStats | null;
  href?: string;
  footer?: React.ReactNode;
  teamName?: string | null;
}) {
  const body = (
    <>
      <div className="flex items-start gap-3">
        <Avatar src={player.photo_url} name={player.full_name} size={52} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[15px] font-semibold text-slate-900 group-hover:text-brand-800">{player.full_name}</h3>
          </div>
          <p className="font-mono text-[11px] tracking-wide text-slate-500">{player.player_code}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <RoleBadge role={player.playing_role} />
            <VerifiedBadge verified={player.is_verified} />
          </div>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-600">
        {BATTING_STYLES[player.batting_style]}
        {player.bowling_style !== "none" && ` · ${BOWLING_STYLES[player.bowling_style]}`}
        {player.city && ` · ${player.city}`}
      </p>
      {teamName && <p className="mt-1 text-xs font-medium text-brand-700">Current team: {teamName}</p>}
      <dl className="mt-3 grid grid-cols-4 divide-x divide-slate-200/70 rounded-xl bg-slate-50 py-2 text-center ring-1 ring-inset ring-slate-100">
        <Stat label="M" value={stats?.matches ?? 0} />
        <Stat label="Runs" value={stats?.runs ?? 0} />
        <Stat label="SR" value={fmtNum(stats?.strike_rate, 1)} />
        <Stat label="Wkts" value={stats?.wickets ?? 0} />
      </dl>
    </>
  );
  return (
    <div className="group flex flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card transition-[box-shadow,border-color] duration-200 hover:border-brand-300 hover:shadow-raised">
      {href ? (
        <Link href={href} className="block flex-1">
          {body}
        </Link>
      ) : (
        <div className="flex-1">{body}</div>
      )}
      {footer && <div className="mt-3 border-t border-slate-100 pt-3">{footer}</div>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
      <dd className="font-display text-lg font-bold leading-6 tabular-nums text-slate-900">{value}</dd>
    </div>
  );
}
