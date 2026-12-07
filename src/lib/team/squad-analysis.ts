// Pure squad-analysis helpers shared by the planner, the Auction
// Intelligence Assistant, the live bidding room and the simulator report.
import type { BattingStyle, BowlingStyle, CareerStats, PlayingRole } from "@/lib/types";
import { PLAYING_ROLES, formatMoney } from "@/lib/format";

export const ROLES: PlayingRole[] = ["batsman", "bowler", "all_rounder", "wicket_keeper"];

export type RoleCounts = Record<PlayingRole, number>;

export interface SquadMember {
  playing_role: PlayingRole;
  batting_style: BattingStyle;
  bowling_style: BowlingStyle;
  price?: number;
}

export interface RoleRequirement {
  playing_role: PlayingRole;
  min_count: number;
  target_count: number;
}

export interface SquadInput {
  squad: SquadMember[];
  budget: number;
  remaining: number;
  minSquad: number;
  maxSquad: number;
  minBasePrice: number;
  requirements?: RoleRequirement[];
  /** Planned spend on the desired squad (sum of max bids), optional. */
  plannedSpend?: number;
  plannedCount?: number;
}

export interface RoleGap {
  role: PlayingRole;
  have: number;
  min: number;
  target: number;
  needMin: number;
  needTarget: number;
}

export type RecLevel = "critical" | "warning" | "info" | "good";
export interface Recommendation {
  level: RecLevel;
  text: string;
}

export interface SquadAnalysis {
  roleCounts: RoleCounts;
  total: number;
  spent: number;
  remaining: number;
  slotsToMin: number;
  slotsToMax: number;
  reserve: number;
  maxBidNow: number;
  perSlotBudget: number;
  gaps: RoleGap[];
  leftHanders: number;
  pace: number;
  spin: number;
  bowlingOptions: number;
  usingDefaultTargets: boolean;
  budgetPlan: { role: PlayingRole; slots: number; suggested: number }[];
  recommendations: Recommendation[];
}

export function emptyRoleCounts(): RoleCounts {
  return { batsman: 0, bowler: 0, all_rounder: 0, wicket_keeper: 0 };
}

export function isSpin(style: BowlingStyle) {
  return /spin|orthodox/.test(style);
}
export function isPace(style: BowlingStyle) {
  return /fast|medium/.test(style);
}

/** Sensible role targets when the team has not configured its own. */
export function defaultRequirements(minSquad: number, maxSquad: number): RoleRequirement[] {
  const target = Math.max(minSquad, Math.min(maxSquad, Math.round((minSquad + maxSquad) / 2)));
  const keepers = target >= 14 ? 2 : 1;
  const allRounders = Math.max(2, Math.round(target * 0.2));
  const rest = Math.max(0, target - keepers - allRounders);
  const batsmen = Math.ceil(rest / 2);
  const bowlers = rest - batsmen;
  return [
    { playing_role: "batsman", min_count: Math.max(1, Math.floor(batsmen * 0.75)), target_count: batsmen },
    { playing_role: "bowler", min_count: Math.max(1, Math.floor(bowlers * 0.75)), target_count: bowlers },
    { playing_role: "all_rounder", min_count: Math.max(1, allRounders - 1), target_count: allRounders },
    { playing_role: "wicket_keeper", min_count: 1, target_count: keepers },
  ];
}

