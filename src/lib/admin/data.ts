import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth";
import type { Auction, Team, Tournament } from "@/lib/types";

/** Public tournament lookup by slug (RLS decides visibility). */
export const getTournamentBySlug = cache(async (slug: string) => {
  const { supabase } = await getSession();
  const { data } = await supabase.from("tournaments").select("*").eq("slug", slug).maybeSingle<Tournament>();
  if (!data) notFound();
  return data;
});

export const getTournamentTeams = cache(async (tournamentId: string) => {
  const { supabase } = await getSession();
  const { data } = await supabase.from("teams").select("*").eq("tournament_id", tournamentId).order("name");
  return (data as Team[]) ?? [];
});

export const getAuction = cache(async (tournamentId: string) => {
  const { supabase } = await getSession();
  const { data } = await supabase.from("auctions").select("*").eq("tournament_id", tournamentId).maybeSingle<Auction>();
  return data;
});

/** Spent purse + squad size per team. */
export async function getTeamPurses(tournamentId: string) {
  const { supabase } = await getSession();
  const { data } = await supabase.from("squad_players").select("team_id, price").eq("tournament_id", tournamentId);
  const map = new Map<string, { spent: number; count: number }>();
  for (const r of (data as { team_id: string; price: number }[]) ?? []) {
    const cur = map.get(r.team_id) ?? { spent: 0, count: 0 };
    cur.spent += Number(r.price);
    cur.count += 1;
    map.set(r.team_id, cur);
  }
  return map;
}

/** Validates that a URL points to a public object of our Supabase storage bucket. */
export function isOwnStorageUrl(url: string, bucket: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  return Boolean(base) && url.startsWith(`${base}/storage/v1/object/public/${bucket}/`);
}
