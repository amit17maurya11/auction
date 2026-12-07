import type {
  BattingStyle,
  BowlingStyle,
  PlayingRole,
  RegistrationStatus,
  TournamentStatus,
  AuctionStatus,
  LotStatus,
  MatchStatus,
  AwardType,
  VideoVisibility,
  ModerationStatus,
} from "./types";

export const PLAYING_ROLES: Record<PlayingRole, string> = {
  batsman: "Batsman",
  bowler: "Bowler",
  all_rounder: "All-rounder",
  wicket_keeper: "Wicket-keeper",
};

export const BATTING_STYLES: Record<BattingStyle, string> = {
  right_hand: "Right-hand bat",
  left_hand: "Left-hand bat",
};

export const BOWLING_STYLES: Record<BowlingStyle, string> = {
  none: "Does not bowl",
  right_arm_fast: "Right-arm fast",
  right_arm_medium: "Right-arm medium",
  right_arm_off_spin: "Right-arm off-spin",
  right_arm_leg_spin: "Right-arm leg-spin",
  left_arm_fast: "Left-arm fast",
  left_arm_medium: "Left-arm medium",
  left_arm_orthodox: "Left-arm orthodox",
  left_arm_wrist_spin: "Left-arm wrist-spin",
};

export const REGISTRATION_STATUS: Record<RegistrationStatus, string> = {
  pending_payment: "Payment pending",
  payment_submitted: "Payment submitted",
  payment_verified: "Payment verified",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

export const TOURNAMENT_STATUS: Record<TournamentStatus, string> = {
  draft: "Draft",
  registration: "Registration open",
  auction: "Auction",
  ongoing: "Ongoing",
  completed: "Completed",
};

export const AUCTION_STATUS: Record<AuctionStatus, string> = {
  scheduled: "Scheduled",
  live: "Live",
  paused: "Paused",
  completed: "Completed",
};

export const LOT_STATUS: Record<LotStatus, string> = {
  queued: "Queued",
  live: "On the block",
  sold: "Sold",
  unsold: "Unsold",
};

export const MATCH_STATUS: Record<MatchStatus, string> = {
  scheduled: "Scheduled",
  live: "Live",
  completed: "Completed",
  abandoned: "Abandoned",
};

export const AWARD_TYPES: Record<AwardType, string> = {
  winner: "Tournament Winner",
  runner_up: "Runner-up",
  player_of_tournament: "Most Valuable Player",
  best_batsman: "Best Batsman",
  best_bowler: "Best Bowler",
  best_fielder: "Best Fielder",
};

export const VIDEO_VISIBILITY: Record<VideoVisibility, string> = {
  public: "Public — anyone",
  teams: "Teams only — owners in my tournaments",
  private: "Private — only me",
};

export const MODERATION_STATUS: Record<ModerationStatus, string> = {
  pending: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
};

/** Money in whole currency units, Indian digit grouping. */
export function formatMoney(value: number | null | undefined, currency = "INR") {
  if (value === null || value === undefined) return "—";
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${value.toLocaleString("en-IN")} ${currency}`;
  }
}

/** Compact money: ₹1.5L, ₹2Cr */
export function formatMoneyShort(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  if (value >= 1_00_00_000) return `₹${+(value / 1_00_00_000).toFixed(2)}Cr`;
  if (value >= 1_00_000) return `₹${+(value / 1_00_000).toFixed(2)}L`;
  if (value >= 1_000) return `₹${+(value / 1_000).toFixed(1)}K`;
  return `₹${value}`;
}

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return dateFmt.format(new Date(value));
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return "—";
  return `${dateTimeFmt.format(new Date(value))} IST`;
}

export function timeAgo(value: string) {
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(value);
}

/** Overs notation from balls: 23 → "3.5" */
export function oversFromBalls(balls: number) {
  return `${Math.floor(balls / 6)}${balls % 6 ? "." + (balls % 6) : ""}`;
}

export function fmtNum(value: number | null | undefined, digits = 2) {
  if (value === null || value === undefined) return "—";
  return Number(value).toFixed(digits);
}

export function highestScore(runs: number | null | undefined, notOut: boolean | null | undefined) {
  if (runs === null || runs === undefined) return "—";
  return `${runs}${notOut ? "*" : ""}`;
}

export function bestBowling(w: number | null | undefined, r: number | null | undefined) {
  if (w === null || w === undefined || r === null || r === undefined) return "—";
  return `${w}/${r}`;
}

export function slugify(input: string) {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