export function analyzeSquad(input: SquadInput): SquadAnalysis {
  const roleCounts = emptyRoleCounts();
  let leftHanders = 0;
  let pace = 0;
  let spin = 0;
  let spent = 0;
  for (const m of input.squad) {
    roleCounts[m.playing_role] += 1;
    if (m.batting_style === "left_hand") leftHanders += 1;
    if (isPace(m.bowling_style)) pace += 1;
    if (isSpin(m.bowling_style)) spin += 1;
    spent += m.price ?? 0;
  }
  const total = input.squad.length;
  const usingDefaultTargets = !input.requirements || input.requirements.length === 0;
  const reqs = usingDefaultTargets ? defaultRequirements(input.minSquad, input.maxSquad) : input.requirements!;
  const reqMap = new Map(reqs.map((r) => [r.playing_role, r]));

  const gaps: RoleGap[] = ROLES.map((role) => {
    const r = reqMap.get(role);
    const min = r?.min_count ?? 0;
    const target = r?.target_count ?? 0;
    const have = roleCounts[role];
    return { role, have, min, target, needMin: Math.max(0, min - have), needTarget: Math.max(0, target - have) };
  });

  const slotsToMin = Math.max(0, input.minSquad - total);
  const slotsToMax = Math.max(0, input.maxSquad - total);
  // place_bid keeps enough purse to fill the minimum squad at min base price
  const reserve = Math.max(0, slotsToMin - 1) * input.minBasePrice;
  const maxBidNow = slotsToMax > 0 ? Math.max(0, input.remaining - reserve) : 0;
  const plannedSlots = Math.max(slotsToMin, gaps.reduce((s, g) => s + g.needTarget, 0));
  const perSlotBudget = plannedSlots > 0 ? Math.floor(input.remaining / Math.min(plannedSlots, Math.max(slotsToMax, 1))) : 0;
  const bowlingOptions = roleCounts.bowler + roleCounts.all_rounder;

  // Budget plan: split the remaining purse across outstanding role targets,
  // weighting scarce / match-winning roles slightly higher.
  const weights: Record<PlayingRole, number> = { batsman: 1, bowler: 1, all_rounder: 1.25, wicket_keeper: 1.1 };
  const weighted = gaps.filter((g) => g.needTarget > 0).map((g) => ({ role: g.role, slots: g.needTarget, w: g.needTarget * weights[g.role] }));
  const wSum = weighted.reduce((s, x) => s + x.w, 0);
  const budgetPlan = weighted.map((x) => ({
    role: x.role,
    slots: x.slots,
    suggested: wSum > 0 ? Math.floor((input.remaining * x.w) / wSum) : 0,
  }));

  const recs: Recommendation[] = [];
  if (roleCounts.wicket_keeper === 0) recs.push({ level: "critical", text: "No wicket-keeper yet — secure at least one specialist keeper." });
  for (const g of gaps) {
    if (g.needMin > 0 && g.role !== "wicket_keeper") {
      recs.push({
        level: "critical",
        text: `Below the minimum for ${PLAYING_ROLES[g.role].toLowerCase()}s: need ${g.needMin} more (have ${g.have}, minimum ${g.min}).`,
      });
    } else if (g.needTarget > 0) {
      recs.push({ level: "warning", text: `${g.needTarget} more ${PLAYING_ROLES[g.role].toLowerCase()}${g.needTarget > 1 ? "s" : ""} to reach your target of ${g.target}.` });
    } else if (g.target > 0 && g.have > g.target + 1) {
      recs.push({ level: "info", text: `Heavy on ${PLAYING_ROLES[g.role].toLowerCase()}s (${g.have} vs target ${g.target}) — prioritise other roles.` });
    }
  }
  if (total >= 4) {
    if (bowlingOptions < 5) recs.push({ level: "warning", text: `Only ${bowlingOptions} bowling options — aim for at least 5 (bowlers + all-rounders).` });
    if (spin === 0) recs.push({ level: "warning", text: "No spin bowler yet — a spinner adds variety in the middle overs." });
    if (pace === 0) recs.push({ level: "warning", text: "No pace bowler yet — pace options matter in the powerplay and at the death." });
    if (leftHanders === 0) recs.push({ level: "info", text: "No left-handed batters — a left-hander disrupts bowlers' lines." });
  }
  if (slotsToMax === 0) recs.push({ level: "info", text: "Squad is full — no further bids are possible." });
  else if (slotsToMin > 0 && input.remaining < slotsToMin * input.minBasePrice) {
    recs.push({ level: "critical", text: `Purse is too thin to fill ${slotsToMin} remaining minimum slots at the base price.` });
  } else if (slotsToMin > 0) {
    recs.push({
      level: "info",
      text: `You need ${slotsToMin} more player${slotsToMin > 1 ? "s" : ""} to reach the minimum squad. Average budget per needed slot: ${formatMoney(Math.floor(input.remaining / slotsToMin))}.`,
    });
  }
  if (input.plannedSpend !== undefined && input.plannedSpend > input.remaining) {
    recs.push({
      level: "warning",
      text: `Your desired squad's planned max bids (${formatMoney(input.plannedSpend)}) exceed the remaining purse (${formatMoney(input.remaining)}).`,
    });
  }
  if (input.plannedCount !== undefined && input.plannedCount + total > input.maxSquad) {
    recs.push({ level: "warning", text: `Desired squad plus current squad (${input.plannedCount + total}) exceeds the max squad size of ${input.maxSquad}.` });
  }
  if (recs.filter((r) => r.level === "critical" || r.level === "warning").length === 0) {
    recs.push({ level: "good", text: "Squad balance looks healthy against your targets." });
  }

  return {
    roleCounts,
    total,
    spent,
    remaining: input.remaining,
    slotsToMin,
    slotsToMax,
    reserve,
    maxBidNow,
    perSlotBudget,
    gaps,
    leftHanders,
    pace,
    spin,
    bowlingOptions,
    usingDefaultTargets,
    budgetPlan,
    recommendations: recs,
  };
}

