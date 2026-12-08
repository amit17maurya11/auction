import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { fetchCareerStatsMap, fetchCurrentTeams } from "@/lib/queries";
import type { Player } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, PLAYING_ROLES } from "@/lib/format";
import { EmptyState, PageHeader, Pagination, parsePage } from "@/components/ui/misc";
import { FilterForm } from "@/components/ui/filter-form";
import { Checkbox, Input, Options, Select } from "@/components/ui/form";
import { Button, LinkButton } from "@/components/ui/button";
import { PlayerCard } from "@/components/player/player-card";
import { AlertTriangle, Search, UsersRound } from "lucide-react";

export const metadata: Metadata = {
  title: "Player directory",
  description: "Search verified cricket Player Passports by name, Player ID, city, role and playing style.",
};

const PAGE_SIZE = 24;
type SP = { q?: string; role?: string; batting?: string; bowling?: string; verified?: string; sort?: string; page?: string };

export default async function PlayersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const page = parsePage(sp.page);
  const supabase = await createClient();
  const from = (page - 1) * PAGE_SIZE;

  let q = supabase
    .from("players")
    .select("id, player_code, full_name, photo_url, city, playing_role, batting_style, bowling_style, is_verified", { count: "exact" })
    .eq("is_public", true);
  // strip characters that are meaningful in PostgREST filter syntax
  const term = (sp.q ?? "").replace(/[,()*%\\:"']/g, " ").trim().slice(0, 60);
  if (term) q = q.or(`full_name.ilike.%${term}%,player_code.ilike.%${term}%,city.ilike.%${term}%`);
  if (sp.role && sp.role in PLAYING_ROLES) q = q.eq("playing_role", sp.role);
  if (sp.batting && sp.batting in BATTING_STYLES) q = q.eq("batting_style", sp.batting);
  if (sp.bowling && sp.bowling in BOWLING_STYLES) q = q.eq("bowling_style", sp.bowling);
  if (sp.verified === "1") q = q.eq("is_verified", true);
  q = sp.sort === "newest" ? q.order("created_at", { ascending: false }) : q.order("is_verified", { ascending: false }).order("full_name");

  const { data, count, error } = await q.range(from, from + PAGE_SIZE - 1);
  const players = (data as Player[] | null) ?? [];
  const ids = players.map((p) => p.id);
  const [stats, teams] = await Promise.all([fetchCareerStatsMap(supabase, ids), fetchCurrentTeams(supabase, ids)]);
  const filtered = Boolean(term || sp.role || sp.batting || sp.bowling || sp.verified);

  return (
    <div>
      <PageHeader
        eyebrow="Player directory"
        title="Find a cricketer"
        description="Every player has a permanent Player Passport with verified statistics, achievements and auction history."
        actions={
          count ? (
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm text-slate-600 shadow-card ring-1 ring-slate-200">
              <UsersRound className="size-4 text-brand-700" aria-hidden />
              <strong className="font-semibold text-slate-900">{count}</strong> passport{count === 1 ? "" : "s"}
            </span>
          ) : undefined
        }
      />
      <FilterForm className="mb-8 grid gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card sm:grid-cols-2 sm:p-5 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input name="q" defaultValue={sp.q ?? ""} placeholder="Name, Player ID or city" aria-label="Search" className="pl-10" />
        </div>
        <Select name="role" defaultValue={sp.role ?? ""} aria-label="Playing role">
          <Options map={PLAYING_ROLES} includeEmpty="Any role" />
        </Select>
        <Select name="batting" defaultValue={sp.batting ?? ""} aria-label="Batting style">
          <Options map={BATTING_STYLES} includeEmpty="Any batting" />
        </Select>
        <Select name="bowling" defaultValue={sp.bowling ?? ""} aria-label="Bowling style">
          <Options map={BOWLING_STYLES} includeEmpty="Any bowling" />
        </Select>
        <Select name="sort" defaultValue={sp.sort ?? ""} aria-label="Sort">
          <option value="">Verified first</option>
          <option value="newest">Newest passports</option>
        </Select>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 sm:col-span-2 lg:col-span-6">
          <Checkbox name="verified" value="1" defaultChecked={sp.verified === "1"} label="Verified players only" />
          <div className="flex gap-2">
            {filtered && (
              <LinkButton href="/players" variant="ghost">
                Clear
              </LinkButton>
            )}
            <Button type="submit">
              <Search /> Search
            </Button>
          </div>
        </div>
      </FilterForm>

      {error ? (
        <EmptyState title="Couldn't load players" description="Please try again in a moment." icon={<AlertTriangle />} />
      ) : players.length === 0 ? (
        <EmptyState
          title={filtered ? "No players match your filters" : "No public passports yet"}
          description={filtered ? "Try a broader search." : "Create your Player Passport to be the first!"}
          icon={filtered ? <Search /> : <UsersRound />}
          action={!filtered ? <LinkButton href="/passport/edit?new=1">Create passport</LinkButton> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {players.map((p) => (
            <PlayerCard
              key={p.id}
              player={p}
              stats={stats.get(p.id)}
              teamName={teams.get(p.id)?.team.name}
              href={`/players/${p.player_code}`}
            />
          ))}
        </div>
      )}
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={count ?? 0}
        basePath="/players"
        params={{ q: sp.q, role: sp.role, batting: sp.batting, bowling: sp.bowling, verified: sp.verified, sort: sp.sort }}
      />
    </div>
  );
}
