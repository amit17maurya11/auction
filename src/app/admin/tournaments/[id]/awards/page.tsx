import { requireTournamentAdmin } from "@/lib/auth";
import { getTournamentTeams } from "@/lib/admin/data";
import type { AwardType, Certificate, Player, PlayerAchievement, TournamentAward } from "@/lib/types";
import { AWARD_TYPES, formatDate } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Pagination, parsePage } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { awardSpecial, issueParticipation, removeAward, revokeAchievement, revokeCertificate, setAward } from "./actions";

const CERT_PAGE = 25;
type P = Pick<Player, "id" | "full_name" | "player_code">;

export default async function AwardsAdmin({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> }) {
  const { id } = await params;
  const page = parsePage((await searchParams).page);
  const { supabase, tournament: t } = await requireTournamentAdmin(id);
  const [teams, { data: awardsData }, { data: squadData }, { data: regData }, { data: certData, count: certCount }, { data: specialData }] = await Promise.all([
    getTournamentTeams(t.id),
    supabase.from("tournament_awards").select("*").eq("tournament_id", t.id),
    supabase.from("squad_players").select("team_id, players(id, full_name, player_code)").eq("tournament_id", t.id),
    supabase.from("registrations").select("players(id, full_name, player_code)").eq("tournament_id", t.id).eq("status", "approved"),
    supabase
      .from("certificates")
      .select("*", { count: "exact" })
      .eq("tournament_id", t.id)
      .order("created_at", { ascending: false })
      .range((page - 1) * CERT_PAGE, page * CERT_PAGE - 1),
    supabase.from("player_achievements").select("*").eq("tournament_id", t.id).eq("achievement_code", "special_recognition"),
  ]);
  const awards = new Map(((awardsData as TournamentAward[]) ?? []).map((a) => [a.award_type, a]));
  const squadPlayers = ((squadData as unknown as { team_id: string; players: P }[]) ?? []).map((r) => r.players).sort((a, b) => a.full_name.localeCompare(b.full_name));
  const approved = ((regData as unknown as { players: P }[]) ?? []).map((r) => r.players).sort((a, b) => a.full_name.localeCompare(b.full_name));
  const nameOf = new Map([...approved, ...squadPlayers].map((p) => [p.id, p.full_name]));
  const teamName = new Map(teams.map((tm) => [tm.id, tm.name]));
  const certs = (certData as Certificate[]) ?? [];
  const specials = (specialData as PlayerAchievement[]) ?? [];
  const H = () => <input type="hidden" name="tournament_id" value={t.id} />;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Tournament awards" description="Setting an award grants the matching achievement badge and certificate. Reassigning revokes them from the previous holder." />
        <CardBody className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {(Object.keys(AWARD_TYPES) as AwardType[]).map((type) => {
            const current = awards.get(type);
            const isTeam = type === "winner" || type === "runner_up";
            const holder = current ? (isTeam ? teamName.get(current.team_id ?? "") : nameOf.get(current.player_id ?? "")) : null;
            return (
              <div key={type} className="rounded-lg border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <p className="font-semibold">{AWARD_TYPES[type]}</p>
                  {holder && <Badge tone="green">{holder}</Badge>}
                </div>
                <ActionForm action={setAward} className="space-y-2">
                  <H />
                  <input type="hidden" name="award_type" value={type} />
                  <Select name="target" defaultValue={(isTeam ? current?.team_id : current?.player_id) ?? ""} required aria-label="Recipient">
                    <option value="" disabled>
                      {isTeam ? "Choose team" : "Choose squad player"}
                    </option>
                    {isTeam
                      ? teams.map((tm) => (
                          <option key={tm.id} value={tm.id}>
                            {tm.name}
                          </option>
                        ))
                      : squadPlayers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.full_name} ({p.player_code})
                          </option>
                        ))}
                  </Select>
                  <Input name="citation" defaultValue={current?.citation ?? ""} placeholder="Citation (optional)" maxLength={200} />
                  <SubmitButton size="sm">{current ? "Update" : "Award"}</SubmitButton>
                </ActionForm>
                {current && (
                  <ActionForm action={removeAward} confirm={`Remove the ${AWARD_TYPES[type]} award?`} className="mt-2">
                    <H />
                    <input type="hidden" name="award_type" value={type} />
                    <SubmitButton size="sm" variant="ghost" className="text-red-600">
                      Remove award
                    </SubmitButton>
                  </ActionForm>
                )}
              </div>
            );
          })}
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Special Recognition" description="A manual badge for spirit, leadership or other contributions." />
          <CardBody className="space-y-4">
            <ActionForm action={awardSpecial} className="space-y-2" resetOnSuccess>
              <H />
              <Field label="Player">
                <Select name="player_id" required defaultValue="">
                  <option value="" disabled>
                    Choose approved player
                  </option>
                  {approved.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.player_code})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Note">
                <Input name="note" required minLength={3} maxLength={300} placeholder="For outstanding sportsmanship" />
              </Field>
              <SubmitButton size="sm">Award recognition</SubmitButton>
            </ActionForm>
            {specials.length > 0 && (
              <ul className="divide-y divide-slate-100 text-sm">
                {specials.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                    <span>
                      {nameOf.get(a.player_id) ?? "Player"} <span className="text-xs text-slate-500">· {a.note}</span>
                    </span>
                    <ActionForm action={revokeAchievement} confirm="Revoke this recognition?" hideMessages>
                      <H />
                      <input type="hidden" name="achievement_id" value={a.id} />
                      <SubmitButton size="sm" variant="ghost" className="text-red-600">
                        Revoke
                      </SubmitButton>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Participation certificates" description="Issue a participation certificate to every squad player. Safe to run again — only missing ones are issued." />
          <CardBody>
            <ActionForm action={issueParticipation} confirm={`Issue participation certificates to ${squadPlayers.length} squad players?`}>
              <H />
              <SubmitButton size="sm" disabled={squadPlayers.length === 0}>
                Issue participation certificates
              </SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title={`Issued certificates (${certCount ?? 0})`} />
        {certs.length === 0 ? (
          <CardBody className="text-sm text-slate-500">No certificates issued yet.</CardBody>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">Number</th>
                  <th className="px-4 py-2">Player</th>
                  <th className="px-4 py-2">Award</th>
                  <th className="px-4 py-2">Issued</th>
                  <th className="px-4 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {certs.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2 font-mono text-xs">
                      <a href={`/verify/${c.certificate_no}`} target="_blank" className="hover:underline">
                        {c.certificate_no}
                      </a>
                    </td>
                    <td className="px-4 py-2">{c.player_name}</td>
                    <td className="px-4 py-2">{c.award_title}</td>
                    <td className="px-4 py-2">{formatDate(c.issued_on)}</td>
                    <td className="px-4 py-2">
                      {c.revoked ? (
                        <Badge tone="red" title={c.revoked_reason ?? undefined}>
                          Revoked
                        </Badge>
                      ) : (
                        <details>
                          <summary className="cursor-pointer text-xs text-emerald-700">Valid · revoke</summary>
                          <ActionForm action={revokeCertificate} className="mt-2 flex gap-2" confirm="Revoke this certificate?">
                            <H />
                            <input type="hidden" name="certificate_id" value={c.id} />
                            <Input name="reason" placeholder="Reason" required minLength={3} className="h-8" />
                            <SubmitButton size="sm" variant="danger">
                              Revoke
                            </SubmitButton>
                          </ActionForm>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-5 pb-4">
          <Pagination page={page} pageSize={CERT_PAGE} total={certCount ?? 0} basePath={`/admin/tournaments/${t.id}/awards`} />
        </div>
      </Card>
    </div>
  );
}
