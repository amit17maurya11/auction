import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import { getTournamentBySlug, getTournamentTeams } from "@/lib/admin/data";
import type { Match } from "@/lib/types";
import { EmptyState } from "@/components/ui/misc";
import { MatchCard } from "@/components/tournament/match-card";
import { RealtimeRefresh } from "@/components/tournament/realtime-refresh";
import { CalendarDays } from "lucide-react";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const t = await getTournamentBySlug((await params).slug);
  return { title: `Matches · ${t.name}`, description: `Fixtures, live scores and results for ${t.name}.` };
}

export default async function MatchesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTournamentBySlug(slug);
  const { supabase } = await getSession();
  const [teams, { data }] = await Promise.all([
    getTournamentTeams(t.id),
    supabase.from("matches").select("*").eq("tournament_id", t.id).order("scheduled_at"),
  ]);
  const matches = (data as Match[]) ?? [];
  const teamMap = new Map(teams.map((tm) => [tm.id, tm]));
  const potmIds = matches.map((m) => m.player_of_match_id).filter(Boolean) as string[];
  const { data: potmData } = potmIds.length
    ? await supabase.from("players").select("id, full_name, player_code").in("id", potmIds)
    : { data: [] };
  const potm = new Map(((potmData as { id: string; full_name: string; player_code: string }[]) ?? []).map((p) => [p.id, p]));

  const live = matches.filter((m) => m.status === "live");
  const upcoming = matches.filter((m) => m.status === "scheduled");
  const done = matches.filter((m) => m.status === "completed" || m.status === "abandoned").reverse();

  const section = (title: string, list: Match[]) =>
    list.length > 0 && (
      <section>
        <h2 className="mb-4 flex items-center gap-2 font-display text-2xl font-bold tracking-tight text-slate-900">
          {title === "Live now" && (
            <span className="relative flex size-2.5" aria-hidden>
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex size-2.5 rounded-full bg-red-500" />
            </span>
          )}
          {title}
          <span className="text-base font-semibold text-slate-400">{list.length}</span>
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {list.map((m) => (
            <MatchCard key={m.id} match={m} teams={teamMap} slug={t.slug} potm={m.player_of_match_id && m.stats_verified ? potm.get(m.player_of_match_id) : null} />
          ))}
        </div>
      </section>
    );

  return (
    <div className="space-y-10">
      <div className="-mb-4 flex justify-end">
        <RealtimeRefresh channel={`matches-${t.id}`} subscriptions={[{ table: "matches", filter: `tournament_id=eq.${t.id}` }]} label="Live scores" />
      </div>
      {matches.length === 0 ? (
        <EmptyState title="No fixtures yet" description="The match schedule will be published by the organisers." icon={<CalendarDays />} />
      ) : (
        <>
          {section("Live now", live)}
          {section("Upcoming", upcoming)}
          {section("Results", done)}
        </>
      )}
    </div>
  );
}
