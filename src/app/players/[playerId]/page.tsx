import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getSession } from "@/lib/auth";
import { fetchCurrentTeams, signedVideoUrl } from "@/lib/queries";
import type {
  Achievement,
  AuctionLot,
  CareerStats,
  Player,
  PlayerAchievement,
  PlayerVideo,
  Team,
  Tournament,
  TournamentStats,
} from "@/lib/types";
import { BOWLING_STYLES, LOT_STATUS, PLAYING_ROLES, TOURNAMENT_STATUS, bestBowling, fmtNum, formatDate, formatMoney } from "@/lib/format";
import { PLAYER_CODE_RE, profileUrl, qrSvg } from "@/lib/passport/qr";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, SectionTitle } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { CareerStatsGrid } from "@/components/player/career-stats-grid";
import { VideoEmbed } from "@/components/player/video-embed";
import { QrShareCard } from "@/components/passport/qr-card";
import { PassportHero } from "@/components/public/passport-hero";
import { AchievementGrid, groupPublicAchievements } from "@/components/public/achievements";
import { BadgeCheck, CalendarDays, Clapperboard, Gavel, History, Medal, QrCode } from "lucide-react";

type Props = { params: Promise<{ playerId: string }> };

const loadPlayer = cache(async (raw: string) => {
  const code = decodeURIComponent(raw).toUpperCase();
  if (!PLAYER_CODE_RE.test(code)) return null;
  const { supabase } = await getSession();
  const { data } = await supabase.from("players").select("*").eq("player_code", code).maybeSingle<Player>();
  return data;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const player = await loadPlayer((await params).playerId);
  if (!player) return { title: "Player not found" };
  const role = PLAYING_ROLES[player.playing_role];
  const description = `${role}${player.bowling_style !== "none" ? ` · ${BOWLING_STYLES[player.bowling_style]}` : ""}${
    player.city ? ` from ${player.city}` : ""
  }. Verified stats, achievements and auction history on their Cricket Player Passport.`;
  const title = `${player.full_name} (${player.player_code})`;
  return {
    title,
    description,
    robots: player.is_public ? undefined : { index: false },
    openGraph: {
      title,
      description,
      type: "profile",
      images: player.photo_url ? [{ url: player.photo_url, alt: player.full_name }] : undefined,
    },
    twitter: { card: player.photo_url ? "summary_large_image" : "summary", title, description },
  };
}

type RegRow = { tournament_id: string; created_at: string; tournaments: Pick<Tournament, "id" | "name" | "slug" | "status" | "start_date" | "city" | "currency"> | null };
type SquadRow = { tournament_id: string; price: number; acquired_via: "auction" | "direct"; teams: Pick<Team, "name" | "slug"> | null };
type LotRow = Pick<AuctionLot, "id" | "status" | "base_price" | "sold_price" | "closed_at" | "tournament_id"> & {
  tournaments: Pick<Tournament, "name" | "slug" | "currency"> | null;
  sold_team: Pick<Team, "name" | "slug"> | null;
};

export default async function PlayerProfilePage({ params }: Props) {
  const player = await loadPlayer((await params).playerId);
  if (!player) notFound();
  const { supabase, user } = await getSession();
  const isOwner = Boolean(user && player.user_id === user.id);

  const [
    { data: stats },
    teams,
    { data: achData },
    { data: catalogData },
    { data: regData },
    { data: squadData },
    { data: lotData },
    { data: tStatsData },
    { data: videoData },
  ] = await Promise.all([
    supabase.from("player_career_stats").select("*").eq("player_id", player.id).maybeSingle<CareerStats>(),
    fetchCurrentTeams(supabase, [player.id]),
    supabase.from("player_achievements").select("*").eq("player_id", player.id).eq("is_displayed", true),
    supabase.from("achievements").select("*"),
    supabase
      .from("registrations")
      .select("tournament_id, created_at, tournaments(id, name, slug, status, start_date, city, currency)")
      .eq("player_id", player.id)
      .eq("status", "approved")
      .order("created_at", { ascending: false }),
    supabase.from("squad_players").select("tournament_id, price, acquired_via, teams(name, slug)").eq("player_id", player.id),
    supabase
      .from("auction_lots")
      .select("id, status, base_price, sold_price, closed_at, tournament_id, tournaments(name, slug, currency), sold_team:teams!auction_lots_sold_to_team_id_fkey(name, slug)")
      .eq("player_id", player.id)
      .in("status", ["sold", "unsold"])
      .order("closed_at", { ascending: false }),
    supabase.from("player_tournament_stats").select("*").eq("player_id", player.id),
    supabase
      .from("player_videos")
      .select("*")
      .eq("player_id", player.id)
      .eq("status", "approved")
      .order("created_at", { ascending: false }),
  ]);

  const achievements = groupPublicAchievements((achData as PlayerAchievement[]) ?? [], (catalogData as Achievement[]) ?? []);
  const regs = ((regData as unknown as RegRow[]) ?? []).filter((r) => r.tournaments);
  const squads = new Map(((squadData as unknown as SquadRow[]) ?? []).map((s) => [s.tournament_id, s]));
  const lots = (lotData as unknown as LotRow[]) ?? [];
  const tStats = new Map(((tStatsData as TournamentStats[]) ?? []).map((s) => [s.tournament_id, s]));
  const videos = (videoData as PlayerVideo[]) ?? [];
  const videoUrls = new Map(
    await Promise.all(
      videos
        .filter((v) => v.source === "upload" && v.storage_path)
        .map(async (v) => [v.id, await signedVideoUrl(supabase, v.storage_path!)] as const),
    ),
  );

  const qr = await qrSvg(profileUrl(player.player_code));

  return (
    <div className="space-y-10">
      <PassportHero
        player={player}
        currentTeam={teams.get(player.id)}
        qrSvg={qr}
        actions={
          isOwner ? (
            <>
              <LinkButton href="/passport/edit" size="sm" variant="light">
                Edit passport
              </LinkButton>
              <LinkButton href="/passport" size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
                My dashboard
              </LinkButton>
            </>
          ) : undefined
        }
      />

      {player.bio && (
        <Card>
          <CardBody>
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-slate-700">{player.bio}</p>
          </CardBody>
        </Card>
      )}

      <section aria-labelledby="career">
        <SectionTitle title={<span id="career">Verified career statistics</span>} />
        <CareerStatsGrid stats={stats} />
        <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-slate-500">
          <BadgeCheck className="size-3.5 text-brand-600" aria-hidden /> Only matches verified by tournament administrators are counted.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Achievements" icon={<Medal />} description={achievements.length ? `${achievements.length} badge${achievements.length > 1 ? "s" : ""} earned` : "No badges yet"} />
            <CardBody>
              {achievements.length ? (
                <AchievementGrid items={achievements} />
              ) : (
                <p className="text-sm text-slate-500">Badges are earned from verified performances and tournament awards.</p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Tournament history" icon={<History />} />
            <CardBody className="overflow-x-auto p-0">
              {regs.length === 0 ? (
                <p className="p-5 text-sm text-slate-500">No tournaments yet.</p>
              ) : (
                <table className="w-full min-w-[600px] text-sm">
                  <thead className="bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2">Tournament</th>
                      <th className="px-4 py-2">Team</th>
                      <th className="px-3 py-2 text-right">M</th>
                      <th className="px-3 py-2 text-right">Runs</th>
                      <th className="px-3 py-2 text-right">SR</th>
                      <th className="px-3 py-2 text-right">Wkts</th>
                      <th className="px-3 py-2 text-right">BB</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {regs.map((r) => {
                      const t = r.tournaments!;
                      const squad = squads.get(r.tournament_id);
                      const s = tStats.get(r.tournament_id);
                      return (
                        <tr key={r.tournament_id}>
                          <td className="px-4 py-2">
                            <Link href={`/tournaments/${t.slug}`} className="font-medium hover:underline">
                              {t.name}
                            </Link>
                            <div className="text-xs text-slate-500">
                              {TOURNAMENT_STATUS[t.status]}
                              {t.start_date && ` · ${formatDate(t.start_date)}`}
                              {t.city && ` · ${t.city}`}
                            </div>
                          </td>
                          <td className="px-4 py-2">
                            {squad?.teams ? (
                              <Link href={`/tournaments/${t.slug}/teams/${squad.teams.slug}`} className="text-brand-700 hover:underline">
                                {squad.teams.name}
                              </Link>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{s?.matches ?? 0}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{s?.runs ?? 0}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{fmtNum(s?.strike_rate)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{s?.wickets ?? 0}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{bestBowling(s?.best_bowling_wickets, s?.best_bowling_runs)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Auction history" icon={<Gavel />} />
            <CardBody className="p-0">
              {lots.length === 0 && squads.size === 0 ? (
                <p className="p-5 text-sm text-slate-500">Not auctioned yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {lots.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                      <div>
                        <p className="font-medium">
                          {l.tournaments ? (
                            <Link href={`/tournaments/${l.tournaments.slug}/auction`} className="hover:underline">
                              {l.tournaments.name}
                            </Link>
                          ) : (
                            "Tournament"
                          )}
                        </p>
                        <p className="text-xs text-slate-500">
                          Base {formatMoney(l.base_price, l.tournaments?.currency)}
                          {l.closed_at && ` · ${formatDate(l.closed_at)}`}
                        </p>
                      </div>
                      <div className="text-right">
                        <StatusBadge status={l.status} label={LOT_STATUS[l.status]} />
                        {l.status === "sold" && (
                          <p className="mt-1 text-sm">
                            <span className="font-display text-lg font-bold tabular-nums text-slate-900">{formatMoney(l.sold_price, l.tournaments?.currency)}</span>
                            {l.sold_team && <span className="text-slate-500"> · {l.sold_team.name}</span>}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                  {regs
                    .filter((r) => squads.get(r.tournament_id)?.acquired_via === "direct")
                    .map((r) => {
                      const sq = squads.get(r.tournament_id)!;
                      return (
                        <li key={`direct-${r.tournament_id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                          <p className="font-medium">{r.tournaments!.name}</p>
                          <p className="text-sm text-slate-600">
                            Direct signing{sq.teams && ` · ${sq.teams.name}`} · {formatMoney(sq.price, r.tournaments!.currency)}
                          </p>
                        </li>
                      );
                    })}
                </ul>
              )}
            </CardBody>
          </Card>

          <section aria-labelledby="highlights">
            <SectionTitle title={<span id="highlights">Highlights</span>} />
            {videos.length === 0 ? (
              <EmptyState
                title="No highlights to show"
                description={isOwner ? "Upload highlights from your passport." : "This player has no highlights visible to you."}
                icon={<Clapperboard />}
                action={isOwner ? <LinkButton href="/passport/highlights" size="sm">Add highlights</LinkButton> : undefined}
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {videos.map((v) => (
                  <Card key={v.id} className="overflow-hidden">
                    <VideoEmbed video={v} signedUrl={videoUrls.get(v.id)} />
                    <CardBody className="space-y-1 pt-4">
                      <p className="font-semibold text-slate-900">{v.title}</p>
                      {v.description && <p className="text-sm text-slate-600">{v.description}</p>}
                    </CardBody>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardHeader title="Share this passport" icon={<QrCode />} />
            <CardBody>
              <QrShareCard playerCode={player.player_code} playerName={player.full_name} />
            </CardBody>
          </Card>
          <Card>
            <CardBody className="text-sm text-slate-600">
              <p className="flex items-center gap-2">
                <CalendarDays className="size-4 text-slate-400" aria-hidden />
                <span className="font-medium text-slate-900">Passport created</span> {formatDate(player.created_at)}
              </p>
              <p className="mt-3 text-xs leading-relaxed">
                Statistics are submitted by authorised scorers and verified by tournament administrators. Achievements are awarded
                automatically from verified data.
              </p>
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  );
}
