-- =====================================================================
-- Auction Simulator (practice mode). Completely isolated sim_* tables:
-- nothing here references or modifies real auctions, squads or bids.
-- =====================================================================

create type public.sim_status as enum ('setup', 'live', 'completed');
create type public.sim_source as enum ('tournament_pool', 'sample');

create table public.sim_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  source public.sim_source not null,
  source_tournament_id uuid references public.tournaments (id) on delete set null,
  budget bigint not null check (budget > 0),
  min_squad_size int not null default 11 check (min_squad_size > 0),
  max_squad_size int not null default 16 check (max_squad_size >= min_squad_size),
  bid_increment bigint not null check (bid_increment > 0),
  num_teams int not null check (num_teams between 2 and 12),
  status public.sim_status not null default 'setup',
  current_player_id uuid,
  user_team_id uuid,
  bot_aggression numeric(3, 2) not null default 0.60 check (bot_aggression between 0.1 and 1.0),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index sim_sessions_owner_idx on public.sim_sessions (owner_id, created_at desc);

create table public.sim_teams (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sim_sessions (id) on delete cascade,
  name text not null,
  is_user boolean not null default false,
  budget bigint not null,
  strategy text not null default 'balanced' check (strategy in ('balanced', 'batting_heavy', 'bowling_heavy', 'value_hunter')),
  created_at timestamptz not null default now()
);
create index sim_teams_session_idx on public.sim_teams (session_id);

create table public.sim_players (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sim_sessions (id) on delete cascade,
  source_player_id uuid references public.players (id) on delete set null,
  name text not null,
  playing_role public.playing_role not null,
  batting_style public.batting_style not null,
  bowling_style public.bowling_style not null,
  base_price bigint not null,
  rating numeric(5, 2) not null default 50,
  stats jsonb not null default '{}'::jsonb,
  lot_order int not null,
  status public.lot_status not null default 'queued',
  current_bid bigint,
  current_team_id uuid references public.sim_teams (id) on delete set null,
  sold_to_team_id uuid references public.sim_teams (id) on delete set null,
  sold_price bigint
);
create index sim_players_session_idx on public.sim_players (session_id, lot_order);

create table public.sim_bids (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.sim_sessions (id) on delete cascade,
  sim_player_id uuid not null references public.sim_players (id) on delete cascade,
  sim_team_id uuid not null references public.sim_teams (id) on delete cascade,
  amount bigint not null,
  created_at timestamptz not null default now()
);
create index sim_bids_player_idx on public.sim_bids (sim_player_id, amount desc);

alter table public.sim_sessions add constraint sim_sessions_current_player_fk
  foreign key (current_player_id) references public.sim_players (id) on delete set null;
alter table public.sim_sessions add constraint sim_sessions_user_team_fk
  foreign key (user_team_id) references public.sim_teams (id) on delete set null;

create or replace function public.owns_sim(p_session uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sim_sessions where id = p_session and owner_id = auth.uid());
$$;

alter table public.sim_sessions enable row level security;
alter table public.sim_teams enable row level security;
alter table public.sim_players enable row level security;
alter table public.sim_bids enable row level security;

create policy "own sim sessions" on public.sim_sessions for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "own sim teams" on public.sim_teams for all
  using (public.owns_sim(session_id)) with check (public.owns_sim(session_id));
create policy "own sim players" on public.sim_players for all
  using (public.owns_sim(session_id)) with check (public.owns_sim(session_id));
create policy "own sim bids" on public.sim_bids for all
  using (public.owns_sim(session_id)) with check (public.owns_sim(session_id));

grant select, insert, update, delete on public.sim_sessions, public.sim_teams, public.sim_players, public.sim_bids to authenticated;
revoke all on public.sim_sessions, public.sim_teams, public.sim_players, public.sim_bids from anon;
