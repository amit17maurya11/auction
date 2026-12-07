import Link from "next/link";
import { ArrowRight, CalendarDays, MapPin, Wallet } from "lucide-react";
import type { Tournament } from "@/lib/types";
import { formatDate, formatMoney, TOURNAMENT_STATUS } from "@/lib/format";
import { StatusBadge } from "@/components/ui/badge";

export function TournamentCard({ t }: { t: Tournament }) {
  const open = t.registration_open && t.status === "registration";
  return (
    <Link
      href={`/tournaments/${t.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card transition-[box-shadow,border-color] duration-200 hover:border-brand-300 hover:shadow-raised"
    >
      <div className="surface-stadium pitch-stripes relative aspect-[16/7] overflow-hidden">
        {t.banner_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.banner_url} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950/80 via-ink-950/10 to-transparent" />
        <div className="absolute left-3 top-3 flex items-center gap-2">
          <StatusBadge status={t.status} label={TOURNAMENT_STATUS[t.status]} />
        </div>
        <span className="absolute right-3 top-3 rounded-full bg-black/40 px-2.5 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-sm">{t.format}</span>
        <h3 className="absolute inset-x-4 bottom-3 line-clamp-2 font-display text-2xl font-bold leading-tight tracking-tight text-white">{t.name}</h3>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <ul className="space-y-1.5 text-sm text-slate-600">
          <li className="flex items-center gap-2">
            <MapPin className="size-4 shrink-0 text-slate-400" aria-hidden />
            <span className="truncate">{[t.venue, t.city].filter(Boolean).join(", ") || "Venue to be announced"}</span>
          </li>
          <li className="flex items-center gap-2">
            <CalendarDays className="size-4 shrink-0 text-slate-400" aria-hidden />
            <span>{t.start_date ? `${formatDate(t.start_date)}${t.end_date && t.end_date !== t.start_date ? ` – ${formatDate(t.end_date)}` : ""}` : "Dates TBA"}</span>
          </li>
          <li className="flex items-center gap-2">
            <Wallet className="size-4 shrink-0 text-slate-400" aria-hidden />
            <span>
              Purse <span className="font-medium text-slate-800">{formatMoney(t.team_budget, t.currency)}</span>
            </span>
          </li>
        </ul>
        {t.description && <p className="line-clamp-2 text-sm text-slate-500">{t.description}</p>}
        <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
          {open ? (
            <span className="font-semibold text-brand-700">
              Registration open{t.registration_fee > 0 ? ` · ${formatMoney(t.registration_fee, t.currency)}` : " · Free"}
            </span>
          ) : (
            <span className="text-slate-500">View tournament</span>
          )}
          <ArrowRight className="size-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700" aria-hidden />
        </div>
      </div>
    </Link>
  );
}
