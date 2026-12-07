import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CareerStats, Team, Tournament, TournamentStats } from "./types";

/** Career stats keyed by player id (verified data only). */
export async function fetchCareerStatsMap(supabase: SupabaseClient, playerIds: string[]) {
  const map = new Map<string, CareerStats>();
  if (playerIds.length === 0) return map;
  const { data } = await supabase.from("player_career_stats").select("*").in("player_id", playerIds);
  (data as CareerStats[] | null)?.forEach((s) => map.set(s.player_id, s));
  return map;
}

/** Tournament stats keyed by player id for one tournament. */
export async function fetchTournamentStatsMap(supabase: SupabaseClient, tournamentId: string, playerIds?: string[]) {
  const map = new Map<string, TournamentStats>();
  let q = supabase.from("player_tournament_stats").select("*").eq("tournament_id", tournamentId);
  if (playerIds) {
    if (playerIds.length === 0) return map;
    q = q.in("player_id", playerIds);
  }
  const { data } = await q;
  (data as TournamentStats[] | null)?.forEach((s) => map.set(s.player_id, s));
  return map;
}

export type CurrentTeam = { team: Pick<Team, "id" | "name" | "slug" | "primary_color">; tournament: Pick<Tournament, "id" | "name" | "slug" | "status"> };

/** Most recent squad membership per player in a tournament that is not completed (falls back to latest). */
export async function fetchCurrentTeams(supabase: SupabaseClient, playerIds: string[]) {
  const map = new Map<string, CurrentTeam>();
  if (playerIds.length === 0) return map;
  const { data } = await supabase
    .from("squad_players")
    .select("player_id, created_at, teams(id, name, slug, primary_color), tournaments(id, name, slug, status)")
    .in("player_id", playerIds)
    .order("created_at", { ascending: false });
  type Row = { player_id: string; teams: CurrentTeam["team"] | null; tournaments: CurrentTeam["tournament"] | null };
  const rows = (data as unknown as Row[]) ?? [];
  for (const r of rows) {
    if (!r.teams || !r.tournaments) continue;
    const existing = map.get(r.player_id);
    const active = r.tournaments.status !== "completed";
    if (!existing || (active && existing.tournament.status === "completed")) {
      map.set(r.player_id, { team: r.teams, tournament: r.tournaments });
    }
  }
  return map;
}

/** Signed URL for a private highlight upload (RLS on storage decides access). */
export async function signedVideoUrl(supabase: SupabaseClient, path: string, expiresIn = 3600) {
  const { data } = await supabase.storage.from("highlights").createSignedUrl(path, expiresIn);
  return data?.signedUrl ?? null;
}
