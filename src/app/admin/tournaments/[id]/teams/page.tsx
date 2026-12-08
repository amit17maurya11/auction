import Link from "next/link";
import { requireTournamentAdmin } from "@/lib/auth";
import { getTeamPurses } from "@/lib/admin/data";
import type { Player, Profile, SquadPlayer, Team } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { ChevronDown, ExternalLink, Pencil, Plus, Shield, Trash2, UserRound, Users } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { PageIntro } from "@/components/admin/page-intro";
import { Field, Input } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ImageUpload } from "@/components/admin/image-upload";
import { TeamLogo } from "@/components/tournament/team-logo";
import { deleteTeam, releasePlayer, saveTeam } from "./actions";

export default async function TeamsAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, tournament: t } = await requireTournamentAdmin(id);
  const [{ data: teamData }, purses, { data: squadData }] = await Promise.all([
    supabase.from("teams").select("*").eq("tournament_id", t.id).order("name"),
    getTeamPurses(t.id),
    supabase.from("squad_players").select("*, players(full_name, player_code)").eq("tournament_id", t.id).order("created_at"),
  ]);
  const teams = (teamData as Team[]) ?? [];
  const ownerIds = teams.map((tm) => tm.owner_id).filter(Boolean) as string[];
  const { data: owners } = ownerIds.length ? await supabase.from("profiles").select("id, email, full_name").in("id", ownerIds) : { data: [] };
  const ownerBy = new Map(((owners as Pick<Profile, "id" | "email" | "full_name">[]) ?? []).map((o) => [o.id, o]));
  const squads = ((squadData as unknown as (SquadPlayer & { players: Pick<Player, "full_name" | "player_code"> })[]) ?? []).reduce<
    Record<string, (SquadPlayer & { players: Pick<Player, "full_name" | "player_code"> })[]>
  >((acc, s) => ((acc[s.team_id] ??= []).push(s), acc), {});

  const withOwner = teams.filter((tm) => tm.owner_id).length;

  return (
    <div>
      <PageIntro icon={<Shield />}>
        Create each team and type the <strong>owner&apos;s email</strong> — owners must sign up on this website first. Owners then plan their squad and bid in the auction from
        their phone. You need at least <strong>2 teams with owners</strong> before the auction.
      </PageIntro>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {teams.length > 0 && (
            <p className="text-sm text-slate-600">
              <strong className="text-slate-900">{teams.length}</strong> team{teams.length === 1 ? "" : "s"} · <strong className="text-slate-900">{withOwner}</strong> with an owner
            </p>
          )}
          {teams.length === 0 && (
            <EmptyState icon={<Shield />} title="No teams yet" description="Use the form on the right to create your first team. Add the owner's email so they can bid in the auction." />
          )}
          {teams.map((tm) => {
            const p = purses.get(tm.id) ?? { spent: 0, count: 0 };
            const owner = tm.owner_id ? ownerBy.get(tm.owner_id) : null;
            const left = tm.budget - p.spent;
            const pct = tm.budget > 0 ? Math.max(0, Math.min(100, (p.spent / tm.budget) * 100)) : 0;
            const squad = squads[tm.id] ?? [];
            return (
              <Card key={tm.id} className="overflow-hidden">
                <div className="h-1.5" style={{ background: tm.primary_color || "#16a34a" }} aria-hidden />
                <div className="flex flex-wrap items-start gap-4 p-4 sm:p-5">
                  <TeamLogo name={tm.short_name || tm.name} color={tm.primary_color} logo={tm.logo_url} size={52} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-2xl font-bold leading-tight tracking-tight text-slate-900">{tm.name}</h3>
                      {tm.short_name && <Badge tone="slate">{tm.short_name}</Badge>}
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-sm">
                      <UserRound className="size-4 text-slate-400" aria-hidden />
                      {owner ? (
                        <span className="text-slate-700">
                          {owner.full_name || owner.email} <span className="text-slate-400">· {owner.email}</span>
                        </span>
                      ) : (
                        <span className="font-medium text-amber-700">No owner yet — edit the team and add the owner&apos;s email</span>
                      )}
                    </p>
                  </div>
                  <Link href={`/tournaments/${t.slug}/teams/${tm.slug}`} className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800" target="_blank">
                    Public page <ExternalLink className="size-3.5" aria-hidden />
                  </Link>
                </div>
                <div className="grid grid-cols-3 divide-x divide-slate-100 border-y border-slate-100 bg-slate-50/60 text-center">
                  <div className="px-3 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Players</p>
                    <p className="font-display text-xl font-bold tabular-nums text-slate-900">
                      {p.count}
                      <span className="text-sm font-medium text-slate-400">/{t.max_squad_size}</span>
                    </p>
                  </div>
                  <div className="px-3 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Spent</p>
                    <p className="font-display text-xl font-bold tabular-nums text-slate-900">{formatMoney(p.spent, t.currency)}</p>
                  </div>
                  <div className="px-3 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Left</p>
                    <p className="font-display text-xl font-bold tabular-nums text-brand-800">{formatMoney(left, t.currency)}</p>
                  </div>
                </div>
                <div className="h-1 bg-slate-100" aria-hidden>
                  <div className="h-full bg-brand-600" style={{ width: `${pct}%` }} />
                </div>
                <details className="group border-b border-slate-100 last:border-b-0">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 sm:px-5 [&::-webkit-details-marker]:hidden">
                    <span className="inline-flex items-center gap-2">
                      <Pencil className="size-4 text-slate-500" aria-hidden /> Edit team
                    </span>
                    <ChevronDown className="size-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="border-t border-slate-100 p-4 sm:p-5">
                    <TeamForm t={t.id} team={tm} ownerEmail={owner?.email ?? ""} />
                    <ActionForm action={deleteTeam} confirm={`Delete ${tm.name}? This cannot be undone.`} className="mt-5 border-t border-slate-100 pt-4">
                      <input type="hidden" name="tournament_id" value={t.id} />
                      <input type="hidden" name="team_id" value={tm.id} />
                      <SubmitButton variant="ghost" size="sm" className="text-red-600 hover:bg-red-50">
                        <Trash2 aria-hidden /> Delete team
                      </SubmitButton>
                    </ActionForm>
                  </div>
                </details>
                {squad.length > 0 && (
                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 sm:px-5 [&::-webkit-details-marker]:hidden">
                      <span className="inline-flex items-center gap-2">
                        <Users className="size-4 text-slate-500" aria-hidden /> Squad ({squad.length})
                      </span>
                      <ChevronDown className="size-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <ul className="divide-y divide-slate-100 border-t border-slate-100">
                      {squad.map((sp) => (
                        <li key={sp.id} className="flex items-center justify-between gap-2 px-4 py-2 sm:px-5">
                          <span className="min-w-0 text-sm">
                            <span className="font-medium text-slate-900">{sp.players.full_name}</span>{" "}
                            <span className="text-xs text-slate-500">
                              · {formatMoney(sp.price, t.currency)} · {sp.acquired_via === "auction" ? "auction" : "direct signing"}
                            </span>
                          </span>
                          <ActionForm action={releasePlayer} confirm={`Release ${sp.players.full_name}? Their purchase price is refunded to the purse.`} hideMessages>
                            <input type="hidden" name="tournament_id" value={t.id} />
                            <input type="hidden" name="squad_id" value={sp.id} />
                            <SubmitButton variant="ghost" size="sm" className="text-red-600 hover:bg-red-50">
                              Release
                            </SubmitButton>
                          </ActionForm>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </Card>
            );
          })}
        </div>
        <Card className="h-fit lg:sticky lg:top-20">
          <CardHeader icon={<Plus />} title="Add a team" description="You can edit everything later." />
          <CardBody>
            <TeamForm t={t.id} defaultBudget={t.team_budget} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function TeamForm({ t, team, ownerEmail, defaultBudget }: { t: string; team?: Team; ownerEmail?: string; defaultBudget?: number }) {
  return (
    <ActionForm action={saveTeam} className="space-y-3" resetOnSuccess={!team}>
      <input type="hidden" name="tournament_id" value={t} />
      {team && <input type="hidden" name="team_id" value={team.id} />}
      <Field label="Team name">
        <Input name="name" defaultValue={team?.name} required minLength={2} maxLength={60} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Short name">
          <Input name="short_name" defaultValue={team?.short_name ?? ""} maxLength={6} placeholder="RHK" />
        </Field>
        <Field label="Colour">
          <Input name="primary_color" type="color" defaultValue={team?.primary_color ?? "#0f766e"} className="cursor-pointer p-1" />
        </Field>
      </div>
      <Field label="Short link name (optional)" hint="Leave empty to make it from the team name. Small letters, numbers and dashes.">
        <Input name="slug" defaultValue={team?.slug ?? ""} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={60} autoCapitalize="none" spellCheck={false} />
      </Field>
      <Field label="Purse (money this team can spend)">
        <Input name="budget" type="number" min={1} defaultValue={team?.budget ?? defaultBudget} required />
      </Field>
      <Field label="Owner email" hint="The owner must already have an account. They'll get access to the team tools.">
        <Input name="owner_email" type="email" defaultValue={ownerEmail} />
      </Field>
      <ImageUpload bucket="tournament-assets" pathPrefix={t} name="logo_url" defaultUrl={team?.logo_url} label="Logo" aspect="aspect-square max-w-32" />
      <SubmitButton className="w-full sm:w-auto">{team ? "Save team" : "Create team"}</SubmitButton>
    </ActionForm>
  );
}
