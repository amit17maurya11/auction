import type { Metadata } from "next";
import { requireTeamMember } from "@/lib/auth";
import { loadShortlist } from "@/lib/team/data";
import type { Team } from "@/lib/types";
import { BiddingRoom, type ShortlistInfo } from "@/components/team/bidding-room";

export const metadata: Metadata = { title: "Live auction" };
export const dynamic = "force-dynamic";

export default async function TeamAuctionPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const { supabase, team, tournament, canBid } = await requireTeamMember(teamId);
  const [{ data: teams }, shortlist] = await Promise.all([
    supabase.from("teams").select("*").eq("tournament_id", tournament.id).order("name"),
    loadShortlist(supabase, team.id),
  ]);
  const shortlistMap: Record<string, ShortlistInfo> = {};
  for (const s of shortlist) {
    shortlistMap[s.player_id] = { note: s.note, max_bid: s.max_bid, priority: s.priority, in_desired_squad: s.in_desired_squad };
  }
  return (
    <BiddingRoom
      tournament={{
        id: tournament.id,
        slug: tournament.slug,
        currency: tournament.currency,
        min_squad_size: tournament.min_squad_size,
        max_squad_size: tournament.max_squad_size,
        min_base_price: tournament.min_base_price,
      }}
      myTeamId={team.id}
      canBid={canBid}
      teams={(teams as Team[]) ?? []}
      shortlist={shortlistMap}
    />
  );
}
