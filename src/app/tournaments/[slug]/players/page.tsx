import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { getTournamentBySlug, getTournamentTeams } from "@/lib/admin/data";
import { fetchCareerStatsMap } from "@/lib/queries";
import type { Player } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, formatMoney, PLAYING_ROLES } from "@/lib/format";
import { PlayerCard } from "@/components/player/player-card";
import { EmptyState, Pagination, parsePage } from "@/components/ui/misc";
import { FilterForm } from "@/components/ui/filter-form";
import { Input, Options, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Search, UserCheck } from "lucide-react";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const t = await getTournamentBySlug((await params).slug);
  return { title: `Players · ${t.name}` };
}

const PAGE_SIZE = 24;

export default async function TournamentPlayers({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const t = await getTournamentBySlug(slug);
  const { supabase } = await getSession();
  const page = parsePage(sp.page);
  const q = (sp.q ?? "").trim().replace(/[%,()]/g, "").slice(0, 60);
  const role = sp.role && sp.role in PLAYING_ROLES ? sp.role : "";
  const bat = sp.bat && sp.bat in BATTING_STYLES ? sp.bat : "";
  const bowl = sp.bowl && sp.bowl in BOWLING_STYLES ? sp.bowl : "";

  let query = supabase
    .from("registrations")
    .select("id, base_price, players!inner(*)", { count: "exact" })
    .eq("tournament_id", t.id)
    .eq("status", "approved")
    .order("created_at", { ascending: true })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (q) query = query.ilike("players.full_name", `%${q}%`);
  if (role) query = query.eq("players.playing_role", role);
  if (bat) query = query.eq("players.batting_style", bat);
  if (bowl) query = query.eq("players.bowling_style", bowl);
  const { data, count } = await query;
  const rows = (data as unknown as { id: string; base_price: number | null; players: Player }[]) ?? [];
  const ids = rows.map((r) => r.players.id);

  const [stats, teams, { data: squad }] = await Promise.all([
    fetchCareerStatsMap(supabase, ids),
    getTournamentTeams(t.id),
    ids.length
      ? supabase.from("squad_players").select("player_id, team_id, price").eq("tournament_id", t.id).in("player_id", ids)
      : Promise.resolve({ data: [] }),
  ]);
  const teamName = new Map(teams.map((tm) => [tm.id, tm.name]));
  const squadBy = new Map(((squad as { player_id: string; team_id: string; price: number }[]) ?? []).map((s) => [s.player_id, s]));

  return (
    <div>
      <FilterForm className="mb-8 grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card sm:grid-cols-2 sm:p-5 lg:grid-cols-[1fr_170px_170px_200px_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input name="q" placeholder="Search player name" defaultValue={q} aria-label="Search" className="pl-10" />
        </div>
        <Select name="role" defaultValue={role} aria-label="Role">
          <Options map={PLAYING_ROLES} includeEmpty="All roles" />
        </Select>
        <Select name="bat" defaultValue={bat} aria-label="Batting style">
          <Options map={BATTING_STYLES} includeEmpty="Any batting" />
        </Select>
        <Select name="bowl" defaultValue={bowl} aria-label="Bowling style">
          <Options map={BOWLING_STYLES} includeEmpty="Any bowling" />
        </Select>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </FilterForm>
      {rows.length === 0 ? (
        <EmptyState icon={<UserCheck />} title="No approved players yet" description="Approved player profiles appear here after organisers review registrations." />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => {
            const s = squadBy.get(r.players.id);
            return (
              <PlayerCard
                key={r.id}
                player={r.players}
                stats={stats.get(r.players.id)}
                href={`/players/${r.players.player_code}`}
                teamName={s ? teamName.get(s.team_id) : null}
                footer={
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      Base <span className="font-semibold text-slate-800">{formatMoney(r.base_price ?? t.min_base_price, t.currency)}</span>
                    </span>
                    {s && (
                      <span className="rounded-full bg-gold-50 px-2 py-0.5 font-semibold text-gold-600 ring-1 ring-inset ring-gold-300">
                        Sold {formatMoney(s.price, t.currency)}
                      </span>
                    )}
                  </div>
                }
              />
            );
          })}
        </div>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} basePath={`/tournaments/${t.slug}/players`} params={{ q, role, bat, bowl }} />
    </div>
  );
}
