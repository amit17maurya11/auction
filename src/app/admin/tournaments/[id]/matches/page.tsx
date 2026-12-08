import { requireTournamentAdmin } from "@/lib/auth";
import { getTournamentTeams } from "@/lib/admin/data";
import type { Match, Team } from "@/lib/types";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import { Field, Input, Select } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { MatchCard } from "@/components/tournament/match-card";
import { deleteFixture, saveFixture } from "./actions";

function toLocalIST(iso: string) {
  return new Date(new Date(iso).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 16);
}

export default async function MatchesAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, tournament: t, isAdmin } = await requireTournamentAdmin(id, { allowScorer: true });
  const [teams, { data }] = await Promise.all([
    getTournamentTeams(t.id),
    supabase.from("matches").select("*").eq("tournament_id", t.id).order("scheduled_at"),
  ]);
  const matches = (data as Match[]) ?? [];
  const teamMap = new Map(teams.map((tm) => [tm.id, tm]));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        {matches.length === 0 && <EmptyState title="No fixtures yet" description={isAdmin ? "Create the match schedule." : "Fixtures created by admins will appear here."} />}
        {matches.map((m) => (
          <div key={m.id} className="space-y-2">
            <MatchCard match={m} teams={teamMap} slug={t.slug} adminHref={`/admin/tournaments/${t.id}/matches/${m.id}`} />
            <div className="flex flex-wrap items-center gap-2 px-1 text-xs">
              {m.stats_verified ? <Badge tone="green">Stats verified</Badge> : <Badge tone="amber">Stats not verified</Badge>}
              {isAdmin && (
                <details className="w-full">
                  <summary className="cursor-pointer text-slate-600">Edit fixture</summary>
                  <div className="mt-2 rounded-lg border border-slate-200 bg-white p-4">
                    <FixtureForm t={t.id} teams={teams} match={m} />
                    {!m.stats_verified && (
                      <ActionForm action={deleteFixture} confirm="Delete this fixture and any entered statistics?" className="mt-3">
                        <input type="hidden" name="tournament_id" value={t.id} />
                        <input type="hidden" name="match_id" value={m.id} />
                        <SubmitButton size="sm" variant="ghost" className="text-red-600">
                          Delete fixture
                        </SubmitButton>
                      </ActionForm>
                    )}
                  </div>
                </details>
              )}
            </div>
          </div>
        ))}
      </div>
      {isAdmin && (
        <Card className="h-fit">
          <CardHeader title="New fixture" />
          <CardBody>
            {teams.length < 2 ? <p className="text-sm text-slate-500">Create at least two teams first.</p> : <FixtureForm t={t.id} teams={teams} />}
          </CardBody>
        </Card>
      )}
    </div>
  );
}

function FixtureForm({ t, teams, match }: { t: string; teams: Team[]; match?: Match }) {
  return (
    <ActionForm action={saveFixture} className="space-y-3" resetOnSuccess={!match}>
      <input type="hidden" name="tournament_id" value={t} />
      {match && <input type="hidden" name="match_id" value={match.id} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Team A">
          <Select name="team_a_id" defaultValue={match?.team_a_id ?? ""} required>
            <option value="" disabled>
              Select
            </option>
            {teams.map((tm) => (
              <option key={tm.id} value={tm.id}>
                {tm.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Team B">
          <Select name="team_b_id" defaultValue={match?.team_b_id ?? ""} required>
            <option value="" disabled>
              Select
            </option>
            {teams.map((tm) => (
              <option key={tm.id} value={tm.id}>
                {tm.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Date & time (IST)">
        <Input name="scheduled_at" type="datetime-local" defaultValue={match ? toLocalIST(match.scheduled_at) : ""} required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stage">
          <Input name="stage" defaultValue={match?.stage ?? "League"} maxLength={40} list="stages" />
        </Field>
        <Field label="Match #">
          <Input name="match_no" type="number" min={1} defaultValue={match?.match_no ?? ""} />
        </Field>
      </div>
      <datalist id="stages">
        <option value="League" />
        <option value="Quarter-final" />
        <option value="Semi-final" />
        <option value="Final" />
      </datalist>
      <Field label="Venue">
        <Input name="venue" defaultValue={match?.venue ?? ""} maxLength={120} />
      </Field>
      <SubmitButton size="sm">{match ? "Save fixture" : "Create fixture"}</SubmitButton>
    </ActionForm>
  );
}
