// Row types mirroring supabase/migrations. Keep in sync with the SQL.

export type AppRole = "user" | "organizer" | "admin";
export type TournamentStatus = "draft" | "registration" | "auction" | "ongoing" | "completed";
export type StaffRole = "admin" | "scorer";
export type PlayingRole = "batsman" | "bowler" | "all_rounder" | "wicket_keeper";
export type BattingStyle = "right_hand" | "left_hand";
export type BowlingStyle =
  | "none"
  | "right_arm_fast"
  | "right_arm_medium"
  | "right_arm_off_spin"
  | "right_arm_leg_spin"
  | "left_arm_fast"
  | "left_arm_medium"
  | "left_arm_orthodox"
  | "left_arm_wrist_spin";
export type RegistrationStatus =
  | "pending_payment"
  | "payment_submitted"
  | "payment_verified"
  | "approved"
  | "rejected"
  | "withdrawn";
export type TeamRole = "owner" | "manager" | "analyst";
export type AuctionStatus = "scheduled" | "live" | "paused" | "completed";
export type LotStatus = "queued" | "live" | "sold" | "unsold";
export type MatchStatus = "scheduled" | "live" | "completed" | "abandoned";
export type AwardType = "winner" | "runner_up" | "player_of_tournament" | "best_batsman" | "best_bowler" | "best_fielder";
export type CertificateType =
  | "participation"
  | "winner"
  | "runner_up"
  | "player_of_match"
  | "best_batsman"
  | "best_bowler"
  | "best_fielder"
  | "mvp";
export type VideoSource = "upload" | "youtube" | "vimeo";
export type VideoVisibility = "public" | "teams" | "private";
export type ModerationStatus = "pending" | "approved" | "rejected";
export type SimStatus = "setup" | "live" | "completed";
export type SimSource = "tournament_pool" | "sample";

export interface Profile {
  id: string;
  email: string | null;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  role: AppRole;
  created_at: string;
}

