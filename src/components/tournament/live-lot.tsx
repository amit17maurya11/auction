import Link from "next/link";
import { History } from "lucide-react";
import type { AuctionLot, Bid, Player, Team } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, formatMoney, timeAgo } from "@/lib/format";
import { Avatar } from "@/components/ui/misc";
import { RoleBadge, VerifiedBadge } from "@/components/player/role-badge";
import { cn } from "@/components/ui/cn";

export type LotWithPlayer = AuctionLot & {
  players: Pick<Player, "id" | "full_name" | "player_code" | "photo_url" | "playing_role" | "batting_style" | "bowling_style" | "city" | "is_verified">;
};

/** The "on the block" broadcast panel shared by the public board and the admin console. */
export function LiveLotPanel({
  lot,
  bids,
  teams,
  currency,
  increment,
  children,
}: {
  lot: LotWithPlayer;
  bids: Bid[];
  teams: Map<string, Team>;
  currency: string;
  increment: number;
  children?: React.ReactNode;
}) {
  const p = lot.players;
  const leader = lot.current_team_id ? teams.get(lot.current_team_id) : null;
  const nextMin = lot.current_bid === null ? lot.base_price : lot.current_bid + increment;
  return (
    <section aria-label="Player on the block" className="overflow-hidden rounded-2xl shadow-raised ring-1 ring-ink-900/10">
      <div className="surface-stadium pitch-stripes text-white">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3 sm:px-7">
          <span className="inline-flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-white animate-pulse-ring">
              <span className="size-1.5 rounded-full bg-white" aria-hidden /> Live
            </span>
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-300">On the block · Lot #{lot.lot_order}</span>
          </span>
          <span className="hidden text-xs text-slate-400 sm:inline">
            Base price <strong className="font-semibold text-slate-200">{formatMoney(lot.base_price, currency)}</strong>
          </span>
        </div>

        <div className="grid gap-6 px-5 py-6 sm:px-7 md:grid-cols-[auto_1fr_auto] md:items-center">
          <Avatar src={p.photo_url} name={p.full_name} size={104} className="ring-4 ring-white/15" />
          <div className="min-w-0">
            <Link
              href={`/players/${p.player_code}`}
              className="font-display text-3xl font-bold leading-tight tracking-tight text-white hover:text-brand-200 sm:text-4xl"
            >
              {p.full_name}
            </Link>
            <p className="font-mono text-[11px] tracking-wide text-slate-400">{p.player_code}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <RoleBadge role={p.playing_role} />
              <VerifiedBadge verified={p.is_verified} />
            </div>
            <p className="mt-2 text-sm text-slate-300">
              {BATTING_STYLES[p.batting_style]}
              {p.bowling_style !== "none" && ` · ${BOWLING_STYLES[p.bowling_style]}`}
              {p.city && ` · ${p.city}`}
            </p>
            <p className="mt-1 text-sm text-slate-400 sm:hidden">Base price {formatMoney(lot.base_price, currency)}</p>
          </div>
          <div className="rounded-2xl bg-black/30 px-6 py-5 text-center ring-1 ring-white/10 md:min-w-60">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">Current bid</p>
            <p
              key={lot.current_bid ?? "none"}
              className={cn(
                "animate-pop font-display text-5xl font-bold leading-tight tabular-nums",
                lot.current_bid !== null ? "text-gold-300" : "text-slate-400",
              )}
              aria-live="polite"
            >
              {lot.current_bid !== null ? formatMoney(lot.current_bid, currency) : "—"}
            </p>
            <div className="mt-2 flex justify-center">
              {leader ? (
                <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-white ring-1 ring-white/20">
                  <span className="size-2.5 shrink-0 rounded-full ring-2 ring-white/30" style={{ background: leader.primary_color || "#16a34a" }} aria-hidden />
                  <span className="truncate">{leader.name}</span>
                </span>
              ) : (
                <span className="text-sm text-slate-400">No bids yet</span>
              )}
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Next bid ≥ <span className="font-semibold tabular-nums text-slate-200">{formatMoney(nextMin, currency)}</span>
            </p>
          </div>
        </div>

        <div className="border-t border-white/10 px-5 py-4 sm:px-7">
          <p className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            <History className="size-3.5" aria-hidden /> Bid history
          </p>
          {bids.length === 0 ? (
            <p className="text-sm text-slate-400">Waiting for the first bid…</p>
          ) : (
            <ol className="max-h-48 space-y-1 overflow-y-auto pr-1 text-sm" aria-live="polite">
              {bids.map((b, i) => {
                const t = teams.get(b.team_id);
                return (
                  <li
                    key={b.id}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-lg px-3 py-1.5",
                      i === 0 ? "animate-fade-up bg-white/10 font-semibold text-white" : "text-slate-300",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: t?.primary_color || "#16a34a" }} aria-hidden />
                      <span className="truncate">{t?.name ?? "Team"}</span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatMoney(b.amount, currency)} <span className="text-xs font-normal text-slate-400">· {timeAgo(b.created_at)}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
      {children && <div className="border-t border-slate-200 bg-white px-5 py-4 sm:px-7">{children}</div>}
    </section>
  );
}
