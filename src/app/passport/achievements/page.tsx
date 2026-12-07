import { AchievementMedal } from "@/components/passport/achievement-icon";
import { Eye, EyeOff, Lock, Medal } from "lucide-react";
import type { Metadata } from "next";
import { requirePlayer } from "@/lib/auth";
import type { Achievement, PlayerAchievement, Tournament } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { PassportNav } from "@/components/passport/passport-nav";
import { AchievementShelf, groupAchievements } from "@/components/passport/achievement-shelf";
import { setAchievementDisplay } from "./actions";

export const metadata: Metadata = { title: "My achievements" };

export default async function AchievementsPage() {
  const { supabase, player } = await requirePlayer();
  const [{ data: catalogData }, { data: earnedData }] = await Promise.all([
    supabase.from("achievements").select("*").order("sort_order"),
    supabase.from("player_achievements").select("*").eq("player_id", player.id).order("awarded_at", { ascending: false }),
  ]);
  const catalog = (catalogData as Achievement[]) ?? [];
  const earned = (earnedData as PlayerAchievement[]) ?? [];
  const byCode = new Map(catalog.map((a) => [a.code, a]));
  const tIds = [...new Set(earned.map((e) => e.tournament_id).filter(Boolean))] as string[];
  const { data: ts } = tIds.length ? await supabase.from("tournaments").select("id, name").in("id", tIds) : { data: [] };
  const tMap = new Map(((ts as Pick<Tournament, "id" | "name">[]) ?? []).map((t) => [t.id, t.name]));
  const earnedCodes = new Set(earned.map((e) => e.achievement_code));
  const locked = catalog.filter((a) => !earnedCodes.has(a.code));
  const displayed = groupAchievements(
    earned.filter((e) => e.is_displayed),
    catalog,
  );

  return (
    <div>
      <PageHeader
        eyebrow={player.player_code}
        title="Achievements & badges"
        description="Badges are awarded automatically from verified match data or by tournament organisers. Choose which ones appear on your public profile."
      />
      <PassportNav />
      <div className="space-y-6">
        <Card>
          <CardHeader icon={<Eye />} title="On your public profile" description={`${displayed.length} badge types displayed`} />
          <CardBody>
            {displayed.length ? (
              <AchievementShelf items={displayed} />
            ) : (
              <EmptyState title="No badges displayed yet" description="Earn badges by playing verified matches and winning awards." icon={<Medal />} />
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader icon={<Medal />} title="All earned achievements" description={`${earned.length} total`} />
          <CardBody className="p-0">
            {earned.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500 sm:px-6">Nothing earned yet — your first half-century is waiting!</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {earned.map((e) => {
                  const a = byCode.get(e.achievement_code);
                  return (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
                      <div className="flex min-w-0 items-center gap-3">
                        <AchievementMedal code={e.achievement_code} tier={a?.tier ?? "gold"} size="sm" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{a?.name ?? e.achievement_code}</p>
                          <p className="text-xs text-slate-500">
                            {formatDate(e.awarded_at)}
                            {e.tournament_id && ` · ${tMap.get(e.tournament_id) ?? "Tournament"}`}
                            {!e.is_automatic && " · Awarded by organisers"}
                            {e.note && ` · “${e.note}”`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {e.is_displayed ? (
                          <Badge tone="green">
                            <Eye aria-hidden /> Shown
                          </Badge>
                        ) : (
                          <Badge>
                            <EyeOff aria-hidden /> Hidden
                          </Badge>
                        )}
                        <ActionForm action={setAchievementDisplay}>
                          <input type="hidden" name="id" value={e.id} />
                          <input type="hidden" name="display" value={String(!e.is_displayed)} />
                          <SubmitButton variant="outline" size="sm">
                            {e.is_displayed ? "Hide" : "Show"}
                          </SubmitButton>
                        </ActionForm>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        {locked.length > 0 && (
          <Card>
            <CardHeader icon={<Lock />} title="Still to unlock" description="Earned automatically from verified matches or tournament awards." />
            <CardBody>
              <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {locked.map((a) => (
                  <li key={a.code} className="flex items-start gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-4">
                    <AchievementMedal code={a.code} tier={a.tier} size="sm" className="opacity-40 grayscale" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-700">{a.name}</p>
                      <p className="mt-0.5 text-xs leading-5 text-slate-500">{a.description}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}
