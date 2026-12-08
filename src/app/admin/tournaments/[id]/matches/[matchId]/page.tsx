import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTournamentAdmin } from "@/lib/auth";
import { getTournamentTeams } from "@/lib/admin/data";
import type { Match, Player, PlayerMatchStat, Team } from "@/lib/types";
import { formatDateTime, MATCH_STATUS, oversFromBalls } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Options, Select } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { RealtimeRefresh } from "@/components/tournament/realtime-refresh";
import { saveTeamStats, setVerified, updateLiveScore } from "./actions";

type SquadP = Pick<Player, "id" | "full_name" | "player_code" | "playing_role">;

export default async function ScorecardPage({ params }: { params: Promise<{ id: string; matchId: string }> }) {
  const { id, matchId } = await params;
  const { supabase, tournament: t, isAdmin } = await requireTournamentAdmin(id, { allowScorer: true });
  const { data: m } = await supabase.from("matches").select("*").eq("id", matchId).eq("tournament_id", t.id).maybeSingle<Match>();
  if (!m) notFound();
  const teams = await getTournamentTeams(t.id);
  const teamA = teams.find((x) => x.id === m.team_a_id)!;
  const teamB = teams.find((x) => x.id === m.team_b_id)!;
  const [{ data: squadData }, { data: statData }] = await Promise.all([
    supabase.from("squad_players").select("team_id, players(id, full_name, player_code, playing_role)").in("team_id", [m.team_a_id, m.team_b_id]),
    supabase.from("player_match_stats").select("*").eq("match_id", m.id),
  ]);
  const squads = ((squadData as unknown as { team_id: string; players: SquadP }[]) ?? []).reduce<Record<string, SquadP[]>>(
    (acc, r) => ((acc[r.team_id] ??= []).push(r.players), acc),
    {},
  );
  const stats = new Map(((statData as PlayerMatchStat[]) ?? []).map((s) => [s.player_id, s]));
  const locked = m.stats_verified;
  const H = () => (
    <>
      <input type="hidden" name="tournament_id" value={t.id} />
      <input type="hidden" name="match_id" value={m.id} />
    </>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/admin/tournaments/${t.id}/matches`} className="text-sm text-slate-500 hover:underline">
            ← All matches
          </Link>
          <h2 className="mt-1 text-xl font-bold">
            {teamA?.name} vs {teamB?.name}
          </h2>
          <p className="text-sm text-slate-500">
            {m.match_no ? `Match ${m.match_no} · ` : ""}
            {m.stage} · {formatDateTime(m.scheduled_at)}
            {m.venue && ` · ${m.venue}`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <RealtimeRefresh channel={`scorecard-${m.id}`} subscriptions={[{ table: "matches", filter: `id=eq.${m.id}` }]} label="Synced" />
          {locked ? <Badge tone="green">Stats verified</Badge> : <Badge tone="amber">Stats draft</Badge>}
        </div>
      </div>

      <Card>
        <CardHeader title="Live score & result" description="Updates appear instantly on the public matches page." />
        <CardBody>
          <ActionForm action={updateLiveScore} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <H />
            {locked && <input type="hidden" name="potm_locked" value="1" />}
            <Field label="Status">
              <Select name="status" defaultValue={m.status}>
                <Options map={MATCH_STATUS} />
              </Select>
            </Field>
            <Field label="Live note" hint="e.g. 'Hawks need 32 off 18'">
              <Input name="live_note" defaultValue={m.live_note ?? ""} maxLength={200} />
            </Field>
            <Field label={`${teamA?.name} score`}>
              <Input name="team_a_score" defaultValue={m.team_a_score ?? ""} placeholder="152/6 (20)" maxLength={40} />
            </Field>
            <Field label={`${teamB?.name} score`}>
              <Input name="team_b_score" defaultValue={m.team_b_score ?? ""} placeholder="148/9 (20)" maxLength={40} />
            </Field>
            <Field label="Winner">
              <Select name="winner_team_id" defaultValue={m.winner_team_id ?? ""}>
                <option value="">— No result yet —</option>
                <option value={teamA.id}>{teamA.name}</option>
                <option value={teamB.id}>{teamB.name}</option>
              </Select>
            </Field>
            <Field label="Player of the match" hint={locked ? "Unlock statistics to change." : undefined}>
              <Select name="player_of_match_id" defaultValue={m.player_of_match_id ?? ""} disabled={locked}>
                <option value="">— Not selected —</option>
                {[teamA, teamB].map((tm) => (
                  <optgroup key={tm.id} label={tm.name}>
                    {(squads[tm.id] ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label="Result summary" className="sm:col-span-2">
              <Input name="result_text" defaultValue={m.result_text ?? ""} placeholder="Red Hawks won by 4 runs" maxLength={200} />
            </Field>
            <div className="sm:col-span-2">
              <SubmitButton>Update match</SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>

      {locked && <Alert tone="success">Statistics are verified and count toward career records. {isAdmin ? "Unlock them to make corrections." : "Ask an admin to unlock them for corrections."}</Alert>}

      {[teamA, teamB].map((tm) => (
        <TeamStatsForm key={tm.id} team={tm} players={squads[tm.id] ?? []} stats={stats} locked={locked} tid={t.id} matchId={m.id} />
      ))}

      {isAdmin && (
        <Card>
          <CardHeader
            title="Verification"
            description="Verifying publishes statistics, updates career records and leaderboards, awards achievements and issues the Player of the Match certificate."
          />
          <CardBody>
            <ActionForm action={setVerified} confirm={locked ? "Unlock statistics? Automatic achievements for this match will be revoked until re-verified." : "Verify and publish these statistics?"}>
              <H />
              <input type="hidden" name="verified" value={locked ? "0" : "1"} />
              <SubmitButton variant={locked ? "outline" : "primary"} disabled={!locked && stats.size === 0}>
                {locked ? "Unlock for corrections" : "Verify & publish statistics"}
              </SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

const NUM = "h-8 w-14 rounded border border-slate-300 px-1.5 text-sm tabular-nums disabled:bg-slate-50";

function TeamStatsForm({
  team,
  players,
  stats,
  locked,
  tid,
  matchId,
}: {
  team: Team;
  players: SquadP[];
  stats: Map<string, PlayerMatchStat>;
  locked: boolean;
  tid: string;
  matchId: string;
}) {
  return (
    <Card>
      <CardHeader title={`${team.name} — player statistics`} description="Tick 'Played' for everyone in the XI. Overs use cricket notation (3.4 = 3 overs 4 balls)." />
      {players.length === 0 ? (
        <CardBody className="text-sm text-slate-500">This team has no squad players yet.</CardBody>
      ) : (
        <ActionForm action={saveTeamStats} className="pb-4">
          <input type="hidden" name="tournament_id" value={tid} />
          <input type="hidden" name="match_id" value={matchId} />
          <input type="hidden" name="team_id" value={team.id} />
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-left uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Player</th>
                  <th className="px-1 py-2">Played</th>
                  <th className="px-1 py-2">Bat</th>
                  <th className="px-1 py-2">R</th>
                  <th className="px-1 py-2">B</th>
                  <th className="px-1 py-2">4s</th>
                  <th className="px-1 py-2">6s</th>
                  <th className="px-1 py-2">Out</th>
                  <th className="px-1 py-2">Ov</th>
                  <th className="px-1 py-2">M</th>
                  <th className="px-1 py-2">RC</th>
                  <th className="px-1 py-2">W</th>
                  <th className="px-1 py-2">HT</th>
                  <th className="px-1 py-2">Ct</th>
                  <th className="px-1 py-2">St</th>
                  <th className="px-1 py-2">RO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {players.map((p) => {
                  const s = stats.get(p.id);
                  const n = (k: keyof PlayerMatchStat) => (
                    <td className="px-1 py-1.5">
                      <input name={`${p.id}.${k}`} type="number" min={0} defaultValue={s ? Number(s[k]) || "" : ""} className={NUM} disabled={locked} aria-label={`${p.full_name} ${k}`} />
                    </td>
                  );
                  const c = (k: string, checked: boolean) => (
                    <td className="px-1 py-1.5 text-center">
                      <input name={`${p.id}.${k}`} type="checkbox" defaultChecked={checked} disabled={locked} className="size-4" aria-label={`${p.full_name} ${k}`} />
                    </td>
                  );
                  return (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap px-3 py-1.5 font-medium">
                        <input type="hidden" name="player_id" value={p.id} />
                        <input type="hidden" name={`${p.id}.name`} value={p.full_name} />
                        {p.full_name}
                      </td>
                      {c("played", Boolean(s))}
                      {c("batted", s?.batted ?? false)}
                      {n("runs")}
                      {n("balls_faced")}
                      {n("fours")}
                      {n("sixes")}
                      {c("is_out", s?.is_out ?? false)}
                      <td className="px-1 py-1.5">
                        <input
                          name={`${p.id}.overs`}
                          defaultValue={s && s.balls_bowled ? oversFromBalls(s.balls_bowled) : ""}
                          className={NUM}
                          disabled={locked}
                          inputMode="decimal"
                          pattern="\d{1,2}(\.[0-5])?"
                          aria-label={`${p.full_name} overs`}
                        />
                      </td>
                      {n("maidens")}
                      {n("runs_conceded")}
                      {n("wickets")}
                      {n("hat_tricks")}
                      {n("catches")}
                      {n("stumpings")}
                      {n("run_outs")}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!locked && (
            <div className="px-5 pt-4">
              <SubmitButton size="sm">Save {team.name} statistics</SubmitButton>
            </div>
          )}
        </ActionForm>
      )}
    </Card>
  );
}
