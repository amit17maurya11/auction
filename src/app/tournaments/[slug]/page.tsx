import Link from "next/link";
import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { getAuction, getTeamPurses, getTournamentBySlug, getTournamentTeams } from "@/lib/admin/data";
import type { Player, TournamentAward } from "@/lib/types";
import { AUCTION_STATUS, AWARD_TYPES, formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, StatCard } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/badge";
import { TeamLogo } from "@/components/tournament/team-logo";
import { ArrowRight, Award, Gavel, Info, Shirt, Trophy, UserCheck, Users, Wallet } from "lucide-react";
import { SectionTitle } from "@/components/ui/misc";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const t = await getTournamentBySlug(slug);
  const description = t.description?.slice(0, 160) || `${t.name} — teams, auction results, fixtures and leaderboard.`;
  return {
    title: t.name,
    description,
    openGraph: { title: t.name, description, images: t.banner_url ? [t.banner_url] : undefined },
  };
}

export default async function TournamentOverview({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTournamentBySlug(slug);
  const { supabase } = await getSession();
  const [teams, purses, auction, { count: playerCount }, { data: awardsData }] = await Promise.all([
    getTournamentTeams(t.id),
    getTeamPurses(t.id),
    getAuction(t.id),
    supabase.from("registrations").select("id", { count: "exact", head: true }).eq("tournament_id", t.id).eq("status", "approved"),
    supabase.from("tournament_awards").select("*").eq("tournament_id", t.id),
  ]);
  const awards = (awardsData as TournamentAward[]) ?? [];
  const awardPlayerIds = awards.map((a) => a.player_id).filter(Boolean) as string[];
  const { data: awardPlayers } = awardPlayerIds.length
    ? await supabase.from("players").select("id, full_name, player_code").in("id", awardPlayerIds)
    : { data: [] };
  const playerById = new Map(((awardPlayers as Pick<Player, "id" | "full_name" | "player_code">[]) ?? []).map((p) => [p.id, p]));
  const teamById = new Map(teams.map((tm) => [tm.id, tm]));
  const order = Object.keys(AWARD_TYPES);
  awards.sort((a, b) => order.indexOf(a.award_type) - order.indexOf(b.award_type));

  return (
    <div className="space-y-10">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Teams" value={teams.length} icon={<Users />} />
        <StatCard label="Approved players" value={playerCount ?? 0} icon={<UserCheck />} />
        <StatCard label="Team purse" value={formatMoney(t.team_budget, t.currency)} hint={`Min base ${formatMoney(t.min_base_price, t.currency)}`} icon={<Wallet />} />
        <StatCard label="Squad size" value={`${t.min_squad_size}–${t.max_squad_size}`} hint="players per team" icon={<Shirt />} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="About the tournament" icon={<Info />} />
          <CardBody className="space-y-5 text-sm text-slate-700">
            {t.description ? <p className="whitespace-pre-line text-[15px] leading-relaxed">{t.description}</p> : <p className="text-slate-500">No description yet.</p>}
            <dl className="grid gap-x-6 gap-y-4 rounded-xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-100 sm:grid-cols-2">
              <Item label="Format" value={t.format} />
              <Item label="Venue" value={[t.venue, t.city].filter(Boolean).join(", ") || "TBA"} />
              <Item label="Dates" value={t.start_date ? `${formatDate(t.start_date)}${t.end_date ? ` – ${formatDate(t.end_date)}` : ""}` : "TBA"} />
              <Item label="Registration fee" value={t.registration_fee > 0 ? formatMoney(t.registration_fee, t.currency) : "Free"} />
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Auction" icon={<Gavel />} action={auction && <StatusBadge status={auction.status} label={AUCTION_STATUS[auction.status]} />} />
          <CardBody className="text-sm">
            {auction ? (
              <>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{auction.scheduled_at ? "Scheduled for" : "Date"}</p>
                <p className="mt-1 font-display text-2xl font-bold text-slate-900">{auction.scheduled_at ? formatDateTime(auction.scheduled_at) : "To be announced"}</p>
                <Link
                  href={`/tournaments/${t.slug}/auction`}
                  className={`mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors ${auction.status === "live" ? "bg-red-600 text-white hover:bg-red-700" : "bg-slate-900 text-white hover:bg-slate-800"}`}
                >
                  {auction.status === "live" ? "Watch live" : "View auction board"} <ArrowRight className="size-4" aria-hidden />
                </Link>
              </>
            ) : (
              <p className="text-slate-500">The auction has not been scheduled yet.</p>
            )}
          </CardBody>
        </Card>
      </div>

      {awards.length > 0 && (
        <Card>
          <CardHeader title="Awards" icon={<Award />} />
          <CardBody>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {awards.map((a) => {
                const p = a.player_id ? playerById.get(a.player_id) : null;
                const tm = a.team_id ? teamById.get(a.team_id) : null;
                return (
                  <li key={a.id} className="flex gap-3 rounded-xl bg-gradient-to-br from-gold-50 to-white p-4 ring-1 ring-inset ring-gold-300">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-gold-400 to-gold-600 text-ink-950 shadow-sm" aria-hidden>
                      <Trophy className="size-5" />
                    </span>
                    <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-600">{AWARD_TYPES[a.award_type]}</p>
                    <p className="mt-0.5 font-display text-xl font-bold leading-tight text-slate-900">
                      {p ? (
                        <Link href={`/players/${p.player_code}`} className="hover:underline">
                          {p.full_name}
                        </Link>
                      ) : tm ? (
                        <Link href={`/tournaments/${t.slug}/teams/${tm.slug}`} className="hover:underline">
                          {tm.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </p>
                    {a.citation && <p className="mt-0.5 text-xs text-slate-600">{a.citation}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        </Card>
      )}

      <section>
        <SectionTitle title="Participating teams" />
        {teams.length === 0 ? (
          <EmptyState title="No teams yet" description="Teams will appear once the organisers add them." icon={<Users />} />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {teams.map((tm) => {
              const p = purses.get(tm.id) ?? { spent: 0, count: 0 };
              return (
                <Link
                  key={tm.id}
                  href={`/tournaments/${t.slug}/teams/${tm.slug}`}
                  className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card transition-[box-shadow,border-color] hover:border-slate-300 hover:shadow-raised"
                >
                  <span className="absolute inset-y-0 left-0 w-1" style={{ background: tm.primary_color || "#15803d" }} aria-hidden />
                  <div className="flex items-center gap-3">
                    <TeamLogo name={tm.short_name || tm.name} color={tm.primary_color} logo={tm.logo_url} size={48} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900 group-hover:underline">{tm.name}</p>
                      <p className="text-xs text-slate-500">{p.count} players</p>
                    </div>
                    <ArrowRight className="size-4 text-slate-300 group-hover:text-slate-500" aria-hidden />
                  </div>
                  <div className="mt-4">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Purse left</span>
                      <span className="font-semibold tabular-nums text-slate-800">
                        {formatMoney(tm.budget - p.spent, t.currency)} <span className="font-normal text-slate-400">/ {formatMoney(tm.budget, t.currency)}</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.round(((tm.budget - p.spent) / tm.budget) * 100))}%`, background: tm.primary_color || "#15803d" }} />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function Item({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-medium text-slate-900">{value}</dd>
    </div>
  );
}
