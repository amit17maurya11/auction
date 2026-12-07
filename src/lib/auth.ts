import "server-only";
import { cache } from "react";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Player, Profile, Team, Tournament, TeamRole } from "@/lib/types";

export type SessionUser = { id: string; email: string | null };

/**
 * Current auth user + profile + passport, cached per request.
 * The JWT is verified locally with the project's ES256 signing keys
 * (getClaims), so no Auth-server round trip is needed on every page.
 * Profile and passport load in parallel (one database round trip).
 */
const loadSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return { supabase, user: null as SessionUser | null, profile: null as Profile | null, player: null as Player | null };
  const user: SessionUser = { id: claims.sub, email: (claims.email as string | undefined) ?? null };
  const [{ data: profile }, { data: player }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle<Profile>(),
    supabase.from("players").select("*").eq("user_id", user.id).maybeSingle<Player>(),
  ]);
  return { supabase, user, profile: profile ?? null, player: player ?? null };
});

/** Current auth user + profile (cached per request). */
export const getSession = cache(async () => {
  const { supabase, user, profile } = await loadSession();
  return { supabase, user, profile };
});

export async function requireUser(next?: string) {
  const session = await getSession();
  if (!session.user || !session.profile) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return session as typeof session & { user: SessionUser; profile: Profile };
}

/** The signed-in user's Player Passport (or null if not created yet). */
export const getMyPlayer = cache(async () => (await loadSession()).player);

export async function requirePlayer() {
  const session = await requireUser("/passport");
  const player = await getMyPlayer();
  if (!player) redirect("/passport/edit?new=1");
  return { ...session, player };
}

/** Tournament admin check (platform admin, creator or staff admin). */
export async function getTournamentAccess(tournamentId: string) {
  const { supabase, user } = await getSession();
  if (!user) return { isAdmin: false, isScorer: false };
  const [{ data: isAdmin }, { data: isScorer }] = await Promise.all([
    supabase.rpc("is_tournament_admin", { p_tournament: tournamentId }),
    supabase.rpc("is_tournament_scorer", { p_tournament: tournamentId }),
  ]);
  return { isAdmin: Boolean(isAdmin), isScorer: Boolean(isScorer) };
}

/** Loads a tournament by id and enforces admin (or scorer when allowScorer). */
/** Tournament + access checks in one parallel round trip. */
const loadTournamentAdmin = async (tournamentId: string) => {
  const session = await requireUser(`/admin/tournaments/${tournamentId}`);
  const [{ data: tournament }, access] = await Promise.all([
    session.supabase.from("tournaments").select("*").eq("id", tournamentId).maybeSingle<Tournament>(),
    getTournamentAccess(tournamentId),
  ]);
  return { session, tournament, access };
};

export async function requireTournamentAdmin(tournamentId: string, opts: { allowScorer?: boolean } = {}) {
  const { session, tournament, access } = await loadTournamentAdmin(tournamentId);
  if (!tournament) notFound();
  if (!access.isAdmin && !(opts.allowScorer && access.isScorer)) notFound();
  return { ...session, tournament, ...access };
}

type MembershipRow = { role: TeamRole; teams: (Team & { tournaments: Tournament | null }) | null };

/** Membership + team + tournament in ONE query (cached per request: layout + page share it). */
const loadTeamMembership = cache(async (teamId: string) => {
  const session = await requireUser(`/teams/${teamId}`);
  const { data } = await session.supabase
    .from("team_members")
    .select("role, teams(*, tournaments(*))")
    .eq("team_id", teamId)
    .eq("user_id", session.user.id)
    .maybeSingle<MembershipRow>();
  return { session, membership: data };
});

/** Loads a team the current user is a member of, with their team role. */
export async function requireTeamMember(teamId: string) {
  const { session, membership } = await loadTeamMembership(teamId);
  if (!membership?.teams?.tournaments) notFound();
  const { tournaments: tournament, ...team } = membership.teams;
  return {
    ...session,
    team: team as Team,
    tournament,
    teamRole: membership.role,
    canBid: membership.role === "owner" || membership.role === "manager",
  };
}
