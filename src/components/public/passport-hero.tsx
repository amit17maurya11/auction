import Link from "next/link";
import { BadgeCheck, MapPin, Shield } from "lucide-react";
import type { Player } from "@/lib/types";
import type { CurrentTeam } from "@/lib/queries";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES, formatDate } from "@/lib/format";
import { Avatar } from "@/components/ui/misc";

/** Premium "ID card" header for the public Player Passport. */
export function PassportHero({
  player,
  currentTeam,
  qrSvg,
  actions,
}: {
  player: Player;
  currentTeam?: CurrentTeam | null;
  qrSvg?: string;
  actions?: React.ReactNode;
}) {
  return (
    <section className="surface-stadium pitch-stripes relative overflow-hidden rounded-3xl text-white shadow-raised ring-1 ring-white/10" aria-label="Player passport">
      <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full border-[28px] border-white/[0.04]" aria-hidden />
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3 sm:px-8">
        <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-300">
          <Shield className="size-4" aria-hidden /> Cricket Player Passport
        </span>
        <span className="font-mono text-xs tracking-wider text-white/70">{player.player_code}</span>
      </div>
      <div className="relative grid gap-6 p-5 sm:p-8 md:grid-cols-[auto_1fr_auto] md:items-center">
        <div className="mx-auto md:mx-0">
          <div className="rounded-full bg-gradient-to-br from-brand-400 to-gold-400 p-[3px] shadow-glow">
            <Avatar src={player.photo_url} name={player.full_name} size={128} className="ring-4 ring-ink-950" />
          </div>
        </div>
        <div className="min-w-0 text-center md:text-left">
          <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-white ring-1 ring-inset ring-white/15">
              {PLAYING_ROLES[player.playing_role]}
            </span>
            {player.is_verified ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-500/20 px-3 py-1 text-xs font-semibold text-brand-200 ring-1 ring-inset ring-brand-400/40">
                <BadgeCheck className="size-3.5" aria-hidden /> Verified identity
              </span>
            ) : (
              <span className="rounded-full bg-white/5 px-3 py-1 text-xs text-white/70 ring-1 ring-inset ring-white/10">Not yet verified</span>
            )}
            {!player.is_public && <span className="rounded-full bg-gold-400/15 px-3 py-1 text-xs text-gold-300 ring-1 ring-inset ring-gold-400/30">Hidden from public</span>}
          </div>
          <h1 className="mt-3 font-display text-4xl font-bold uppercase leading-none tracking-tight sm:text-5xl">{player.full_name}</h1>
          <p className="mt-2 font-mono text-sm text-white/60">Player ID {player.player_code}</p>
          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 text-left sm:grid-cols-4">
            <Info label="Batting" value={BATTING_STYLES[player.batting_style]} />
            <Info label="Bowling" value={BOWLING_STYLES[player.bowling_style]} />
            <Info
              label="Home"
              value={
                player.city ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5 text-white/50" aria-hidden />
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
                  <Link href={`/tournaments/${currentTeam.tournament.slug}/teams/${currentTeam.team.slug}`} className="font-semibold text-brand-300 underline-offset-4 hover:underline">
                    {currentTeam.team.name}
                  </Link>
                ) : (
                  "Free agent"
                )
              }
            />
          </dl>
          {player.is_verified && player.verified_at && <p className="mt-4 text-xs text-white/50">Identity verified on {formatDate(player.verified_at)}</p>}
          {actions && <div className="mt-5 flex flex-wrap justify-center gap-2 md:justify-start">{actions}</div>}
        </div>
        {qrSvg && (
          <div className="mx-auto hidden w-36 shrink-0 rounded-2xl bg-white p-2.5 shadow-lg md:block">
            <div className="[&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <p className="mt-1 text-center text-[10px] font-medium uppercase tracking-wider text-slate-500">Scan to verify</p>
          </div>
        )}
      </div>
    </section>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/50">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-medium text-white">{value}</dd>
    </div>
  );
}
