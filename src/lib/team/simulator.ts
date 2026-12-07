// Auction simulator engine: sample-pool generation and bot bidding.
// Operates only on sim_* data structures — never on real auction tables.
import type { BattingStyle, BowlingStyle, CareerStats, PlayingRole, SimPlayer, SimSession, SimTeam } from "@/lib/types";
import { analyzeSquad, defaultRequirements, playerRating } from "./squad-analysis";

/** Deterministic pseudo-random in [0,1) from a string (stable per player/team). */
export function hash01(input: string) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

const FIRST = [
  "Aarav", "Vihaan", "Arjun", "Reyansh", "Kabir", "Ishaan", "Rohan", "Aditya", "Karan", "Siddharth", "Yash", "Dev", "Nikhil",
  "Pranav", "Rahul", "Varun", "Harsh", "Manav", "Tanish", "Om", "Rudra", "Shaurya", "Ayaan", "Faiz", "Imran", "Zaid",
  "Gurpreet", "Harjot", "Joel", "Kevin", "Naveen", "Suresh", "Abhishek", "Ankit", "Deepak", "Mohit", "Sameer", "Tushar",
];
const LAST = [
  "Sharma", "Verma", "Patel", "Iyer", "Nair", "Reddy", "Singh", "Gill", "Khan", "Das", "Mehta", "Joshi", "Kulkarni", "Rao",
  "Menon", "Pillai", "Chauhan", "Yadav", "Pandey", "Mishra", "Bose", "Sen", "Fernandes", "D'Souza", "Thakur", "Saini",
];
const BOT_NAMES = [
  "Coastal Kings", "Thunder Strikers", "Desert Hawks", "Royal Chargers", "Metro Mavericks", "Valley Titans", "Northern Knights",
  "Island Warriors", "City Panthers", "Highland Rangers", "Sunrise Smashers",
];
const STRATEGIES: SimTeam["strategy"][] = ["balanced", "batting_heavy", "bowling_heavy", "value_hunter"];

export function botTeams(count: number, seed: string) {
  const offset = Math.floor(hash01(seed) * BOT_NAMES.length);
  return Array.from({ length: count }, (_, i) => ({
    name: BOT_NAMES[(offset + i) % BOT_NAMES.length]!,
    strategy: STRATEGIES[(i + offset) % STRATEGIES.length]!,
  }));
}

type SampleRow = Omit<SimPlayer, "id" | "session_id" | "status" | "current_bid" | "current_team_id" | "sold_to_team_id" | "sold_price">;

/** Generates a clearly-synthetic practice pool (stored only in sim_players). */
export function generateSamplePlayers(count: number, minBase: number, seed: string): SampleRow[] {
  const rows: SampleRow[] = [];
  const roleCycle: PlayingRole[] = ["batsman", "bowler", "all_rounder", "batsman", "bowler", "all_rounder", "wicket_keeper", "bowler", "batsman"];
  const paceStyles: BowlingStyle[] = ["right_arm_fast", "right_arm_medium", "left_arm_fast", "left_arm_medium"];
  const spinStyles: BowlingStyle[] = ["right_arm_off_spin", "right_arm_leg_spin", "left_arm_orthodox", "left_arm_wrist_spin"];
  for (let i = 0; i < count; i++) {
    const r = (k: string) => hash01(`${seed}:${i}:${k}`);
    const role = roleCycle[i % roleCycle.length]!;
    const name = `${FIRST[Math.floor(r("f") * FIRST.length)]} ${LAST[Math.floor(r("l") * LAST.length)]}`;
    const batting: BattingStyle = r("b") < 0.28 ? "left_hand" : "right_hand";
    const bowls = role === "bowler" || role === "all_rounder" || r("pb") < 0.15;
    const bowling: BowlingStyle = !bowls
      ? "none"
      : r("spin") < 0.4
        ? spinStyles[Math.floor(r("ss") * spinStyles.length)]!
        : paceStyles[Math.floor(r("ps") * paceStyles.length)]!;
    const skill = 0.25 + r("skill") * 0.75;
    const matches = Math.round(r("m") * 40);
    const batSkill = role === "bowler" ? skill * 0.35 : skill;
    const innings = matches;
    const runs = Math.round(innings * (8 + batSkill * 32) * (0.7 + r("rv") * 0.6));
    const balls = Math.max(runs > 0 ? Math.round(runs / (0.95 + batSkill * 0.7)) : 0, 0);
    const dismissals = Math.max(1, Math.round(innings * (0.9 - batSkill * 0.25)));
    const ballsBowled = bowls ? Math.round(matches * (role === "batsman" ? 6 : 18 + r("bb") * 6)) : 0;
    const econ = bowls ? 9.5 - skill * 3 + r("ec") : 0;
    const wickets = bowls ? Math.round(matches * (role === "batsman" ? 0.1 : 0.4 + skill * 1.2) * (0.7 + r("wv") * 0.6)) : 0;
    const stats: Partial<CareerStats> = {
      matches,
      innings,
      runs: matches ? runs : 0,
      balls_faced: matches ? balls : 0,
      dismissals,
      batting_average: matches ? Math.round((runs / dismissals) * 100) / 100 : null,
      strike_rate: matches && balls ? Math.round((runs * 10000) / balls) / 100 : null,
      balls_bowled: ballsBowled,
      wickets,
      economy: ballsBowled ? Math.round(econ * 100) / 100 : null,
      runs_conceded: ballsBowled ? Math.round((econ * ballsBowled) / 6) : 0,
      catches: Math.round(matches * (0.2 + r("c") * 0.6) * (role === "wicket_keeper" ? 2 : 1)),
      stumpings: role === "wicket_keeper" ? Math.round(matches * 0.2 * r("st")) : 0,
      run_outs: 0,
      player_of_match_awards: Math.round(matches * skill * 0.08),
    };
    const rating = playerRating(stats, role) ?? 35;
    const tier = rating >= 75 ? 4 : rating >= 60 ? 3 : rating >= 45 ? 2 : 1;
    rows.push({
      source_player_id: null,
      name,
      playing_role: role,
      batting_style: batting,
      bowling_style: bowling,
      base_price: minBase * [1, 1.5, 2, 3][tier - 1]!,
      rating,
      stats: compactStats(stats),
      lot_order: 0,
    });
  }
  return shuffleLots(rows, seed);
}