export interface Tournament {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  city: string | null;
  venue: string | null;
  format: string;
  start_date: string | null;
  end_date: string | null;
  status: TournamentStatus;
  is_public: boolean;
  registration_open: boolean;
  registration_fee: number;
  payment_instructions: string | null;
  payment_qr_url: string | null;
  currency: string;
  team_budget: number;
  min_base_price: number;
  min_squad_size: number;
  max_squad_size: number;
  banner_url: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Player {
  id: string;
  player_code: string;
  user_id: string | null;
  full_name: string;
  photo_url: string | null;
  date_of_birth: string | null;
  city: string | null;
  playing_role: PlayingRole;
  batting_style: BattingStyle;
  bowling_style: BowlingStyle;
  bio: string | null;
  is_public: boolean;
  is_verified: boolean;
  verified_at: string | null;
  created_at: string;
}

export interface Team {
  id: string;
  tournament_id: string;
  name: string;
  short_name: string | null;
  slug: string;
  logo_url: string | null;
  primary_color: string | null;
  owner_id: string | null;
  budget: number;
  created_at: string;
}

export interface TeamMember {
  team_id: string;
  user_id: string;
  role: TeamRole;
  created_at: string;
}

export interface Registration {
  id: string;
  tournament_id: string;
  player_id: string;
  status: RegistrationStatus;
  payment_reference: string | null;
  payment_proof_path: string | null;
  payment_submitted_at: string | null;
  payment_verified_at: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  base_price: number | null;
  created_at: string;
}

export interface Auction {
  id: string;
  tournament_id: string;
  status: AuctionStatus;
  scheduled_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  bid_increment: number;
  current_lot_id: string | null;
}

export interface AuctionLot {
  id: string;
  auction_id: string;
  tournament_id: string;
  registration_id: string;
  player_id: string;
  lot_order: number;
  base_price: number;
  status: LotStatus;
  current_bid: number | null;
  current_team_id: string | null;
  sold_to_team_id: string | null;
  sold_price: number | null;
  opened_at: string | null;
  closed_at: string | null;
}

export interface Bid {
  id: string;
  lot_id: string;
  tournament_id: string;
  team_id: string;
  amount: number;
  bidder_id: string | null;
  created_at: string;
}

export interface SquadPlayer {
  id: string;
  tournament_id: string;
  team_id: string;
  player_id: string;
  lot_id: string | null;
  price: number;
  acquired_via: "auction" | "direct";
  created_at: string;
}

export interface Match {
  id: string;
  tournament_id: string;
  match_no: number | null;
  stage: string;
  team_a_id: string;
  team_b_id: string;
  venue: string | null;
  scheduled_at: string;
  status: MatchStatus;
  team_a_score: string | null;
  team_b_score: string | null;
  live_note: string | null;
  result_text: string | null;
  winner_team_id: string | null;
  player_of_match_id: string | null;
  stats_verified: boolean;
  stats_verified_at: string | null;
}

export interface PlayerMatchStat {
  id: string;
  match_id: string;
  tournament_id: string;
  player_id: string;
  team_id: string;
  batted: boolean;
  runs: number;
  balls_faced: number;
  fours: number;
  sixes: number;
  is_out: boolean;
  balls_bowled: number;
  maidens: number;
  runs_conceded: number;
  wickets: number;
  hat_tricks: number;
  catches: number;
  stumpings: number;
  run_outs: number;
}

export interface CareerStats {
  player_id: string;
  matches: number;
  innings: number;
  runs: number;
  balls_faced: number;
  dismissals: number;
  fours: number;
  sixes: number;
  fifties: number;
  hundreds: number;
  balls_bowled: number;
  runs_conceded: number;
  wickets: number;
  maidens: number;
  catches: number;
  stumpings: number;
  run_outs: number;
  hat_tricks: number;
  player_of_match_awards: number;
  tournaments: number;
  batting_average: number | null;
  strike_rate: number | null;
  economy: number | null;
  bowling_average: number | null;
  highest_score: number | null;
  highest_score_not_out: boolean | null;
  best_bowling_wickets: number | null;
  best_bowling_runs: number | null;
}

export interface TournamentStats {
  tournament_id: string;
  player_id: string;
  matches: number;
  innings: number;
  runs: number;
  balls_faced: number;
  dismissals: number;
  fours: number;
  sixes: number;
  balls_bowled: number;
  runs_conceded: number;
  wickets: number;
  catches: number;
  stumpings: number;
  run_outs: number;
  player_of_match_awards: number;
  highest_score: number | null;
  batting_average: number | null;
  strike_rate: number | null;
  economy: number | null;
  best_bowling_wickets: number | null;
  best_bowling_runs: number | null;
}

export interface Achievement {
  code: string;
  name: string;
  description: string;
  icon: string;
  tier: "bronze" | "silver" | "gold" | "platinum";
  scope: "match" | "tournament" | "career";
  is_automatic: boolean;
  sort_order: number;
}

export interface PlayerAchievement {
  id: string;
  player_id: string;
  achievement_code: string;
  tournament_id: string | null;
  match_id: string | null;
  is_automatic: boolean;
  note: string | null;
  is_displayed: boolean;
  awarded_at: string;
}

export interface TournamentAward {
  id: string;
  tournament_id: string;
  award_type: AwardType;
  team_id: string | null;
  player_id: string | null;
  citation: string | null;
  created_at: string;
}

export interface Certificate {
  id: string;
  certificate_no: string;
  certificate_type: CertificateType;
  player_id: string;
  tournament_id: string;
  match_id: string | null;
  award_title: string;
  player_name: string;
  tournament_name: string;
  issued_on: string;
  revoked: boolean;
  revoked_reason: string | null;
}

export interface Shortlist {
  id: string;
  team_id: string;
  player_id: string;
  note: string | null;
  priority: 1 | 2 | 3;
  max_bid: number | null;
  in_desired_squad: boolean;
  added_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TeamRoleRequirement {
  team_id: string;
  playing_role: PlayingRole;
  min_count: number;
  target_count: number;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  metadata: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface NotificationType {
  code: string;
  label: string;
  description: string;
  sort_order: number;
}

export interface PlayerVideo {
  id: string;
  player_id: string;
  title: string;
  description: string | null;
  source: VideoSource;
  storage_path: string | null;
  external_id: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  visibility: VideoVisibility;
  status: ModerationStatus;
  rejection_reason: string | null;
  moderated_at: string | null;
  created_at: string;
}

export interface SimSession {
  id: string;
  owner_id: string;
  name: string;
  source: SimSource;
  source_tournament_id: string | null;
  budget: number;
  min_squad_size: number;
  max_squad_size: number;
  bid_increment: number;
  num_teams: number;
  status: SimStatus;
  current_player_id: string | null;
  user_team_id: string | null;
  bot_aggression: number;
  created_at: string;
  completed_at: string | null;
}

export interface SimTeam {
  id: string;
  session_id: string;
  name: string;
  is_user: boolean;
  budget: number;
  strategy: "balanced" | "batting_heavy" | "bowling_heavy" | "value_hunter";
}

export interface SimPlayer {
  id: string;
  session_id: string;
  source_player_id: string | null;
  name: string;
  playing_role: PlayingRole;
  batting_style: BattingStyle;
  bowling_style: BowlingStyle;
  base_price: number;
  rating: number;
  stats: Record<string, number | null>;
  lot_order: number;
  status: LotStatus;
  current_bid: number | null;
  current_team_id: string | null;
  sold_to_team_id: string | null;
  sold_price: number | null;
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  tournament_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AssistantMessage {
  id: string;
  team_id: string;
  user_id: string;
  question: string;
  answer: string;
  model: string | null;
  context_summary: Record<string, unknown>;
  created_at: string;
}

export type JerseySize = "XS" | "S" | "M" | "L" | "XL" | "XXL" | "XXXL";

/** Private registration details: visible to the player and tournament admins only. */
export interface RegistrationDetails {
  registration_id: string;
  tournament_id: string;
  player_id: string;
  mobile: string;
  /** Older entries only; new entries store age. */
  date_of_birth: string | null;
  age: number | null;
  jersey_name: string;
  jersey_number: number;
  jersey_size: JerseySize;
  created_at: string;
  updated_at: string;
}
