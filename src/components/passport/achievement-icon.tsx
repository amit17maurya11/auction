import {
  Award,
  BadgeCheck,
  Crown,
  Flame,
  Hand,
  Hash,
  Medal,
  Sparkles,
  Star,
  Target,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import type { Achievement } from "@/lib/types";

/** Achievement code → lucide icon (DB stores an emoji we no longer render as UI). */
const ICONS: Record<string, LucideIcon> = {
  century_club: Hash,
  half_century: Flame,
  hat_trick_hero: Sparkles,
  five_wicket_haul: Target,
  player_of_the_match: Star,
  fifty_matches: Medal,
  tournament_winner: Trophy,
  runner_up: Award,
  most_valuable_player: Crown,
  best_batsman: Zap,
  best_bowler: Target,
  best_fielder: Hand,
  special_recognition: BadgeCheck,
};

const TIER: Record<Achievement["tier"], string> = {
  bronze: "bg-gradient-to-br from-amber-600 to-amber-800 text-amber-50 ring-amber-300/60",
  silver: "bg-gradient-to-br from-slate-300 to-slate-500 text-white ring-slate-200",
  gold: "bg-gradient-to-br from-gold-300 to-gold-600 text-ink-950 ring-gold-100",
  platinum: "bg-gradient-to-br from-ink-700 to-ink-950 text-gold-300 ring-gold-400/40",
};

export function achievementIcon(code: string): LucideIcon {
  return ICONS[code] ?? Medal;
}

/** Circular medal-style badge for an achievement. */
export function AchievementMedal({
  code,
  tier = "gold",
  size = "md",
  className,
}: {
  code: string;
  tier?: Achievement["tier"];
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const Icon = achievementIcon(code);
  const s = size === "sm" ? "size-9 [&_svg]:size-4" : size === "lg" ? "size-16 [&_svg]:size-7" : "size-12 [&_svg]:size-5";
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full shadow-sm ring-4", TIER[tier], s, className)} aria-hidden>
      <Icon strokeWidth={2.25} />
    </span>
  );
}
