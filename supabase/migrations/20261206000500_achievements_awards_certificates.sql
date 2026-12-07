-- =====================================================================
-- Achievements & badges, tournament awards, digital certificates.
-- Automatic achievements derive only from verified match data; others are
-- granted by tournament admins (audited).
-- =====================================================================

create type public.award_type as enum (
  'winner', 'runner_up', 'player_of_tournament', 'best_batsman', 'best_bowler', 'best_fielder'
);
create type public.certificate_type as enum (
  'participation', 'winner', 'runner_up', 'player_of_match', 'best_batsman', 'best_bowler', 'best_fielder', 'mvp'
);

create table public.achievements (
  code text primary key,
  name text not null,
  description text not null,
  icon text not null,
  tier text not null default 'gold' check (tier in ('bronze', 'silver', 'gold', 'platinum')),
  scope text not null check (scope in ('match', 'tournament', 'career')),
  is_automatic boolean not null default true,
  sort_order int not null default 0
);

insert into public.achievements (code, name, description, icon, tier, scope, is_automatic, sort_order) values
  ('century_club', 'Century Club', 'Scored 100 or more runs in a verified match', '💯', 'platinum', 'match', true, 1),
  ('half_century', 'Half Century', 'Scored 50–99 runs in a verified match', '🏏', 'gold', 'match', true, 2),
  ('hat_trick_hero', 'Hat-trick Hero', 'Took a hat-trick in a verified match', '🎩', 'platinum', 'match', true, 3),
  ('five_wicket_haul', 'Five-for', 'Took 5 or more wickets in a verified match', '🖐️', 'gold', 'match', true, 4),
  ('player_of_the_match', 'Player of the Match', 'Named Player of the Match', '⭐', 'gold', 'match', true, 5),
  ('fifty_matches', '50 Matches Played', 'Played 50 verified matches', '🎖️', 'platinum', 'career', true, 6),
  ('tournament_winner', 'Tournament Winner', 'Member of the tournament-winning squad', '🏆', 'platinum', 'tournament', true, 7),
  ('runner_up', 'Runner-up', 'Member of the runner-up squad', '🥈', 'silver', 'tournament', true, 8),
  ('most_valuable_player', 'Most Valuable Player', 'Named Player of the Tournament', '👑', 'platinum', 'tournament', true, 9),
  ('best_batsman', 'Best Batsman', 'Named best batsman of the tournament', '🔥', 'gold', 'tournament', true, 10),
  ('best_bowler', 'Best Bowler', 'Named best bowler of the tournament', '🎯', 'gold', 'tournament', true, 11),
  ('best_fielder', 'Best Fielder', 'Named best fielder of the tournament', '🧤', 'gold', 'tournament', true, 12),
  ('special_recognition', 'Special Recognition', 'Recognised by tournament organisers', '🌟', 'silver', 'tournament', false, 13);

create table public.player_achievements (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  achievement_code text not null references public.achievements (code),
  tournament_id uuid references public.tournaments (id) on delete cascade,
  match_id uuid references public.matches (id) on delete cascade,
  scope_key text generated always as (coalesce(match_id::text, tournament_id::text, 'career')) stored,
  awarded_by uuid references public.profiles (id) on delete set null,
  is_automatic boolean not null default true,
  note text,
  is_displayed boolean not null default true,
  awarded_at timestamptz not null default now(),
  unique (player_id, achievement_code, scope_key)
);
create index player_achievements_player_idx on public.player_achievements (player_id, awarded_at desc);

create table public.tournament_awards (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  award_type public.award_type not null,
  team_id uuid references public.teams (id) on delete cascade,
  player_id uuid references public.players (id) on delete cascade,
  citation text,
  awarded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tournament_id, award_type),
  check ((award_type in ('winner', 'runner_up') and team_id is not null and player_id is null)
      or (award_type not in ('winner', 'runner_up') and player_id is not null))
);

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  certificate_no text not null unique,
  certificate_type public.certificate_type not null,
  player_id uuid not null references public.players (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  match_id uuid references public.matches (id) on delete cascade,
  award_title text not null,
  player_name text not null,
  tournament_name text not null,
  issued_on date not null default current_date,
  issued_by uuid references public.profiles (id) on delete set null,
  revoked boolean not null default false,
  revoked_reason text,
  created_at timestamptz not null default now(),
  scope_key text generated always as (coalesce(match_id::text, 'tournament')) stored,
  unique (player_id, tournament_id, certificate_type, scope_key)
);
create index certificates_player_idx on public.certificates (player_id);

