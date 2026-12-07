import Link from "next/link";
import { ChevronLeft, ExternalLink } from "lucide-react";
import { requireTournamentAdmin } from "@/lib/auth";
import { formatDate, TOURNAMENT_STATUS } from "@/lib/format";
import { TabNav } from "@/components/ui/tab-nav";
import { StatusBadge } from "@/components/ui/badge";
import { loadSetupState } from "@/components/admin/setup-state";

export default async function AdminTournamentLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { tournament: t, isAdmin } = await requireTournamentAdmin(id, { allowScorer: true });
  const base = `/admin/tournaments/${t.id}`;
  const tabs = isAdmin
    ? [
        { href: base, label: "Setup", exact: true },
        { href: `${base}/registrations`, label: "Players" },
        { href: `${base}/teams`, label: "Teams" },
        { href: `${base}/auction`, label: "Auction" },
        { href: `${base}/matches`, label: "Matches" },
        { href: `${base}/awards`, label: "Awards" },
        { href: `${base}/staff`, label: "Helpers" },
        { href: `${base}/audit`, label: "History" },
      ]
    : [{ href: `${base}/matches`, label: "Matches" }];
  const s = isAdmin ? await loadSetupState(t.id) : null;
  const waiting = s ? s.regCounts.payment_submitted + s.regCounts.pending_payment : 0;
  const stats = s
    ? [
        { label: "Registered", value: s.regTotal, href: `${base}/registrations` },
        { label: "Payment to check", value: waiting, href: `${base}/registrations?status=payment_submitted`, attention: waiting > 0 },
        { label: "Approved", value: s.regCounts.approved, href: `${base}/registrations?status=approved` },
        { label: "Teams", value: s.teams, href: `${base}/teams` },
      ]
    : [];

  return (
    <div>
      <Link href="/admin" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ChevronLeft className="size-4" aria-hidden /> All tournaments
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={t.status} label={TOURNAMENT_STATUS[t.status]} />
          </div>
          <h1 className="mt-2 font-display text-3xl font-bold leading-tight tracking-tight text-slate-900 sm:text-4xl">{t.name}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {[t.venue, t.city].filter(Boolean).join(", ") || "Venue not set"}
            {t.start_date && ` · ${formatDate(t.start_date)}${t.end_date && t.end_date !== t.start_date ? ` – ${formatDate(t.end_date)}` : ""}`}
          </p>
        </div>
        <Link href={`/tournaments/${t.slug}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:text-brand-800" target="_blank">
          View public page <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      </div>
      {stats.length > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((st) => (
            <Link
              key={st.label}
              href={st.href}
              className={`rounded-2xl border bg-white px-4 py-3 shadow-card transition-colors hover:border-brand-300 ${st.attention ? "border-amber-300 ring-1 ring-amber-200" : "border-slate-200/80"}`}
            >
              <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">{st.label}</span>
              <span className={`mt-1 block font-display text-3xl font-bold leading-none tabular-nums ${st.attention ? "text-amber-700" : "text-slate-900"}`}>{st.value}</span>
            </Link>
          ))}
        </div>
      )}
      <TabNav tabs={tabs} />
      {children}
    </div>
  );
}
