import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireTeamMember } from "@/lib/auth";
import { loadAuctionHistory, loadPool, loadShortlist } from "@/lib/team/data";
import { fetchCareerStatsMap, signedVideoUrl } from "@/lib/queries";
import { comparablePlayers, playerRating } from "@/lib/team/squad-analysis";
import type { Achievement, Player, PlayerAchievement, PlayerVideo, TournamentStats } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, bestBowling, fmtNum, formatDate, formatMoney, oversFromBalls } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Avatar } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { RoleBadge, VerifiedBadge } from "@/components/player/role-badge";
import { CareerStatsGrid } from "@/components/player/career-stats-grid";
import { VideoEmbed } from "@/components/player/video-embed";
import { ShortlistButtons } from "@/components/team/shortlist-buttons";
import { savePlayerNote } from "../../actions";
import { Award, BarChart3, Columns3, ExternalLink, Gavel, History, NotebookPen, Users, Video } from "lucide-react";
import { SectionTitle } from "@/components/ui/misc";

type MatchLog = {
  match_id: string;
  match_date: string;
  runs: number;
  balls_faced: number;
  is_out: boolean;
  batted: boolean;
  wickets: number;
  runs_conceded: number;
  balls_bowled: number;
  catches: number;
  is_player_of_match: boolean;
};

