import Link from "next/link";
import { requireTeamMember } from "@/lib/auth";
import { loadTeamAnalysis } from "@/lib/team/data";
import type { Profile, TeamRole } from "@/lib/types";
import { BATTING_STYLES, BOWLING_STYLES, formatDate, formatMoney } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { LinkButton } from "@/components/ui/button";
import { RoleBadge } from "@/components/player/role-badge";
import { BudgetCards } from "@/components/team/budget-cards";
import { RecommendationList, RoleGapTable } from "@/components/team/analysis-panel";
import { addMember, removeMember } from "./actions";
import { ExternalLink, Lightbulb, PieChart, UserPlus, Users, UsersRound } from "lucide-react";

type MemberRow = { user_id: string; role: TeamRole; created_at: string; profile: Pick<Profile, "full_name" | "email"> | null };

export default async function TeamHubPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const { supabase, team, tournament, teamRole, user } = await requireTeamMember(teamId);
  const [{ squad, analysis }, { data: membersData }] = await Promise.all([
    loadTeamAnalysis(supabase, team, tournament),
    supabase
      .from("team_members")
      .select("user_id, role, created_at, profile:profiles(full_name, email)")
      .eq("team_id", team.id)
      .order("created_at"),
  ]);
  const members = (membersData as unknown as MemberRow[]) ?? [];
  const isOwner = teamRole === "owner";
  const cur = tournament.currency;

  return (
    <div className="space-y-6">
      <BudgetCards
        analysis={analysis}
        budget={team.budget}
        currency={cur}
        minSquad={tournament.min_squad_size}
        maxSquad={tournament.max_squad_size}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title={`Current squad (${squad.length})`}
            description={`Squad size must be between ${tournament.min_squad_size} and ${tournament.max_squad_size}.`}
            icon={<UsersRound />}
            action={
              <LinkButton href={`/tournaments/${tournament.slug}/teams/${team.slug}`} variant="outline" size="sm">
                <ExternalLink aria-hidden /> Public team page
              </LinkButton>
            }
          />
          {squad.length === 0 ? (
            <CardBody>
              <EmptyState
                title="No players yet"
                description="Players you buy in the auction appear here. Prepare with the squad planner and shortlist."
                action={<LinkButton href={`/teams/${team.id}/planner`}>Open squad planner</LinkButton>}
              />
            </CardBody>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-left text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5 font-semibold">Player</th>
                    <th className="px-3 py-2.5 font-semibold">Role</th>
                    <th className="hidden px-3 py-2.5 font-semibold md:table-cell">Style</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Price</th>
                    <th className="hidden px-5 py-2.5 font-semibold sm:table-cell">Via</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {squad.map((s) => (
                    <tr key={s.id} className="transition-colors hover:bg-slate-50/60">
                      <td className="px-5 py-2.5">
                        <Link href={`/teams/${team.id}/players/${s.player.id}`} className="flex items-center gap-3 hover:text-brand-800">
                          <Avatar src={s.player.photo_url} name={s.player.full_name} size={36} />
                          <span className="font-semibold text-slate-900">{s.player.full_name}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <RoleBadge role={s.player.playing_role} />
                      </td>
                      <td className="hidden px-3 py-2.5 text-xs text-slate-600 md:table-cell">
                        {BATTING_STYLES[s.player.batting_style]}
                        {s.player.bowling_style !== "none" && ` · ${BOWLING_STYLES[s.player.bowling_style]}`}
                      </td>
                      <td className="px-3 py-2.5 text-right font-display text-base font-bold tabular-nums text-slate-900">{formatMoney(s.price, cur)}</td>
                      <td className="hidden px-5 py-2.5 text-xs text-slate-500 sm:table-cell">
                        {s.acquired_via === "auction" ? "Auction" : "Direct"} · {formatDate(s.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Role coverage" icon={<PieChart />} />
            <CardBody>
              <RoleGapTable analysis={analysis} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Quick insights" icon={<Lightbulb />} />
            <CardBody>
              <RecommendationList analysis={analysis} />
            </CardBody>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Team members"
          description="Owners and managers can bid. Analysts can plan, shortlist and use the assistant."
          icon={<Users />}
        />
        <ul className="divide-y divide-slate-100">
          {members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Avatar name={m.profile?.full_name || m.profile?.email || "Member"} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {m.profile?.full_name || "Team member"} {m.user_id === user.id && <span className="text-slate-400">(you)</span>}
                </p>
                <p className="truncate text-xs text-slate-500">{m.profile?.email}</p>
              </div>
              <Badge tone={m.role === "owner" ? "brand" : "slate"} className="capitalize">
                {m.role}
              </Badge>
              {m.role !== "owner" && (isOwner || m.user_id === user.id) && (
                <ActionForm action={removeMember} confirm={m.user_id === user.id ? "Leave this team?" : "Remove this member?"}>
                  <input type="hidden" name="team_id" value={team.id} />
                  <input type="hidden" name="user_id" value={m.user_id} />
                  <SubmitButton size="sm" variant="ghost">
                    {m.user_id === user.id ? "Leave" : "Remove"}
                  </SubmitButton>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
        {isOwner && (
          <CardBody className="rounded-b-2xl border-t border-slate-100 bg-slate-50/60">
            <ActionForm action={addMember} resetOnSuccess className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
              <input type="hidden" name="team_id" value={team.id} />
              <Field label="Add member by email" htmlFor="member-email">
                <Input id="member-email" name="email" type="email" placeholder="name@example.com" required />
              </Field>
              <Field label="Role" htmlFor="member-role">
                <Select id="member-role" name="role" defaultValue="analyst">
                  <option value="manager">Manager (can bid)</option>
                  <option value="analyst">Analyst (view only)</option>
                </Select>
              </Field>
              <SubmitButton>
                <UserPlus aria-hidden /> Add
              </SubmitButton>
            </ActionForm>
          </CardBody>
        )}
      </Card>
    </div>
  );
}
