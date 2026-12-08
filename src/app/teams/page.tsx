import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import type { Team, TeamRole, Tournament } from "@/lib/types";
import { formatMoney, TOURNAMENT_STATUS } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { TeamCrest } from "@/components/team/team-crest";
import { ArrowRight, Gamepad2, Shield, ShieldHalf } from "lucide-react";

export const metadata: Metadata = { title: "My teams" };

type Row = { role: TeamRole; team: (Team & { tournament: Tournament | null }) | null };

export default async function MyTeamsPage() {
  const { supabase, user } = await requireUser("/teams");
  const { data } = await supabase
    .from("team_members")
    .select("role, team:teams(*, tournament:tournaments(*))")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  const rows = ((data as unknown as Row[]) ?? []).filter((r) => r.team);

  const remaining = new Map<string, number>();
  await Promise.all(
    rows.map(async (r) => {
      const { data: rem } = await supabase.rpc("team_remaining_budget", { p_team: r.team!.id });
      remaining.set(r.team!.id, Number(rem ?? r.team!.budget));
    }),
  );

  return (
    <div>
      <PageHeader
        title="My teams"
        description="Teams you own or help manage. Plan squads, shortlist players and bid in live auctions."
        actions={
          <LinkButton href="/simulator" variant="outline">
            <Gamepad2 aria-hidden /> Practice in the simulator
          </LinkButton>
        }
      />
      {rows.length === 0 ? (
        <EmptyState
          title="You are not part of any team yet"
          description="Tournament organisers assign team owners. Once you're added to a team it will appear here."
          icon={<ShieldHalf />}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map(({ role, team }) => (
            <Link
              key={team!.id}
              href={`/teams/${team!.id}`}
              className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card transition-[box-shadow,border-color] duration-200 hover:border-slate-300 hover:shadow-raised"
            >
              <span className="h-1.5 w-full" style={{ background: team!.primary_color || "#16a34a" }} aria-hidden />
              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-center gap-3">
                  <TeamCrest team={team!} />
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-xl font-bold tracking-tight text-slate-900 group-hover:text-brand-800">{team!.name}</h2>
                    <p className="truncate text-sm text-slate-500">{team!.tournament?.name}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Badge tone="brand" className="capitalize">
                    <Shield aria-hidden /> {role}
                  </Badge>
                  {team!.tournament && (
                    <StatusBadge status={team!.tournament.status} label={TOURNAMENT_STATUS[team!.tournament.status]} />
                  )}
                </div>
                {(() => {
                  const rem = remaining.get(team!.id) ?? team!.budget;
                  const pct = team!.budget > 0 ? Math.max(0, Math.min(100, Math.round((rem / team!.budget) * 100))) : 0;
                  return (
                    <div className="mt-5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Purse remaining</span>
                        <span className="font-display text-xl font-bold tabular-nums text-slate-900">
                          {formatMoney(rem, team!.tournament?.currency)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                        <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">of {formatMoney(team!.budget, team!.tournament?.currency)}</p>
                    </div>
                  );
                })()}
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
                  Open team <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