export default async function ScoutPlayerPage({ params }: { params: Promise<{ teamId: string; playerId: string }> }) {
  const { teamId, playerId } = await params;
  if (!z.string().uuid().safeParse(playerId).success) notFound();
  const { supabase, team, tournament } = await requireTeamMember(teamId);
  const { data: player } = await supabase.from("players").select("*").eq("id", playerId).maybeSingle<Player>();
  if (!player) notFound();

  const [career, { data: tStats }, { data: log }, history, { data: achData }, { data: achCatalog }, { data: vids }, shortlist, pool] =
    await Promise.all([
      fetchCareerStatsMap(supabase, [player.id]),
      supabase.from("player_tournament_stats").select("*").eq("player_id", player.id),
      supabase
        .from("verified_match_stats")
        .select("match_id, match_date, runs, balls_faced, is_out, batted, wickets, runs_conceded, balls_bowled, catches, is_player_of_match")
        .eq("player_id", player.id)
        .order("match_date", { ascending: false })
        .limit(10),
      loadAuctionHistory(supabase, [player.id]),
      supabase.from("player_achievements").select("*").eq("player_id", player.id).order("awarded_at", { ascending: false }),
      supabase.from("achievements").select("*"),
      supabase.from("player_videos").select("*").eq("player_id", player.id).eq("status", "approved").order("created_at", { ascending: false }),
      loadShortlist(supabase, team.id),
      loadPool(supabase, tournament),
    ]);
  const stats = career.get(player.id);
  const tournamentStats = (tStats as TournamentStats[]) ?? [];
  const tIds = Array.from(new Set(tournamentStats.map((t) => t.tournament_id)));
  const { data: tNames } = tIds.length
    ? await supabase.from("tournaments").select("id, name, slug").in("id", tIds)
    : { data: [] as { id: string; name: string; slug: string }[] };
  const tMap = new Map(((tNames as { id: string; name: string; slug: string }[]) ?? []).map((t) => [t.id, t]));
  const catalog = new Map(((achCatalog as Achievement[]) ?? []).map((a) => [a.code, a]));
  const videos = (vids as PlayerVideo[]) ?? [];
  const urls = new Map<string, string | null>();
  await Promise.all(
    videos.filter((v) => v.source === "upload" && v.storage_path).map(async (v) => urls.set(v.id, await signedVideoUrl(supabase, v.storage_path!))),
  );
  const entry = shortlist.find((s) => s.player_id === player.id);
  const inPool = pool.find((p) => p.id === player.id);
  const similar = inPool ? comparablePlayers(inPool, pool, 3) : [];
  const rating = playerRating(stats, player.playing_role);

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <div className="surface-stadium pitch-stripes h-16 sm:h-20" aria-hidden />
        <CardBody className="-mt-12 flex flex-wrap items-end gap-4 sm:-mt-14">
          <Avatar src={player.photo_url} name={player.full_name} size={96} className="ring-4" />
          <div className="min-w-0 flex-1 pt-12 sm:pt-14">
            <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-slate-900">{player.full_name}</h2>
            <p className="font-mono text-[11px] tracking-wide text-slate-500">{player.player_code}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <RoleBadge role={player.playing_role} />
              <VerifiedBadge verified={player.is_verified} />
              {rating !== null && (
                <Badge tone="gold">
                  <BarChart3 aria-hidden /> Rating {rating.toFixed(0)}
                </Badge>
              )}
              {inPool ? (
                <Badge tone="green">Available · base {formatMoney(inPool.base_price, tournament.currency)}</Badge>
              ) : (
                <Badge tone="slate">Not in the available pool</Badge>
              )}
            </div>
            <p className="mt-2 text-sm text-slate-600">
              {BATTING_STYLES[player.batting_style]}
              {player.bowling_style !== "none" && ` · ${BOWLING_STYLES[player.bowling_style]}`}
              {player.city && ` · ${player.city}`}
            </p>
            {player.bio && <p className="mt-2 max-w-2xl text-sm text-slate-700">{player.bio}</p>}
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
            {inPool && (
              <ShortlistButtons teamId={team.id} playerId={player.id} shortlisted={Boolean(entry)} desired={Boolean(entry?.in_desired_squad)} />
            )}
            <LinkButton href={`/players/${player.player_code}`} size="sm" variant="ghost">
              <ExternalLink aria-hidden /> Public passport
            </LinkButton>
          </div>
        </CardBody>
      </Card>

      <section>
        <SectionTitle title="Verified career statistics" />
        <CareerStatsGrid stats={stats} />
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Tournament history" icon={<History />} />
            {tournamentStats.length === 0 ? (
              <CardBody>
                <p className="text-sm text-slate-500">No verified tournament statistics yet.</p>
              </CardBody>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/70 text-left text-[11px] uppercase tracking-wider text-slate-500 [&_th]:font-semibold">
                    <tr>
                      <th className="px-5 py-2 font-medium">Tournament</th>
                      <th className="px-2 py-2 text-right font-medium">M</th>
                      <th className="px-2 py-2 text-right font-medium">Runs</th>
                      <th className="px-2 py-2 text-right font-medium">SR</th>
                      <th className="px-2 py-2 text-right font-medium">Wkts</th>
                      <th className="px-2 py-2 text-right font-medium">Econ</th>
                      <th className="px-5 py-2 text-right font-medium">BB</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tournamentStats.map((t) => (
                      <tr key={t.tournament_id}>
                        <td className="px-5 py-2">
                          {tMap.get(t.tournament_id) ? (
                            <Link href={`/tournaments/${tMap.get(t.tournament_id)!.slug}`} className="hover:text-brand-700">
                              {tMap.get(t.tournament_id)!.name}
                            </Link>
                          ) : (
                            "Tournament"
                          )}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{t.matches}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{t.runs}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{fmtNum(t.strike_rate, 1)}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{t.wickets}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{fmtNum(t.economy)}</td>
                        <td className="px-5 py-2 text-right tabular-nums">{bestBowling(t.best_bowling_wickets, t.best_bowling_runs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Recent verified matches" icon={<BarChart3 />} />
            {((log as MatchLog[]) ?? []).length === 0 ? (
              <CardBody>
                <p className="text-sm text-slate-500">No verified matches yet.</p>
              </CardBody>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {((log as MatchLog[]) ?? []).map((m) => (
                  <li key={m.match_id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2">
                    <span className="text-slate-500">{formatDate(m.match_date)}</span>
                    <span className="tabular-nums">
                      {m.batted ? `${m.runs}${m.is_out ? "" : "*"} (${m.balls_faced})` : "DNB"}
                      {m.balls_bowled > 0 && ` · ${m.wickets}/${m.runs_conceded} (${oversFromBalls(m.balls_bowled)})`}
                      {m.catches > 0 && ` · ${m.catches} ct`}
                      {m.is_player_of_match && " · ⭐ POTM"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Highlight videos" description="Approved highlights visible to teams in this player's tournaments" icon={<Video />} />
            <CardBody>
              {videos.length === 0 ? (
                <p className="text-sm text-slate-500">No approved highlights.</p>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {videos.map((v) => (
                    <div key={v.id}>
                      <VideoEmbed video={v} signedUrl={urls.get(v.id)} />
                      <p className="mt-1.5 text-sm font-medium">{v.title}</p>
                      {v.description && <p className="text-xs text-slate-500">{v.description}</p>}
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Private scouting note" description="Visible only to your team" icon={<NotebookPen />} />
            <CardBody>
              <ActionForm action={savePlayerNote}>
                <input type="hidden" name="team_id" value={team.id} />
                <input type="hidden" name="player_id" value={player.id} />
                <Textarea name="note" defaultValue={entry?.note ?? ""} maxLength={2000} aria-label="Private note" />
                <SubmitButton size="sm" className="mt-2" disabled={!inPool && !entry}>
                  Save note
                </SubmitButton>
                {!inPool && !entry && <p className="mt-1 text-xs text-slate-500">Notes can be added for players in this tournament&apos;s pool.</p>}
              </ActionForm>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Auction history" icon={<Gavel />} />
            <CardBody>
              {history.length === 0 ? (
                <p className="text-sm text-slate-500">No auction history yet.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {history.map((h) => (
                    <li key={h.id} className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{h.tournament?.name}</span>
                        <span className="text-xs text-slate-500">
                          {h.status === "sold" ? `to ${h.sold_team?.name ?? "a team"}` : "Unsold"} · base {formatMoney(h.base_price, h.tournament?.currency)}
                        </span>
                      </span>
                      <span className="text-right">
                        <StatusBadge status={h.status} />
                        {h.sold_price !== null && <span className="block text-xs font-semibold tabular-nums">{formatMoney(h.sold_price, h.tournament?.currency)}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Achievements" icon={<Award />} />
            <CardBody>
              {((achData as PlayerAchievement[]) ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">No achievements yet.</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {((achData as PlayerAchievement[]) ?? []).map((a) => {
                    const def = catalog.get(a.achievement_code);
                    return (
                      <li key={a.id}>
                        <Badge tone="gold" title={def?.description}>
                          <Award aria-hidden /> {def?.name ?? a.achievement_code}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardBody>
          </Card>

          {similar.length > 0 && (
            <Card>
              <CardHeader title="Comparable available players" description="Similar verified statistics" icon={<Users />} />
              <ul className="divide-y divide-slate-100">
                {similar.map((p) => (
                  <li key={p.id}>
                    <Link href={`/teams/${team.id}/players/${p.id}`} className="flex min-h-11 items-center justify-between gap-2 px-5 py-2.5 text-sm transition-colors hover:bg-slate-50">
                      <span className="truncate font-medium text-slate-900">{p.full_name}</span>
                      <span className="text-xs font-medium tabular-nums text-slate-600">{formatMoney(p.base_price, tournament.currency)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <CardBody className="pt-0">
                <LinkButton
                  href={`/teams/${team.id}/compare?ids=${[player.id, ...similar.map((s) => s.id)].join(",")}`}
                  size="sm"
                  variant="outline"
                  className="mt-3 w-full"
                >
                  <Columns3 aria-hidden /> Compare these players
                </LinkButton>
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
