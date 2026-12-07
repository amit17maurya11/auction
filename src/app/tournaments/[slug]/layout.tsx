import Link from "next/link";
import { CalendarDays, MapPin, Settings2, Ticket, Trophy } from "lucide-react";
import { getTournamentBySlug } from "@/lib/admin/data";
import { getSession, getTournamentAccess } from "@/lib/auth";
import { formatDate, formatMoney, TOURNAMENT_STATUS } from "@/lib/format";
import { StatusBadge } from "@/components/ui/badge";
import { TabNav } from "@/components/ui/tab-nav";
import { buttonClass } from "@/components/ui/button";
import { ShareButtons } from "@/components/tournament/share-buttons";

export default async function TournamentLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTournamentBySlug(slug);
  const { user } = await getSession();
  const access = user ? await getTournamentAccess(t.id) : { isAdmin: false, isScorer: false };
  const base = `/tournaments/${t.slug}`;
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  const dates = t.start_date ? `${formatDate(t.start_date)}${t.end_date && t.end_date !== t.start_date ? ` – ${formatDate(t.end_date)}` : ""}` : "Dates TBA";

  return (
    <div>
      <header className="surface-stadium pitch-stripes relative -mx-4 -mt-6 mb-8 overflow-hidden px-5 pb-7 pt-8 text-white sm:mx-0 sm:mt-0 sm:rounded-3xl sm:px-10 sm:pb-9 sm:pt-10">
        {t.banner_url && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={t.banner_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" />
            <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/70 to-ink-950/30" aria-hidden />
          </>
        )}
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full border-[28px] border-white/[0.04]" />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={t.status} label={TOURNAMENT_STATUS[t.status]} />
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white/85 ring-1 ring-inset ring-white/15">{t.format}</span>
          </div>
          <h1 className="mt-3 max-w-4xl font-display text-4xl font-bold uppercase leading-[0.95] tracking-tight sm:text-6xl">{t.name}</h1>
          <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-300">
            <li className="inline-flex items-center gap-1.5">
              <MapPin className="size-4 text-brand-400" aria-hidden />
              {[t.venue, t.city].filter(Boolean).join(", ") || "Venue TBA"}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-4 text-brand-400" aria-hidden />
              {dates}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Trophy className="size-4 text-gold-400" aria-hidden />
              Purse {formatMoney(t.team_budget, t.currency)} per team
            </li>
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            {t.status === "registration" && t.registration_open && (
              <Link href={`/register/${t.slug}`} className={buttonClass("gold", "md")}>
                <Ticket /> Register now{t.registration_fee > 0 ? ` · ${formatMoney(t.registration_fee, t.currency)}` : " · Free"}
              </Link>
            )}
            {(access.isAdmin || access.isScorer) && (
              <Link
                href={`/admin/tournaments/${t.id}${access.isAdmin ? "" : "/matches"}`}
                className={buttonClass("ghost", "md", "text-white ring-1 ring-inset ring-white/25 hover:bg-white/10 hover:text-white")}
              >
                <Settings2 /> Manage
              </Link>
            )}
            <ShareButtons url={`${site}${base}`} text={`Follow ${t.name} on CricAuction`} />
          </div>
        </div>
      </header>
      <TabNav
        tabs={[
          { href: base, label: "Overview", exact: true },
          { href: `${base}/players`, label: "Players" },
          { href: `${base}/auction`, label: "Auction" },
          { href: `${base}/matches`, label: "Matches" },
          { href: `${base}/stats`, label: "Leaderboard" },
        ]}
      />
      {children}
    </div>
  );
}