/** 0–100 performance rating from verified career stats (null => no data). */
export function playerRating(stats: Partial<CareerStats> | null | undefined, role: PlayingRole): number | null {
  if (!stats || !stats.matches) return null;
  const m = stats.matches;
  const runsPerMatch = (stats.runs ?? 0) / m;
  const sr = stats.strike_rate ?? 0;
  const avg = stats.batting_average ?? (stats.runs ?? 0);
  const wktsPerMatch = (stats.wickets ?? 0) / m;
  const econ = stats.economy ?? 0;
  const field = ((stats.catches ?? 0) + (stats.stumpings ?? 0) + (stats.run_outs ?? 0)) / m;

  const bat = clamp(runsPerMatch / 40, 0, 1) * 45 + clamp((sr - 80) / 80, 0, 1) * 30 + clamp(avg / 45, 0, 1) * 25;
  const bowl =
    stats.balls_bowled && stats.balls_bowled > 0
      ? clamp(wktsPerMatch / 2, 0, 1) * 60 + clamp((10 - econ) / 5, 0, 1) * 40
      : 0;
  const fieldScore = clamp(field / 1, 0, 1) * 100;
  let score: number;
  switch (role) {
    case "batsman":
      score = bat * 0.85 + fieldScore * 0.15;
      break;
    case "bowler":
      score = bowl * 0.85 + fieldScore * 0.15;
      break;
    case "all_rounder":
      score = bat * 0.45 + bowl * 0.45 + fieldScore * 0.1;
      break;
    case "wicket_keeper":
      score = bat * 0.7 + fieldScore * 0.3;
      break;
  }
  // small experience bonus, max +8
  score += clamp(m / 25, 0, 1) * 8;
  return Math.round(clamp(score, 0, 100) * 10) / 10;
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
}

export interface PoolCandidate {
  id: string;
  full_name: string;
  player_code: string;
  playing_role: PlayingRole;
  batting_style: BattingStyle;
  bowling_style: BowlingStyle;
  base_price: number;
  stats: CareerStats | null;
}

/** Players most similar statistically to `target` (same role first). */
export function comparablePlayers(target: PoolCandidate, pool: PoolCandidate[], limit = 3) {
  const vec = (p: PoolCandidate) => {
    const s = p.stats;
    const m = s?.matches || 1;
    return [
      (s?.runs ?? 0) / m / 40,
      (s?.strike_rate ?? 0) / 150,
      (s?.wickets ?? 0) / m / 2,
      s?.economy ? (12 - s.economy) / 12 : 0,
      ((s?.catches ?? 0) + (s?.stumpings ?? 0)) / m,
    ];
  };
  const t = vec(target);
  return pool
    .filter((p) => p.id !== target.id)
    .map((p) => {
      const v = vec(p);
      const dist = Math.sqrt(v.reduce((s, x, i) => s + (x - t[i]!) ** 2, 0)) + (p.playing_role === target.playing_role ? 0 : 0.5);
      return { player: p, dist };
    })
    .sort((a, b) => a.dist - b.dist)
    .slice(0, limit)
    .map((x) => x.player);
}

/** Pool players ranked by how well they fill current gaps (role need × rating, cheaper is better). */
export function bestFits(pool: PoolCandidate[], analysis: SquadAnalysis, limit = 5) {
  const need = new Map(analysis.gaps.map((g) => [g.role, g.needMin * 2 + g.needTarget]));
  return pool
    .filter((p) => (need.get(p.playing_role) ?? 0) > 0 && p.base_price <= analysis.maxBidNow)
    .map((p) => {
      const rating = playerRating(p.stats, p.playing_role) ?? 30;
      const score = (need.get(p.playing_role) ?? 0) * 10 + rating - (p.base_price / Math.max(analysis.remaining, 1)) * 20;
      return { player: p, rating, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