export function compactStats(s: Partial<CareerStats> | null | undefined): Record<string, number | null> {
  return {
    matches: s?.matches ?? 0,
    runs: s?.runs ?? 0,
    batting_average: s?.batting_average ?? null,
    strike_rate: s?.strike_rate ?? null,
    wickets: s?.wickets ?? 0,
    economy: s?.economy ?? null,
    catches: s?.catches ?? 0,
  };
}

export function shuffleLots<T extends { lot_order: number; name: string; base_price: number }>(rows: T[], seed: string): T[] {
  // marquee (higher base) players first, otherwise a stable shuffle
  return [...rows]
    .map((r, i) => ({ r, k: -r.base_price * 10 + hash01(`${seed}:${r.name}:${i}`) * 5 }))
    .sort((a, b) => a.k - b.k)
    .map((x, i) => ({ ...x.r, lot_order: i + 1 }));
}

export interface TeamState {
  team: SimTeam;
  squad: SimPlayer[];
  spent: number;
  remaining: number;
  maxBid: number;
}

export function teamStates(session: SimSession, teams: SimTeam[], players: SimPlayer[], minBase: number): TeamState[] {
  return teams.map((team) => {
    const squad = players.filter((p) => p.status === "sold" && p.sold_to_team_id === team.id);
    const spent = squad.reduce((s, p) => s + (p.sold_price ?? 0), 0);
    const remaining = team.budget - spent;
    const reserve = Math.max(session.min_squad_size - squad.length - 1, 0) * minBase;
    const maxBid = squad.length >= session.max_squad_size ? 0 : Math.max(0, remaining - reserve);
    return { team, squad, spent, remaining, maxBid };
  });
}

/** How much a bot team is willing to pay for a player. */
export function botValuation(player: SimPlayer, state: TeamState, session: SimSession, minBase: number) {
  if (state.squad.length >= session.max_squad_size) return 0;
  const analysis = analyzeSquad({
    squad: state.squad,
    budget: state.team.budget,
    remaining: state.remaining,
    minSquad: session.min_squad_size,
    maxSquad: session.max_squad_size,
    minBasePrice: minBase,
    requirements: defaultRequirements(session.min_squad_size, session.max_squad_size),
  });
  const gap = analysis.gaps.find((g) => g.role === player.playing_role)!;
  let need = gap.needMin > 0 ? 1.35 : gap.needTarget > 0 ? 1.1 : 0.55;
  const s = state.team.strategy;
  if (s === "batting_heavy") need *= player.playing_role === "batsman" || player.playing_role === "wicket_keeper" ? 1.2 : player.playing_role === "bowler" ? 0.85 : 1;
  if (s === "bowling_heavy") need *= player.playing_role === "bowler" ? 1.2 : player.playing_role === "batsman" ? 0.85 : 1;
  const rating = Number(player.rating) || 35;
  const aggression = 0.6 + Number(session.bot_aggression) * 0.8;
  const noise = 0.85 + hash01(`${state.team.id}:${player.id}`) * 0.3;
  let value = player.base_price * (0.9 + rating / 40) * need * aggression * noise;
  if (s === "value_hunter") value = Math.min(value, player.base_price * (1.3 + rating / 60));
  // a bot that must still fill slots won't blow most of its purse on one player
  const slotsLeft = Math.max(1, session.min_squad_size - state.squad.length);
  value = Math.min(value, (state.remaining / slotsLeft) * (gap.needMin > 0 ? 2.2 : 1.6));
  return Math.floor(Math.min(value, state.maxBid));
}

export interface BotBid {
  sim_team_id: string;
  amount: number;
}

/**
 * Bots compete for the current player starting from (currentBid, leader)
 * until no bot is willing to outbid. Returns the bids placed, in order.
 */
export function runBotWar(
  player: SimPlayer,
  session: SimSession,
  states: TeamState[],
  minBase: number,
  currentBid: number | null,
  leader: string | null,
) {
  const bots = states.filter((s) => !s.team.is_user);
  const valuations = new Map(bots.map((b) => [b.team.id, botValuation(player, b, session, minBase)]));
  const bids: BotBid[] = [];
  let bid = currentBid;
  let lead = leader;
  for (let i = 0; i < 400; i++) {
    const next = bid === null ? player.base_price : bid + session.bid_increment;
    const willing = bots
      .filter((b) => b.team.id !== lead && (valuations.get(b.team.id) ?? 0) >= next && b.maxBid >= next)
      .sort((a, b) => (valuations.get(b.team.id) ?? 0) - (valuations.get(a.team.id) ?? 0));
    if (willing.length === 0) break;
    // the most interested bot raises; ties broken deterministically
    const pick = willing.length > 1 && hash01(`${player.id}:${i}`) < 0.3 ? willing[1]! : willing[0]!;
    bid = next;
    lead = pick.team.id;
    bids.push({ sim_team_id: pick.team.id, amount: next });
  }
  return { bids, currentBid: bid, leader: lead };
}
