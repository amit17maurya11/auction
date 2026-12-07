import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CareerStats, Player, Shortlist, TeamRoleRequirement, Tournament } from "@/lib/types";
import { fetchCareerStatsMap } from "@/lib/queries";
import { analyzeSquad, type PoolCandidate } from "./squad-analysis";

export type SquadRow = { id: string; price: number; acquired_via: string; created_at: string; player: Player };

export async function loadSquad(supabase: SupabaseClient, teamId: string): Promise<SquadRow[]> {
  const { data } = await supabase
    .from("squad_players")
    .select("id, price, acquired_via, created_at, player:players(*)")
    .eq("team_id", teamId)
    .order("created_at");
  return ((data as unknown as SquadRow[]) ?? []).filter((r) => r.player);
}

export async function loadRemaining(supabase: SupabaseClient, teamId: string, budget: number, squad?: SquadRow[]) {
  const { data, error } = await supabase.rpc("team_remaining_budget", { p_team: teamId });
  if (!error && typeof data === "number") return data;
  if (!error && data !== null && data !== undefined && !Number.isNaN(Number(data))) return Number(data);
  return budget - (squad ?? []).reduce((s, r) => s + r.price, 0);
}

export async function loadRequirements(supabase: SupabaseClient, teamId: string) {
  const { data } = await supabase.from("team_role_requirements").select("*").eq("team_id", teamId);
  return (data as TeamRoleRequirement[]) ?? [];
}

export type ShortlistRow = Shortlist & { player: Player };

export async function loadShortlist(supabase: SupabaseClient, teamId: string): Promise<ShortlistRow[]> {
  const { data } = await supabase
    .from("shortlists")
    .select("*, player:players(*)")
    .eq("team_id", teamId)
    .order("priority")
    .order("created_at");
  return ((data as unknown as ShortlistRow[]) ?? []).filter((r) => r.player);
}

export type PoolRow = PoolCandidate & {
  registration_id: string;
  player: Player;
  previous_tournaments: number;
};

/**
 * Available player pool: approved registrations of the tournament whose
 * player is not yet in any squad of that tournament. Includes career stats.
 */
export async function loadPool(supabase: SupabaseClient, tournament: Tournament) {
  const [{ data: regs }, { data: taken }] = await Promise.all([
    supabase
      .from("registrations")
      .select("id, base_price, player:players(*)")
      .eq("tournament_id", tournament.id)
      .eq("status", "approved")
      .limit(2000),
    supabase.from("squad_players").select("player_id").eq("tournament_id", tournament.id).limit(5000),
  ]);
  const takenSet = new Set(((taken as { player_id: string }[]) ?? []).map((t) => t.player_id));
  type Reg = { id: string; base_price: number | null; player: Player | null };
  const rows = ((regs as unknown as Reg[]) ?? []).filter((r) => r.player && !takenSet.has(r.player.id));
  const ids = rows.map((r) => r.player!.id);
  const stats = await fetchCareerStatsMap(supabase, ids);

  // previous tournaments = other tournaments the player was in a squad for
  const prev = new Map<string, number>();
  if (ids.length) {
    const { data: hist } = await supabase
      .from("squad_players")
      .select("player_id, tournament_id")
      .in("player_id", ids)
      .neq("tournament_id", tournament.id);
    for (const h of (hist as { player_id: string; tournament_id: string }[]) ?? []) {
      prev.set(h.player_id, (prev.get(h.player_id) ?? 0) + 1);
    }
  }

  return rows.map<PoolRow>((r) => {
    const p = r.player!;
    return {
      id: p.id,
      registration_id: r.id,
      full_name: p.full_name,
      player_code: p.player_code,
      playing_role: p.playing_role,
      batting_style: p.batting_style,
      bowling_style: p.bowling_style,
      base_price: r.base_price ?? tournament.min_base_price,
      stats: (stats.get(p.id) as CareerStats | undefined) ?? null,
      player: p,
      previous_tournaments: prev.get(p.id) ?? 0,
    };
  });
}

export type AuctionHistoryRow = {
  id: string;
  player_id: string;
  status: string;
  base_price: number;
  sold_price: number | null;
  closed_at: string | null;
  tournament: { id: string; name: string; slug: string; currency: string } | null;
  sold_team: { id: string; name: string; slug: string } | null;
};

export async function loadAuctionHistory(supabase: SupabaseClient, playerIds: string[]) {
  if (playerIds.length === 0) return [] as AuctionHistoryRow[];
  const { data } = await supabase
    .from("auction_lots")
    .select(
      "id, player_id, status, base_price, sold_price, closed_at, tournament:tournaments(id, name, slug, currency), sold_team:teams!auction_lots_sold_to_team_id_fkey(id, name, slug)",
    )
    .in("player_id", playerIds)
    .in("status", ["sold", "unsold"])
    .order("closed_at", { ascending: false });
  return (data as unknown as AuctionHistoryRow[]) ?? [];
}

/** Everything a team page needs for a squad analysis. */
export async function loadTeamAnalysis(
  supabase: SupabaseClient,
  team: { id: string; budget: number },
  tournament: Tournament,
  opts: { includeShortlist?: boolean } = {},
) {
  const [squad, requirements, shortlist] = await Promise.all([
    loadSquad(supabase, team.id),
    loadRequirements(supabase, team.id),
    opts.includeShortlist ? loadShortlist(supabase, team.id) : Promise.resolve([] as ShortlistRow[]),
  ]);
  const remaining = await loadRemaining(supabase, team.id, team.budget, squad);
  const takenIds = new Set(squad.map((s) => s.player.id));
  const desired = shortlist.filter((s) => s.in_desired_squad && !takenIds.has(s.player_id));
  const analysis = analyzeSquad({
    squad: squad.map((s) => ({ ...s.player, price: s.price })),
    budget: team.budget,
    remaining,
    minSquad: tournament.min_squad_size,
    maxSquad: tournament.max_squad_size,
    minBasePrice: tournament.min_base_price,
    requirements,
    plannedSpend: opts.includeShortlist ? desired.reduce((s, d) => s + (d.max_bid ?? 0), 0) : undefined,
    plannedCount: opts.includeShortlist ? desired.length : undefined,
  });
  return { squad, requirements, shortlist, desired, remaining, analysis };
}
