-- =====================================================================
-- Matches, official per-player match statistics and career aggregates.
-- Only tournament admins / authorised scorers can write statistics.
-- Statistics count toward careers only once the match is verified.
-- =====================================================================

create type public.match_status as enum ('scheduled', 'live', 'completed', 'abandoned');

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  match_no int,
  stage text not null default 'League',
  team_a_id uuid not null references public.teams (id) on delete restrict,
  team_b_id uuid not null references public.teams (id) on delete restrict,
  venue text,
  scheduled_at timestamptz not null,
  status public.match_status not null default 'scheduled',
  team_a_score text,
  team_b_score text,
  live_note text,
  result_text text,
  winner_team_id uuid references public.teams (id) on delete set null,
  player_of_match_id uuid references public.players (id) on delete set null,
  stats_verified boolean not null default false,
  stats_verified_by uuid references public.profiles (id) on delete set null,
  stats_verified_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (team_a_id <> team_b_id),
  check (winner_team_id is null or winner_team_id in (team_a_id, team_b_id))
);
create index matches_tournament_idx on public.matches (tournament_id, scheduled_at);
create trigger matches_touch before update on public.matches
  for each row execute function public.touch_updated_at();

create table public.player_match_stats (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  batted boolean not null default false,
  runs int not null default 0 check (runs >= 0),
  balls_faced int not null default 0 check (balls_faced >= 0),
  fours int not null default 0 check (fours >= 0),
  sixes int not null default 0 check (sixes >= 0),
  is_out boolean not null default false,
  balls_bowled int not null default 0 check (balls_bowled >= 0),
  maidens int not null default 0 check (maidens >= 0),
  runs_conceded int not null default 0 check (runs_conceded >= 0),
  wickets int not null default 0 check (wickets between 0 and 10),
  hat_tricks int not null default 0 check (hat_tricks >= 0),
  catches int not null default 0 check (catches >= 0),
  stumpings int not null default 0 check (stumpings >= 0),
  run_outs int not null default 0 check (run_outs >= 0),
  submitted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, player_id),
  check (fours * 4 + sixes * 6 <= runs),
  check (batted or (runs = 0 and balls_faced = 0 and not is_out))
);
create index pms_player_idx on public.player_match_stats (player_id);
create index pms_tournament_idx on public.player_match_stats (tournament_id);
create trigger pms_touch before update on public.player_match_stats
  for each row execute function public.touch_updated_at();

-- Integrity: match teams belong to tournament; stat player is in that team's squad.
create or replace function public.validate_match()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.teams where id = new.team_a_id and tournament_id = new.tournament_id)
     or not exists (select 1 from public.teams where id = new.team_b_id and tournament_id = new.tournament_id) then
    raise exception 'Both teams must belong to the tournament';
  end if;
  if new.player_of_match_id is not null and not exists (
      select 1 from public.squad_players s where s.player_id = new.player_of_match_id
        and s.team_id in (new.team_a_id, new.team_b_id)) then
    raise exception 'Player of the match must play for one of the teams';
  end if;
  if tg_op = 'UPDATE' and old.stats_verified and new.stats_verified
     and coalesce(current_setting('app.verifying', true), '') <> 'on'
     and (new.player_of_match_id is distinct from old.player_of_match_id) then
    raise exception 'Unlock match statistics before changing the player of the match';
  end if;
  return new;
end;
$$;
create trigger matches_validate before insert or update on public.matches
  for each row execute function public.validate_match();

create or replace function public.validate_player_match_stat()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_m public.matches;
begin
  select * into v_m from public.matches where id = new.match_id;
  new.tournament_id := v_m.tournament_id;
  if new.team_id not in (v_m.team_a_id, v_m.team_b_id) then
    raise exception 'Team did not play in this match';
  end if;
  if not exists (select 1 from public.squad_players s where s.team_id = new.team_id and s.player_id = new.player_id) then
    raise exception 'Player is not in the team squad';
  end if;
  if v_m.stats_verified and coalesce(current_setting('app.verifying', true), '') <> 'on' then
    raise exception 'Match statistics are verified and locked';
  end if;
  new.submitted_by := coalesce(auth.uid(), new.submitted_by);
  return new;
end;
$$;
create trigger pms_validate before insert or update on public.player_match_stats
  for each row execute function public.validate_player_match_stat();

