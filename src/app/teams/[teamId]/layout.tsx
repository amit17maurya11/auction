import Link from "next/link";
import { ChevronRight, Shield } from "lucide-react";
import { requireTeamMember } from "@/lib/auth";
import { TOURNAMENT_STATUS } from "@/lib/format";
import { TabNav } from "@/components/ui/tab-nav";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { TeamCrest } from "@/components/team/team-crest";

export default async function TeamLayout({ children, params }: { children: React.ReactNode; params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const { team, tournament, teamRole } = await requireTeamMember(teamId);
  const base = `/teams/${team.id}`;
  const color = team.primary_color || "#16a34a";
  return (
    <div>
      <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1 text-sm text-slate-500">
        <Link href="/teams" className="hover:text-slate-900">
          My teams
        </Link>
        <ChevronRight className="size-4 text-slate-400" aria-hidden />
        <span className="truncate text-slate-700">{team.name}</span>
      </nav>
      <header
        className="relative mb-6 overflow-hidden rounded-2xl bg-ink-950 px-5 py-6 text-white shadow-raised ring-1 ring-white/10 sm:px-7 sm:py-7"
        style={{
          backgroundImage: `radial-gradient(48rem 20rem at 100% -40%, ${color}66, transparent 60%), radial-gradient(30rem 16rem at -10% 140%, ${color}33, transparent 60%), linear-gradient(180deg, #0b1220, #050a16)`,
        }}
      >
        <div className="absolute inset-y-0 left-0 w-1.5" style={{ background: color }} aria-hidden />
        <div className="flex flex-wrap items-center gap-4">
          <TeamCrest team={team} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-300">
              <Link href={`/tournaments/${tournament.slug}`} className="hover:text-white hover:underline">
                {tournament.name}
              </Link>
            </p>
            <h1 className="mt-1 truncate font-display text-3xl font-bold tracking-tight sm:text-4xl">{team.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone="dark" className="capitalize">
                <Shield aria-hidden /> {teamRole}
              </Badge>
              <StatusBadge status={tournament.status} label={TOURNAMENT_STATUS[tournament.status]} />
            </div>
          </div>
        </div>
      </header>
      <TabNav
        tabs={[
          { href: base, label: "Overview", exact: true },
          { href: `${base}/planner`, label: "Squad planner" },
          { href: `${base}/shortlist`, label: "Shortlist" },
          { href: `${base}/compare`, label: "Compare" },
          { href: `${base}/auction`, label: "Live auction" },
          { href: `${base}/assistant`, label: "Assistant" },
        ]}
      />
      {children}
    </div>
  );
}
