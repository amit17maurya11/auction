import { Award, CalendarCheck, Crown, Flame, Hand, Medal, Sparkles, Star, Swords, Target, Trophy, Zap, type LucideIcon } from "lucide-react";
import type { Achievement, PlayerAchievement } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { cn } from "@/components/ui/cn";

/** Lucide icon per achievement code (DB stores an emoji, which we don't use as UI). */
export const ACHIEVEMENT_ICON: Record<string, LucideIcon> = {
  century_club: Flame,
  half_century: Swords,
  hat_trick_hero: Sparkles,
  five_wicket_haul: Target,
  player_of_the_match: Star,
  fifty_matches: CalendarCheck,
  tournament_winner: Trophy,
  runner_up: Medal,
  most_valuable_player: Crown,
  best_batsman: Zap,
  best_bowler: Target,
  best_fielder: Hand,
  special_recognition: Award,
};

const tierStyle: Record<Achievement["tier"], { tile: string; icon: string; label: string }> = {
  bronze: { tile: "from-amber-50 to-white ring-amber-200", icon: "bg-gradient-to-br from-amber-600 to-amber-800 text-amber-50", label: "Bronze" },
  silver: { tile: "from-slate-50 to-white ring-slate-200", icon: "bg-gradient-to-br from-slate-400 to-slate-600 text-white", label: "Silver" },
  gold: { tile: "from-gold-50 to-white ring-gold-300", icon: "bg-gradient-to-br from-gold-400 to-gold-600 text-ink-950", label: "Gold" },
  platinum: { tile: "from-violet-50 to-white ring-violet-200", icon: "bg-gradient-to-br from-violet-500 to-indigo-700 text-white", label: "Platinum" },
};

export type AchievementGroup = { achievement: Achievement; count: number; latest: string };

export function groupPublicAchievements(rows: PlayerAchievement[], catalog: Achievement[]): AchievementGroup[] {
  const byCode = new Map(catalog.map((a) => [a.code, a]));
  const groups = new Map<string, AchievementGroup>();
  for (const r of rows) {
    const a = byCode.get(r.achievement_code);
    if (!a) continue;
    const g = groups.get(a.code);
    if (g) {
      g.count += 1;
      if (r.awarded_at > g.latest) g.latest = r.awarded_at;
    } else groups.set(a.code, { achievement: a, count: 1, latest: r.awarded_at });
  }
  return [...groups.values()].sort((x, y) => x.achievement.sort_order - y.achievement.sort_order);
}

export function AchievementIcon({ code, className }: { code: string; className?: string }) {
  const Icon = ACHIEVEMENT_ICON[code] ?? Award;
  return <Icon className={className} aria-hidden />;
}

export function AchievementGrid({ items }: { items: AchievementGroup[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map(({ achievement: a, count, latest }) => {
        const s = tierStyle[a.tier];
        return (
          <li key={a.code} className={cn("relative flex gap-3 rounded-xl bg-gradient-to-br p-3.5 ring-1 ring-inset", s.tile)} title={a.description}>
            <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl shadow-sm", s.icon)}>
              <AchievementIcon code={a.code} className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="pr-8 text-sm font-semibold leading-5 text-slate-900">{a.name}</p>
              <p className="mt-0.5 text-xs leading-4 text-slate-600">{a.description}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                {s.label} · last earned {formatDate(latest)}
              </p>
            </div>
            {count > 1 && (
              <span className="absolute right-2.5 top-2.5 rounded-full bg-slate-900 px-2 py-0.5 font-display text-sm font-bold leading-5 text-white">
                ×{count}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
