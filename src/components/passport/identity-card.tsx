import Link from "next/link";
import { BadgeCheck, EyeOff, MapPin, Shield } from "lucide-react";
import type { Player } from "@/lib/types";
import type { CurrentTeam } from "@/lib/queries";
import { BATTING_STYLES, BOWLING_STYLES, formatDate } from "@/lib/format";
import { Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { RoleBadge } from "@/components/player/role-badge";

/** Premium "player ID card": photo, name, permanent ID, styles, city, current team. */
export function IdentityCard({ player, currentTeam, actions }: { player: Player; currentTeam?: CurrentTeam | null; actions?: React.ReactNode }) {
  return (
    <div className="surface-stadium relative overflow-hidden rounded-3xl text-white shadow-raised ring-1 ring-white/10">
      <div className="pitch-stripes absolute inset-0 opacity-60" aria-hidden />
      <div className="absolute -right-24 -top-24 size-72 rounded-full border-[28px] border-white/[0.04]" aria-hidden />
      <div className="relative">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3 sm:px-7">
          <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-300">
            <Shield className="size-3.5" aria-hidden /> Cricket Player Passport
          </span>
          <span className="rounded-md bg-white/10 px-2 py-1 font-mono text-xs tracking-wider text-white ring-1 ring-white/15">
            {player.player_code}
          </span>
        </div>
        <div className="flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:p-7">
          <div className="relative mx-auto sm:mx-0">
            <Avatar src={player.photo_url} name={player.full_name} size={120} className="ring-4 ring-white/15" />
            {player.is_verified && (
              <span className="absolute -bottom-1 -right-1 flex size-9 items-center justify-center rounded-full bg-brand-500 text-white ring-4 ring-ink-900" title="Verified">
                <BadgeCheck className="size-5" aria-hidden />
                <span className="sr-only">Verified</span>
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <h1 className="font-display text-3xl font-bold uppercase leading-none tracking-wide sm:text-4xl">{player.full_name}</h1>
            <p className="mt-2 font-mono text-sm text-slate-300">Player ID {player.player_code}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5 sm:justify-start">
              <RoleBadge role={player.playing_role} />
              {player.is_verified ? (
                <Badge tone="green">
                  <BadgeCheck aria-hidden /> Verified
                </Badge>
              ) : (
                <Badge tone="dark">Unverified</Badge>
              )}
              {!player.is_public && (
                <Badge tone="dark">
                  <EyeOff aria-hidden /> Hidden from public
                </Badge>
              )}
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-white/[0.06] p-4 text-left text-sm ring-1 ring-inset ring-white/10 sm:grid-cols-4">
              <Info label="Batting" value={BATTING_STYLES[player.batting_style]} />
              <Info label="Bowling" value={BOWLING_STYLES[player.bowling_style]} />
              <Info
                label="City"
                value={
                  player.city ? (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5 text-slate-400" aria-hidden />
                      {player.city}
                    </span>
                  ) : (
                    "—"
                  )
                }
              />
              <Info
                label="Current team"
                value={
                  currentTeam ? (
                    <Link
                      href={`/tournaments/${currentTeam.tournament.slug}/teams/${currentTeam.team.slug}`}
                      className="font-semibold text-gold-300 underline-offset-2 hover:underline"
                    >
                      {currentTeam.team.name}
                    </Link>
                  ) : (
                    "Free agent"
                  )
                }
              />
            </dl>
            {player.is_verified && player.verified_at && (
              <p className="mt-3 text-xs text-slate-400">Identity verified on {formatDate(player.verified_at)}</p>
            )}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap justify-center gap-2 sm:flex-col sm:self-start">{actions}</div>}
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</dt>
      <dd className="mt-0.5 truncate font-medium text-white">{value}</dd>
    </div>
  );
}
