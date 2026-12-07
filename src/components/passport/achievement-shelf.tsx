import type { Achievement, PlayerAchievement } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { AchievementMedal } from "./achievement-icon";

export type ShelfItem = { achievement: Achievement; count: number; latest: string };

/** Groups earned achievements by code (×N) for display. */
export function groupAchievements(rows: PlayerAchievement[], catalog: Achievement[]): ShelfItem[] {
  const byCode = new Map(catalog.map((a) => [a.code, a]));
  const groups = new Map<string, ShelfItem>();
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

const tierLabel: Record<Achievement["tier"], string> = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum" };

export function AchievementShelf({ items }: { items: ShelfItem[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map(({ achievement: a, count, latest }) => (
        <li
          key={a.code}
          className="relative flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card transition-shadow hover:shadow-raised"
          title={a.description}
        >
          <AchievementMedal code={a.code} tier={a.tier} />
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-5 text-slate-900">{a.name}</p>
            <p className="mt-0.5 text-xs leading-5 text-slate-600">{a.description}</p>
            <p className="mt-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">
              {tierLabel[a.tier]} · {formatDate(latest)}
            </p>
          </div>
          {count > 1 && (
            <span className="absolute right-3 top-3 rounded-full bg-ink-900 px-2 py-0.5 font-display text-sm font-bold leading-5 text-gold-300">
              ×{count}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