create or replace function public.prevent_locked_stat_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.matches where id = old.match_id and stats_verified) then
    raise exception 'Match statistics are verified and locked';
  end if;
  return old;
end;
$$;
create trigger pms_lock_delete before delete on public.player_match_stats
  for each row execute function public.prevent_locked_stat_delete();

create trigger audit_matches after insert or update or delete on public.matches
  for each row execute function public.audit_row_change();
create trigger audit_pms after insert or update or delete on public.player_match_stats
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------
-- Aggregates (verified stats only). security_invoker => RLS applies.
-- ---------------------------------------------------------------------
create view public.verified_match_stats with (security_invoker = true) as
select s.*, m.scheduled_at as match_date, m.player_of_match_id = s.player_id as is_player_of_match
from public.player_match_stats s
join public.matches m on m.id = s.match_id
where m.stats_verified;

create view public.player_career_stats with (security_invoker = true) as
with agg as (
  select
    player_id,
    count(*)::int as matches,
    count(*) filter (where batted)::int as innings,
    coalesce(sum(runs), 0)::int as runs,
    coalesce(sum(balls_faced), 0)::int as balls_faced,
    count(*) filter (where batted and is_out)::int as dismissals,
    coalesce(sum(fours), 0)::int as fours,
    coalesce(sum(sixes), 0)::int as sixes,
    count(*) filter (where runs >= 50 and runs < 100)::int as fifties,
    count(*) filter (where runs >= 100)::int as hundreds,
    coalesce(sum(balls_bowled), 0)::int as balls_bowled,
    coalesce(sum(runs_conceded), 0)::int as runs_conceded,
    coalesce(sum(wickets), 0)::int as wickets,
    coalesce(sum(maidens), 0)::int as maidens,
    coalesce(sum(catches), 0)::int as catches,
    coalesce(sum(stumpings), 0)::int as stumpings,
    coalesce(sum(run_outs), 0)::int as run_outs,
    coalesce(sum(hat_tricks), 0)::int as hat_tricks,
    count(*) filter (where is_player_of_match)::int as player_of_match_awards,
    count(distinct tournament_id)::int as tournaments
  from public.verified_match_stats
  group by player_id
)
select a.*,
  case when a.dismissals > 0 then round(a.runs::numeric / a.dismissals, 2) end as batting_average,
  case when a.balls_faced > 0 then round(a.runs::numeric * 100 / a.balls_faced, 2) end as strike_rate,
  case when a.balls_bowled > 0 then round(a.runs_conceded::numeric * 6 / a.balls_bowled, 2) end as economy,
  case when a.wickets > 0 then round(a.runs_conceded::numeric / a.wickets, 2) end as bowling_average,
  hs.runs as highest_score,
  hs.not_out as highest_score_not_out,
  bb.wickets as best_bowling_wickets,
  bb.runs_conceded as best_bowling_runs
from agg a
left join lateral (
  select v.runs, not v.is_out as not_out from public.verified_match_stats v
  where v.player_id = a.player_id and v.batted
  order by v.runs desc, v.is_out asc limit 1
) hs on true
left join lateral (
  select v.wickets, v.runs_conceded from public.verified_match_stats v
  where v.player_id = a.player_id and v.balls_bowled > 0
  order by v.wickets desc, v.runs_conceded asc limit 1
) bb on true;

create view public.player_tournament_stats with (security_invoker = true) as
with agg as (
  select
    tournament_id, player_id,
    count(*)::int as matches,
    count(*) filter (where batted)::int as innings,
    coalesce(sum(runs), 0)::int as runs,
    coalesce(sum(balls_faced), 0)::int as balls_faced,
    count(*) filter (where batted and is_out)::int as dismissals,
    coalesce(sum(fours), 0)::int as fours,
    coalesce(sum(sixes), 0)::int as sixes,
    coalesce(sum(balls_bowled), 0)::int as balls_bowled,
    coalesce(sum(runs_conceded), 0)::int as runs_conceded,
    coalesce(sum(wickets), 0)::int as wickets,
    coalesce(sum(catches), 0)::int as catches,
    coalesce(sum(stumpings), 0)::int as stumpings,
    coalesce(sum(run_outs), 0)::int as run_outs,
    count(*) filter (where is_player_of_match)::int as player_of_match_awards,
    max(runs)::int as highest_score
  from public.verified_match_stats
  group by tournament_id, player_id
)
select a.*,
  case when a.dismissals > 0 then round(a.runs::numeric / a.dismissals, 2) end as batting_average,
  case when a.balls_faced > 0 then round(a.runs::numeric * 100 / a.balls_faced, 2) end as strike_rate,
  case when a.balls_bowled > 0 then round(a.runs_conceded::numeric * 6 / a.balls_bowled, 2) end as economy,
  bb.wickets as best_bowling_wickets,
  bb.runs_conceded as best_bowling_runs