create or replace function public.generate_certificate_no()
returns text language sql volatile as $$
  select 'CERT-' || to_char(now(), 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
$$;

create or replace function public.issue_certificate(
  p_player uuid, p_tournament uuid, p_type public.certificate_type, p_title text, p_match uuid default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_tname text;
begin
  select full_name into v_name from public.players where id = p_player;
  select name into v_tname from public.tournaments where id = p_tournament;
  insert into public.certificates (certificate_no, certificate_type, player_id, tournament_id, match_id,
                                   award_title, player_name, tournament_name, issued_by)
  values (public.generate_certificate_no(), p_type, p_player, p_tournament, p_match, p_title, v_name, v_tname, auth.uid())
  on conflict (player_id, tournament_id, certificate_type, scope_key)
  do update set revoked = false, revoked_reason = null, award_title = excluded.award_title;
end;
$$;

-- Grant achievement (idempotent) ----------------------------------------
create or replace function public.grant_achievement(
  p_player uuid, p_code text, p_tournament uuid, p_match uuid, p_automatic boolean, p_note text default null
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  insert into public.player_achievements (player_id, achievement_code, tournament_id, match_id, is_automatic,
                                          awarded_by, note)
  values (p_player, p_code, p_tournament, p_match, p_automatic, case when p_automatic then null else auth.uid() end, p_note)
  on conflict (player_id, achievement_code, scope_key) do nothing
  returning id into v_id;
  return v_id is not null;
end;
$$;

-- Evaluate automatic achievements for a player from verified data.
create or replace function public.evaluate_player_achievements(p_player uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_count int := 0;
  r record;
  v_matches int;
begin
  for r in select * from public.verified_match_stats where player_id = p_player loop
    if r.runs >= 100 and public.grant_achievement(p_player, 'century_club', r.tournament_id, r.match_id, true) then v_count := v_count + 1; end if;
    if r.runs >= 50 and r.runs < 100 and public.grant_achievement(p_player, 'half_century', r.tournament_id, r.match_id, true) then v_count := v_count + 1; end if;
    if r.hat_tricks > 0 and public.grant_achievement(p_player, 'hat_trick_hero', r.tournament_id, r.match_id, true) then v_count := v_count + 1; end if;
    if r.wickets >= 5 and public.grant_achievement(p_player, 'five_wicket_haul', r.tournament_id, r.match_id, true) then v_count := v_count + 1; end if;
    if r.is_player_of_match and public.grant_achievement(p_player, 'player_of_the_match', r.tournament_id, r.match_id, true) then v_count := v_count + 1; end if;
  end loop;
  select count(*) into v_matches from public.verified_match_stats where player_id = p_player;
  if v_matches >= 50 and public.grant_achievement(p_player, 'fifty_matches', null, null, true) then v_count := v_count + 1; end if;
  return v_count;
end;
$$;

-- On verify: evaluate achievements + POTM certificate. On unlock: revoke
-- the automatic match-scoped achievements and POTM certificate.
create or replace function public.on_match_verification_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_player uuid;
begin
  if new.stats_verified = old.stats_verified then return new; end if;
  if new.stats_verified then
    for v_player in select player_id from public.player_match_stats where match_id = new.id loop
      perform public.evaluate_player_achievements(v_player);
    end loop;
    if new.player_of_match_id is not null then
      perform public.issue_certificate(new.player_of_match_id, new.tournament_id, 'player_of_match',
        'Player of the Match', new.id);
    end if;
  else
    delete from public.player_achievements where match_id = new.id and is_automatic;
    update public.certificates set revoked = true, revoked_reason = 'Match statistics under review'
     where match_id = new.id and certificate_type = 'player_of_match';
  end if;
  return new;
end;
$$;
create trigger matches_verification_change after update of stats_verified on public.matches
  for each row execute function public.on_match_verification_change();

-- Achievement unlocked notification
create or replace function public.notify_achievement()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_a public.achievements;
  v_code text;
begin
  select * into v_a from public.achievements where code = new.achievement_code;
  select player_code into v_code from public.players where id = new.player_id;
  perform public.notify_player(new.player_id, 'achievement', 'Achievement unlocked: ' || v_a.name,
    v_a.icon || ' ' || v_a.description, '/players/' || v_code, jsonb_build_object('achievement', v_a.code));
  return new;
end;
$$;
create trigger player_achievements_notify after insert on public.player_achievements
  for each row execute function public.notify_achievement();

create or replace function public.notify_certificate()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (old.revoked = new.revoked or new.revoked) then return new; end if;
  perform public.notify_player(new.player_id, 'certificate', 'Certificate issued: ' || new.award_title,
    new.tournament_name || ' — certificate ' || new.certificate_no, '/passport/certificates',
    jsonb_build_object('certificate_no', new.certificate_no));
  return new;
end;
$$;
create trigger certificates_notify after insert or update of revoked on public.certificates
  for each row execute function public.notify_certificate();

-- Tournament awards → achievements + certificates ------------------------
create or replace function public.set_tournament_award(
  p_tournament uuid, p_award public.award_type, p_team uuid, p_player uuid, p_citation text default null
) returns public.tournament_awards language plpgsql security definer set search_path = public as $$
declare
  v_row public.tournament_awards;
  v_prev public.tournament_awards;
  v_ach text;
  v_cert public.certificate_type;
  v_title text;
  v_player uuid;
begin
  if not public.is_tournament_admin(p_tournament) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_award in ('winner', 'runner_up') then
    if p_team is null or not exists (select 1 from public.teams where id = p_team and tournament_id = p_tournament) then
      raise exception 'Choose a team from this tournament';
    end if;
    p_player := null;
  else
    if p_player is null or not exists (select 1 from public.squad_players where player_id = p_player and tournament_id = p_tournament) then
      raise exception 'Choose a player from a squad in this tournament';
    end if;
    p_team := null;
  end if;

  v_ach := case p_award when 'winner' then 'tournament_winner' when 'runner_up' then 'runner_up'
                        when 'player_of_tournament' then 'most_valuable_player' else p_award::text end;
  v_cert := case p_award when 'player_of_tournament' then 'mvp'::certificate_type else p_award::text::certificate_type end;
  v_title := case p_award when 'winner' then 'Tournament Winner' when 'runner_up' then 'Runner-up'
                          when 'player_of_tournament' then 'Most Valuable Player' when 'best_batsman' then 'Best Batsman'
                          when 'best_bowler' then 'Best Bowler' else 'Best Fielder' end;

  -- revoke achievements/certificates from a previous holder
  select * into v_prev from public.tournament_awards where tournament_id = p_tournament and award_type = p_award;
  if found then
    delete from public.player_achievements where tournament_id = p_tournament and achievement_code = v_ach
      and match_id is null;
    update public.certificates set revoked = true, revoked_reason = 'Award reassigned'
     where tournament_id = p_tournament and certificate_type = v_cert;
  end if;

  insert into public.tournament_awards (tournament_id, award_type, team_id, player_id, citation, awarded_by)
  values (p_tournament, p_award, p_team, p_player, p_citation, auth.uid())
  on conflict (tournament_id, award_type) do update
    set team_id = excluded.team_id, player_id = excluded.player_id, citation = excluded.citation,
        awarded_by = excluded.awarded_by, created_at = now()
  returning * into v_row;

  for v_player in
    select p_player where p_player is not null
    union
    select s.player_id from public.squad_players s where p_team is not null and s.team_id = p_team
  loop
    perform public.grant_achievement(v_player, v_ach, p_tournament, null, true);
    perform public.issue_certificate(v_player, p_tournament, v_cert, v_title, null);
  end loop;
  return v_row;
end;
$$;

create or replace function public.remove_tournament_award(p_tournament uuid, p_award public.award_type)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_ach text := case p_award when 'winner' then 'tournament_winner' when 'runner_up' then 'runner_up'
                             when 'player_of_tournament' then 'most_valuable_player' else p_award::text end;
  v_cert public.certificate_type := case p_award when 'player_of_tournament' then 'mvp'::certificate_type
                                                 else p_award::text::certificate_type end;
begin
  if not public.is_tournament_admin(p_tournament) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  delete from public.tournament_awards where tournament_id = p_tournament and award_type = p_award;
  delete from public.player_achievements where tournament_id = p_tournament and achievement_code = v_ach and match_id is null;
  update public.certificates set revoked = true, revoked_reason = 'Award removed'
   where tournament_id = p_tournament and certificate_type = v_cert;
end;
$$;

-- Manual achievement by tournament admin (e.g. Special Recognition)
create or replace function public.award_manual_achievement(p_player uuid, p_tournament uuid, p_code text, p_note text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_tournament_admin(p_tournament) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if not exists (select 1 from public.registrations where player_id = p_player and tournament_id = p_tournament and status = 'approved') then
    raise exception 'Player is not part of this tournament';
  end if;
  if not exists (select 1 from public.achievements where code = p_code and not is_automatic) then
    raise exception 'This achievement is awarded automatically from verified data';
  end if;
  return public.grant_achievement(p_player, p_code, p_tournament, null, false, p_note);
end;
$$;

create or replace function public.revoke_achievement(p_achievement uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_row public.player_achievements;
begin
  select * into v_row from public.player_achievements where id = p_achievement;
  if not found or v_row.tournament_id is null or not public.is_tournament_admin(v_row.tournament_id) then
    if not public.is_platform_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  end if;
  delete from public.player_achievements where id = p_achievement;
end;
$$;

create or replace function public.issue_participation_certificates(p_tournament uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_count int := 0;
  v_player uuid;
begin
  if not public.is_tournament_admin(p_tournament) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  for v_player in select player_id from public.squad_players where tournament_id = p_tournament loop
    if not exists (select 1 from public.certificates where player_id = v_player and tournament_id = p_tournament
                   and certificate_type = 'participation' and not revoked) then
      perform public.issue_certificate(v_player, p_tournament, 'participation', 'Tournament Participation', null);
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

create or replace function public.revoke_certificate(p_certificate uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_c public.certificates;
begin
  select * into v_c from public.certificates where id = p_certificate;
  if not found or not public.is_tournament_admin(v_c.tournament_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  update public.certificates set revoked = true, revoked_reason = coalesce(nullif(trim(p_reason), ''), 'Revoked')
   where id = p_certificate;
end;
$$;

create trigger audit_player_achievements after insert or delete on public.player_achievements
  for each row execute function public.audit_row_change();
create trigger audit_tournament_awards after insert or update or delete on public.tournament_awards
  for each row execute function public.audit_row_change();
create trigger audit_certificates after insert or update on public.certificates
  for each row execute function public.audit_row_change();

-- RLS -------------------------------------------------------------------
alter table public.achievements enable row level security;
alter table public.player_achievements enable row level security;
alter table public.tournament_awards enable row level security;
alter table public.certificates enable row level security;

create policy "achievements catalog readable" on public.achievements for select using (true);
create policy "player achievements readable" on public.player_achievements for select
  using ((is_displayed and public.can_view_player(player_id)) or player_id = public.my_player_id()
         or (tournament_id is not null and public.is_tournament_admin(tournament_id)) or public.is_platform_admin());
create policy "players toggle display" on public.player_achievements for update
  using (player_id = public.my_player_id()) with check (player_id = public.my_player_id());

create or replace function public.guard_player_achievement_update()
returns trigger language plpgsql as $$
begin
  -- only the display flag may change via the API
  new.player_id := old.player_id; new.achievement_code := old.achievement_code;
  new.tournament_id := old.tournament_id; new.match_id := old.match_id; new.awarded_by := old.awarded_by;
  new.is_automatic := old.is_automatic; new.note := old.note; new.awarded_at := old.awarded_at;
  return new;
end;
$$;
create trigger player_achievements_guard before update on public.player_achievements
  for each row execute function public.guard_player_achievement_update();

create policy "awards readable" on public.tournament_awards for select using (public.is_tournament_visible(tournament_id));
-- certificates are publicly verifiable by number
create policy "certificates readable" on public.certificates for select using (true);

grant select on public.achievements, public.player_achievements, public.tournament_awards, public.certificates to anon, authenticated;
grant update on public.player_achievements to authenticated;
revoke execute on function public.grant_achievement(uuid, text, uuid, uuid, boolean, text) from public, anon, authenticated;
revoke execute on function public.issue_certificate(uuid, uuid, public.certificate_type, text, uuid) from public, anon, authenticated;
revoke execute on function public.evaluate_player_achievements(uuid) from public, anon, authenticated;
