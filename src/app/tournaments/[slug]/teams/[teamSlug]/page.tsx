import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { getTournamentBySlug, getTournamentTeams } from "@/lib/admin/data";
import { fetchTournamentStatsMap } from "@/lib/queries";
import type { Match, Player, SquadPlayer } from "@/lib/types";
import { formatMoney, PLAYING_ROLES } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/card";
import { Avatar, EmptyState, StatCard } from "@/components/ui/misc";
import { RoleBadge, VerifiedBadge } from "@/components/player/role-badge";
import { MatchCard } from "@/components/tournament/match-card";
import { TeamLogo } from "@/components/tournament/team-logo";
import { ShareButtons } from "@/components/tournament/share-buttons";
import { CalendarDays, Shirt, Swords, Trophy, Users, Wallet } from "lucide-react";
import { SectionTitle } from "@/components/ui/misc";

async function load(slug: string, teamSlug: string) {
  const t = await getTournamentBySlug(slug);
  const teams = await getTournamentTeams(t.id);
  const team = teams.find((tm) => tm.slug === teamSlug);
  if (!team) notFound();
  return { t, team, teams };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string; teamSlug: string }> }): Promise<Metadata> {
  const { slug, teamSlug } = await params;
  const { t, team } = await load(slug, teamSlug);
  return {
    title: `${team.name} · ${t.name}`,
    description: `${team.name} squad, auction buys and results in ${t.name}.`,
    openGraph: { title: `${team.name} — ${t.name}`, images: team.logo_url ? [team.logo_url] : undefined },
  };
}

type SquadRow = SquadPlayer & { players: Player };

export default async function TeamPage({ params }: { params: Promise<{ slug: string; teamSlug: string }> }) {
  const { slug, teamSlug } = await params;
  const { t, team, teams } = await load(slug, teamSlug);
  const { supabase } = await getSession();
  const [{ data: squadData }, { data: matchData }] = await Promise.all([
    supabase.from("squad_players").select("*, players(*)").eq("team_id", team.id).order("price", { ascending: false }),
    supabase.from("matches").select("*").or(`team_a_id.eq.${team.id},team_b_id.eq.${team.id}`).order("scheduled_at"),
  ]);
  const squad = (squadData as unknown as SquadRow[]) ?? [];
  const matches = (matchData as Match[]) ?? [];
  const stats = await fetchTournamentStatsMap(supabase, t.id, squad.map((s) => s.player_id));
  const spent = squad.reduce((s, r) => s + Number(r.price), 0);
  const teamMap = new Map(teams.map((tm) => [tm.id, tm]));
  const roleCounts = squad.reduce<Record<string, number>>((acc, r) => ((acc[r.players.playing_role] = (acc[r.players.playing_role] ?? 0) + 1), acc), {});
  const played = matches.filter((m) => m.status === "completed");
  const won = played.filter((m) => m.winner_team_id === team.id).length;
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");

  return (
    <div className="space-y-10">
      <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card">
        <div
          className="h-24 sm:h-28"
          style={{ background: `linear-gradient(120deg, ${team.primary_color || "#15803d"}, color-mix(in srgb, ${team.primary_color || "#15803d"} 55%, #050a16))` }}
          aria-hidden
        />
        <div className="flex flex-wrap items-end gap-4 px-5 pb-5 sm:px-8">
          <div className="-mt-12 rounded-2xl bg-white p-1.5 shadow-raised">
            <TeamLogo name={team.short_name || team.name} color={team.primary_color} logo={team.logo_url} size={84} />
          </div>
          <div className="min-w-0 flex-1 pt-2">
            <h2 className="font-display text-4xl font-bold uppercase leading-none tracking-tight text-slate-900">{team.name}</h2>
            <p className="mt-1.5 text-sm text-slate-500">{t.name}</p>
          </div>
          <ShareButtons dark={false} url={`${site}/tournaments/${t.slug}/teams/${team.slug}`} text={`${team.name} squad — ${t.name}`} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Squad" icon={<Users />} value={`${squad.length}/${t.max_squad_size}`} hint={Object.entries(roleCounts).map(([r, n]) => `${n} ${PLAYING_ROLES[r as keyof typeof PLAYING_ROLES]}`).join(" · ") || "—"} />
        <StatCard label="Purse spent" icon={<Wallet />} value={formatMoney(spent, t.currency)} hint={`of ${formatMoney(team.budget, t.currency)}`} />
        <StatCard label="Purse left" icon={<Wallet />} value={formatMoney(team.budget - spent, t.currency)} />
        <StatCard label="Record" icon={<Trophy />} value={`${won}W · ${played.length - won}L`} hint={`${played.length} played`} />
      </div>

      <Card>
        <CardHeader title="Squad" icon={<Shirt />} />
        {squad.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<Swords />} title="No players yet" description="Players join this squad through the auction." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Player</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5 text-right">Price</th>
                  <th className="px-4 py-2.5 text-right">M</th>
                  <th className="px-4 py-2.5 text-right">Runs</th>
                  <th className="px-4 py-2.5 text-right">Wkts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {squad.map((r) => {
                  const s = stats.get(r.player_id);
                  return (
                    <tr key={r.id} className="transition-colors hover:bg-slate-50">
                      <td className="px-4 py-2">
                        <Link href={`/players/${r.players.player_code}`} className="flex items-center gap-2.5 font-medium text-slate-900 hover:underline">
                          <Avatar src={r.players.photo_url} name={r.players.full_name} size={34} />
                          <span>{r.players.full_name}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap gap-1">
                          <RoleBadge role={r.players.playing_role} />
                          {r.players.is_verified && <VerifiedBadge verified />}
                        </div>
                      </td>
                      <td className="px-4 py-2 text-right font-display text-base font-bold tabular-nums text-slate-900">
                        {formatMoney(r.price, t.currency)}
                        {r.acquired_via === "direct" && <span className="block font-sans text-[10px] font-normal text-slate-400">direct signing</span>}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">{s?.matches ?? 0}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{s?.runs ?? 0}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{s?.wickets ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <section>
        <SectionTitle title="Fixtures & results" />
        {matches.length === 0 ? (
          <EmptyState icon={<CalendarDays />} title="No matches scheduled yet" description="Fixtures appear here once the organisers publish the schedule." />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {matches.map((m) => (
              <MatchCard key={m.id} match={m} teams={teamMap} slug={t.slug} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