from agg a
left join lateral (
  select v.wickets, v.runs_conceded from public.verified_match_stats v
  where v.player_id = a.player_id and v.tournament_id = a.tournament_id and v.balls_bowled > 0
  order by v.wickets desc, v.runs_conceded asc limit 1
) bb on true;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.matches enable row level security;
alter table public.player_match_stats enable row level security;

create policy "matches readable" on public.matches for select
  using (public.is_tournament_visible(tournament_id) or public.is_tournament_scorer(tournament_id));
create policy "admins create matches" on public.matches for insert
  with check (public.is_tournament_admin(tournament_id));
create policy "scorers update matches" on public.matches for update
  using (public.is_tournament_scorer(tournament_id)) with check (public.is_tournament_scorer(tournament_id));
create policy "admins delete matches" on public.matches for delete
  using (public.is_tournament_admin(tournament_id) and not stats_verified);

-- Only scorer-guarded columns may be changed by scorers; verification is RPC-only.
create or replace function public.guard_match_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('app.verifying', true), '') <> 'on' then
    new.stats_verified := old.stats_verified;
    new.stats_verified_by := old.stats_verified_by;
    new.stats_verified_at := old.stats_verified_at;
  end if;
  if not public.is_tournament_admin(old.tournament_id) and auth.uid() is not null then
    -- scorers may only update live scoring fields
    new.tournament_id := old.tournament_id;
    new.team_a_id := old.team_a_id;
    new.team_b_id := old.team_b_id;
    new.scheduled_at := old.scheduled_at;
    new.match_no := old.match_no;
    new.stage := old.stage;
    new.venue := old.venue;
  end if;
  return new;
end;
$$;
create trigger matches_guard before update on public.matches
  for each row execute function public.guard_match_update();

create policy "stats readable" on public.player_match_stats for select
  using ((public.is_tournament_visible(tournament_id)
          and exists (select 1 from public.matches m where m.id = match_id and m.stats_verified))
         or public.is_tournament_scorer(tournament_id));
create policy "scorers insert stats" on public.player_match_stats for insert
  with check (public.is_tournament_scorer((select m.tournament_id from public.matches m where m.id = match_id)));
create policy "scorers update stats" on public.player_match_stats for update
  using (public.is_tournament_scorer(tournament_id)) with check (public.is_tournament_scorer(tournament_id));
create policy "scorers delete stats" on public.player_match_stats for delete
  using (public.is_tournament_scorer(tournament_id));

grant select on public.matches, public.player_match_stats, public.verified_match_stats,
  public.player_career_stats, public.player_tournament_stats to anon, authenticated;
grant insert, update, delete on public.matches, public.player_match_stats to authenticated;

-- Verify (publish) or unlock a match's statistics. Admin only.
create or replace function public.set_match_stats_verified(p_match uuid, p_verified boolean)
returns public.matches language plpgsql security definer set search_path = public as $$
declare
  v_m public.matches;
begin
  select * into v_m from public.matches where id = p_match for update;
  if not found or not public.is_tournament_admin(v_m.tournament_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_verified and not exists (select 1 from public.player_match_stats where match_id = p_match) then
    raise exception 'Enter player statistics before verifying';
  end if;
  perform set_config('app.verifying', 'on', true);
  update public.matches
     set stats_verified = p_verified,
         stats_verified_by = case when p_verified then auth.uid() end,
         stats_verified_at = case when p_verified then now() end,
         status = case when p_verified and status in ('scheduled', 'live') then 'completed'::match_status else status end
   where id = p_match returning * into v_m;
  perform set_config('app.verifying', 'off', true);
  return v_m;
end;
$$;
