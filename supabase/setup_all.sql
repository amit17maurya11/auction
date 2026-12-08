-- Combined setup: all migrations in order. Generated from supabase/migrations — do not edit by hand.

-- ===== 20261206000100_base_platform.sql =====
-- =====================================================================
-- Base platform: profiles, tournaments, player passports, registrations,
-- teams, live auction, audit logging.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.app_role as enum ('user', 'organizer', 'admin');
create type public.tournament_status as enum ('draft', 'registration', 'auction', 'ongoing', 'completed');
create type public.staff_role as enum ('admin', 'scorer');
create type public.playing_role as enum ('batsman', 'bowler', 'all_rounder', 'wicket_keeper');
create type public.batting_style as enum ('right_hand', 'left_hand');
create type public.bowling_style as enum (
  'none', 'right_arm_fast', 'right_arm_medium', 'right_arm_off_spin', 'right_arm_leg_spin',
  'left_arm_fast', 'left_arm_medium', 'left_arm_orthodox', 'left_arm_wrist_spin'
);
create type public.registration_status as enum (
  'pending_payment', 'payment_submitted', 'payment_verified', 'approved', 'rejected', 'withdrawn'
);
create type public.team_role as enum ('owner', 'manager', 'analyst');
create type public.auction_status as enum ('scheduled', 'live', 'paused', 'completed');
create type public.lot_status as enum ('queued', 'live', 'sold', 'unsold');

-- ---------------------------------------------------------------------
-- Settings (key/value, e.g. player id prefix)
-- ---------------------------------------------------------------------
create table public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (key, value) values ('player_code_prefix', 'SE');

-- ---------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text not null default '',
  phone text,
  avatar_url text,
  role public.app_role not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_email_idx on public.profiles (lower(email));

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'phone'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Users may not change their own role or email via the API.
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
     and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') then
    new.role := old.role;
    new.email := old.email;
  end if;
  return new;
end;
$$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------
-- Tournaments & staff
-- ---------------------------------------------------------------------
create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 3 and 120),
  description text,
  city text,
  venue text,
  format text not null default 'T20',
  start_date date,
  end_date date,
  status public.tournament_status not null default 'draft',
  is_public boolean not null default true,
  registration_open boolean not null default false,
  registration_fee bigint not null default 0 check (registration_fee >= 0),
  payment_instructions text,
  currency text not null default 'INR',
  team_budget bigint not null default 1000000 check (team_budget > 0),
  min_base_price bigint not null default 10000 check (min_base_price >= 0),
  min_squad_size int not null default 11 check (min_squad_size > 0),
  max_squad_size int not null default 16 check (max_squad_size >= min_squad_size),
  banner_url text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create trigger tournaments_touch before update on public.tournaments
  for each row execute function public.touch_updated_at();

create table public.tournament_staff (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.staff_role not null,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
create index tournament_staff_user_idx on public.tournament_staff (user_id);

-- ---------------------------------------------------------------------
-- Player Passport
-- ---------------------------------------------------------------------
create sequence public.player_code_seq start 1;

create table public.players (
  id uuid primary key default gen_random_uuid(),
  player_code text not null unique,
  user_id uuid unique references public.profiles (id) on delete set null,
  full_name text not null check (char_length(full_name) between 2 and 80),
  photo_url text,
  date_of_birth date,
  city text,
  playing_role public.playing_role not null,
  batting_style public.batting_style not null default 'right_hand',
  bowling_style public.bowling_style not null default 'none',
  bio text check (bio is null or char_length(bio) <= 1000),
  is_public boolean not null default true,
  is_verified boolean not null default false,
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index players_name_idx on public.players (lower(full_name));
create index players_role_idx on public.players (playing_role);
create index players_city_idx on public.players (lower(city));

create or replace function public.generate_player_code()
returns text language plpgsql security definer set search_path = public as $$
declare
  v_prefix text;
begin
  select value into v_prefix from public.app_settings where key = 'player_code_prefix';
  return coalesce(v_prefix, 'PL') || '-' || to_char(now(), 'YYYY') || '-' ||
         lpad(nextval('public.player_code_seq')::text, 5, '0');
end;
$$;

-- Player code is immutable and system generated; verification fields can
-- only be changed by verifiers; editing identity fields resets verification.
create or replace function public.players_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_is_admin boolean := exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
begin
  if tg_op = 'INSERT' then
    new.player_code := public.generate_player_code();
    if not v_is_admin then
      new.is_verified := false;
      new.verified_by := null;
      new.verified_at := null;
    end if;
    return new;
  end if;

  new.player_code := old.player_code;
  new.updated_at := now();
  if not v_is_admin and coalesce(current_setting('app.verifying', true), '') <> 'on' then
    new.user_id := old.user_id;
    new.is_verified := old.is_verified;
    new.verified_by := old.verified_by;
    new.verified_at := old.verified_at;
    if old.is_verified and (new.full_name is distinct from old.full_name
                            or new.date_of_birth is distinct from old.date_of_birth) then
      new.is_verified := false;
      new.verified_by := null;
      new.verified_at := null;
    end if;
  end if;
  return new;
end;
$$;
create trigger players_before_write before insert or update on public.players
  for each row execute function public.players_before_write();

-- ---------------------------------------------------------------------
-- Teams
-- ---------------------------------------------------------------------
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  short_name text check (short_name is null or char_length(short_name) <= 6),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  logo_url text,
  primary_color text default '#0f766e',
  owner_id uuid references public.profiles (id) on delete set null,
  budget bigint not null check (budget > 0),
  created_at timestamptz not null default now(),
  unique (tournament_id, slug),
  unique (tournament_id, name)
);
create index teams_owner_idx on public.teams (owner_id);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.team_role not null default 'manager',
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user_idx on public.team_members (user_id);

-- Keep owner_id mirrored into team_members.
create or replace function public.sync_team_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.owner_id is distinct from new.owner_id and old.owner_id is not null then
    delete from public.team_members where team_id = new.id and user_id = old.owner_id and role = 'owner';
  end if;
  if new.owner_id is not null then
    insert into public.team_members (team_id, user_id, role)
    values (new.id, new.owner_id, 'owner')
    on conflict (team_id, user_id) do update set role = 'owner';
  end if;
  return new;
end;
$$;
create trigger teams_sync_owner after insert or update of owner_id on public.teams
  for each row execute function public.sync_team_owner();

-- ---------------------------------------------------------------------
-- Registrations (players re-use their passport for each tournament)
-- ---------------------------------------------------------------------
create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  status public.registration_status not null default 'pending_payment',
  payment_reference text,
  payment_proof_path text,
  payment_submitted_at timestamptz,
  payment_verified_by uuid references public.profiles (id) on delete set null,
  payment_verified_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text,
  base_price bigint check (base_price is null or base_price >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tournament_id, player_id)
);
create index registrations_tournament_status_idx on public.registrations (tournament_id, status);
create index registrations_player_idx on public.registrations (player_id);
create trigger registrations_touch before update on public.registrations
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Auction
-- ---------------------------------------------------------------------
create table public.auctions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null unique references public.tournaments (id) on delete cascade,
  status public.auction_status not null default 'scheduled',
  scheduled_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  bid_increment bigint not null default 5000 check (bid_increment > 0),
  current_lot_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger auctions_touch before update on public.auctions
  for each row execute function public.touch_updated_at();

create table public.auction_lots (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references public.auctions (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  registration_id uuid not null unique references public.registrations (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  lot_order int not null,
  base_price bigint not null check (base_price >= 0),
  status public.lot_status not null default 'queued',
  current_bid bigint,
  current_team_id uuid references public.teams (id) on delete set null,
  sold_to_team_id uuid references public.teams (id) on delete set null,
  sold_price bigint,
  opened_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index auction_lots_auction_idx on public.auction_lots (auction_id, lot_order);
create index auction_lots_player_idx on public.auction_lots (player_id);
alter table public.auctions
  add constraint auctions_current_lot_fk foreign key (current_lot_id)
  references public.auction_lots (id) on delete set null;

create table public.bids (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references public.auction_lots (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  amount bigint not null check (amount > 0),
  bidder_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index bids_lot_idx on public.bids (lot_id, amount desc);

create table public.squad_players (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  lot_id uuid references public.auction_lots (id) on delete set null,
  price bigint not null default 0 check (price >= 0),
  acquired_via text not null default 'auction' check (acquired_via in ('auction', 'direct')),
  created_at timestamptz not null default now(),
  unique (tournament_id, player_id)
);
create index squad_players_team_idx on public.squad_players (team_id);
create index squad_players_player_idx on public.squad_players (player_id);

-- ---------------------------------------------------------------------
-- Audit logs (written only by triggers / security definer functions)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  tournament_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_tournament_idx on public.audit_logs (tournament_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

create or replace function public.log_audit(
  p_action text, p_entity_type text, p_entity_id text, p_tournament_id uuid, p_details jsonb default '{}'::jsonb
) returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, tournament_id, details)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, p_tournament_id, coalesce(p_details, '{}'::jsonb));
$$;

-- Generic row-change audit trigger. Records which columns changed.
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_changes jsonb := '{}'::jsonb;
  v_key text;
  v_tournament uuid;
begin
  if tg_op = 'UPDATE' then
    for v_key in select jsonb_object_keys(v_new) loop
      if v_key not in ('updated_at') and (v_new -> v_key) is distinct from (v_old -> v_key) then
        v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('from', v_old -> v_key, 'to', v_new -> v_key));
      end if;
    end loop;
    if v_changes = '{}'::jsonb then
      return null;
    end if;
  elsif tg_op = 'INSERT' then
    v_changes := v_new;
  else
    v_changes := v_old;
  end if;

  if v_row ? 'tournament_id' then
    v_tournament := nullif(v_row ->> 'tournament_id', '')::uuid;
  elsif tg_table_name = 'tournaments' then
    v_tournament := (v_row ->> 'id')::uuid;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, tournament_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'code', v_row ->> 'user_id'), v_tournament, v_changes);
  return null;
end;
$$;

create trigger audit_tournaments after insert or update or delete on public.tournaments
  for each row execute function public.audit_row_change();
create trigger audit_tournament_staff after insert or update or delete on public.tournament_staff
  for each row execute function public.audit_row_change();
create trigger audit_players after insert or update or delete on public.players
  for each row execute function public.audit_row_change();
create trigger audit_registrations after insert or update or delete on public.registrations
  for each row execute function public.audit_row_change();
create trigger audit_teams after insert or update or delete on public.teams
  for each row execute function public.audit_row_change();
create trigger audit_team_members after insert or update or delete on public.team_members
  for each row execute function public.audit_row_change();
create trigger audit_auctions after insert or update or delete on public.auctions
  for each row execute function public.audit_row_change();
create trigger audit_auction_lots after update or delete on public.auction_lots
  for each row execute function public.audit_row_change();
create trigger audit_bids after insert on public.bids
  for each row execute function public.audit_row_change();
create trigger audit_squad_players after insert or update or delete on public.squad_players
  for each row execute function public.audit_row_change();
create trigger audit_profiles after update of role on public.profiles
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------
-- Permission helpers (security definer => no RLS recursion)
-- ---------------------------------------------------------------------
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_tournament_admin(p_tournament uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    public.is_platform_admin()
    or exists (select 1 from public.tournaments t where t.id = p_tournament and t.created_by = auth.uid())
    or exists (select 1 from public.tournament_staff s
               where s.tournament_id = p_tournament and s.user_id = auth.uid() and s.role = 'admin')
  );
$$;

create or replace function public.is_tournament_scorer(p_tournament uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    public.is_tournament_admin(p_tournament)
    or exists (select 1 from public.tournament_staff s
               where s.tournament_id = p_tournament and s.user_id = auth.uid() and s.role = 'scorer')
  );
$$;

create or replace function public.is_team_member(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_members m where m.team_id = p_team and m.user_id = auth.uid());
$$;

create or replace function public.is_team_bidder(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_members m
                 where m.team_id = p_team and m.user_id = auth.uid() and m.role in ('owner', 'manager'));
$$;

create or replace function public.is_tournament_team_member(p_tournament uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.team_members m join public.teams t on t.id = m.team_id
                 where t.tournament_id = p_tournament and m.user_id = auth.uid());
$$;

create or replace function public.my_player_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.players where user_id = auth.uid();
$$;

create or replace function public.is_tournament_visible(p_tournament uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tournaments t where t.id = p_tournament
                 and ((t.is_public and t.status <> 'draft') or public.is_tournament_admin(t.id)
                      or public.is_tournament_team_member(t.id)));
$$;

-- Can the current user see a (possibly non-public) player passport?
create or replace function public.can_view_player(p_player uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.players p
    where p.id = p_player
      and (p.is_public or p.user_id = auth.uid() or public.is_platform_admin()
           or exists (select 1 from public.registrations r
                      where r.player_id = p.id
                        and (public.is_tournament_admin(r.tournament_id)
                             or public.is_tournament_team_member(r.tournament_id))))
  );
$$;

-- Remaining purse of a team.
create or replace function public.team_remaining_budget(p_team uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select t.budget - coalesce((select sum(price) from public.squad_players s where s.team_id = t.id), 0)
  from public.teams t where t.id = p_team;
$$;

-- ---------------------------------------------------------------------
-- Registration workflow RPCs
-- ---------------------------------------------------------------------
create or replace function public.register_for_tournament(p_tournament uuid)
returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_player uuid := public.my_player_id();
  v_t public.tournaments;
  v_reg public.registrations;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if v_player is null then raise exception 'Create your Player Passport before registering'; end if;
  select * into v_t from public.tournaments where id = p_tournament;
  if not found then raise exception 'Tournament not found'; end if;
  if not v_t.registration_open or v_t.status <> 'registration' then
    raise exception 'Registration is not open for this tournament';
  end if;

  select * into v_reg from public.registrations where tournament_id = p_tournament and player_id = v_player;
  if found then
    if v_reg.status = 'withdrawn' then
      update public.registrations
         set status = case when v_t.registration_fee > 0 then 'pending_payment'::registration_status
                           else 'payment_verified'::registration_status end,
             rejection_reason = null
       where id = v_reg.id returning * into v_reg;
      return v_reg;
    end if;
    raise exception 'You are already registered for this tournament';
  end if;

  insert into public.registrations (tournament_id, player_id, status, base_price)
  values (p_tournament, v_player,
          (case when v_t.registration_fee > 0 then 'pending_payment' else 'payment_verified' end)::registration_status,
          v_t.min_base_price)
  returning * into v_reg;
  return v_reg;
end;
$$;

create or replace function public.submit_registration_payment(p_registration uuid, p_reference text, p_proof_path text)
returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_reg public.registrations;
begin
  select * into v_reg from public.registrations where id = p_registration for update;
  if not found or v_reg.player_id is distinct from public.my_player_id() then
    raise exception 'Registration not found';
  end if;
  if v_reg.status not in ('pending_payment', 'payment_submitted') then
    raise exception 'Payment can no longer be updated for this registration';
  end if;
  if coalesce(trim(p_reference), '') = '' then raise exception 'Payment reference is required'; end if;
  if p_proof_path is not null and p_proof_path not like (auth.uid()::text || '/%') then
    raise exception 'Invalid payment proof path';
  end if;
  update public.registrations
     set status = 'payment_submitted', payment_reference = left(trim(p_reference), 120),
         payment_proof_path = coalesce(p_proof_path, payment_proof_path), payment_submitted_at = now()
   where id = p_registration returning * into v_reg;
  return v_reg;
end;
$$;

create or replace function public.withdraw_registration(p_registration uuid)
returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_reg public.registrations;
begin
  select * into v_reg from public.registrations where id = p_registration for update;
  if not found or v_reg.player_id is distinct from public.my_player_id() then
    raise exception 'Registration not found';
  end if;
  if exists (select 1 from public.auction_lots l where l.registration_id = v_reg.id and l.status <> 'queued') then
    raise exception 'You cannot withdraw after being auctioned';
  end if;
  delete from public.auction_lots where registration_id = v_reg.id and status = 'queued';
  update public.registrations set status = 'withdrawn' where id = p_registration returning * into v_reg;
  return v_reg;
end;
$$;

-- p_action: verify_payment | approve | reject | set_base_price
create or replace function public.review_registration(
  p_registration uuid, p_action text, p_reason text default null,
  p_base_price bigint default null, p_verify_identity boolean default false
) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_reg public.registrations;
begin
  select * into v_reg from public.registrations where id = p_registration for update;
  if not found or not public.is_tournament_admin(v_reg.tournament_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_base_price is not null and p_base_price < 0 then raise exception 'Invalid base price'; end if;

  if p_action = 'verify_payment' then
    if v_reg.status not in ('pending_payment', 'payment_submitted') then
      raise exception 'Payment is not awaiting verification';
    end if;
    update public.registrations set status = 'payment_verified', payment_verified_by = auth.uid(),
           payment_verified_at = now() where id = p_registration returning * into v_reg;
  elsif p_action = 'approve' then
    if v_reg.status not in ('payment_verified', 'rejected') then
      raise exception 'Payment must be verified before approval';
    end if;
    update public.registrations set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(),
           rejection_reason = null, base_price = coalesce(p_base_price, base_price)
     where id = p_registration returning * into v_reg;
    if p_verify_identity then
      perform set_config('app.verifying', 'on', true);
      update public.players set is_verified = true, verified_by = auth.uid(), verified_at = now()
       where id = v_reg.player_id and not is_verified;
      perform set_config('app.verifying', 'off', true);
    end if;
  elsif p_action = 'reject' then
    if v_reg.status = 'withdrawn' then raise exception 'Registration was withdrawn'; end if;
    if exists (select 1 from public.auction_lots l where l.registration_id = v_reg.id and l.status <> 'queued') then
      raise exception 'Player has already been auctioned';
    end if;
    delete from public.auction_lots where registration_id = v_reg.id;
    update public.registrations set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(),
           rejection_reason = nullif(trim(p_reason), '') where id = p_registration returning * into v_reg;
  elsif p_action = 'set_base_price' then
    if p_base_price is null then raise exception 'Base price required'; end if;
    update public.registrations set base_price = p_base_price where id = p_registration returning * into v_reg;
    update public.auction_lots set base_price = p_base_price where registration_id = p_registration and status = 'queued';
  else
    raise exception 'Unknown action %', p_action;
  end if;
  return v_reg;
end;
$$;

-- Platform-level passport verification.
create or replace function public.set_player_verified(p_player uuid, p_verified boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_platform_admin() or exists (
      select 1 from public.registrations r where r.player_id = p_player and public.is_tournament_admin(r.tournament_id))) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  perform set_config('app.verifying', 'on', true);
  update public.players
     set is_verified = p_verified,
         verified_by = case when p_verified then auth.uid() end,
         verified_at = case when p_verified then now() end
   where id = p_player;
  perform set_config('app.verifying', 'off', true);
end;
$$;

-- Look up a registered user by email (admins / team owners adding people).
create or replace function public.find_user_by_email(p_email text)
returns table (id uuid, full_name text, email text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_platform_admin()
          or exists (select 1 from public.profiles where id = auth.uid() and role in ('organizer', 'admin'))
          or exists (select 1 from public.tournament_staff where user_id = auth.uid() and role = 'admin')
          or exists (select 1 from public.team_members where user_id = auth.uid() and role = 'owner')) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return query select p.id, p.full_name, p.email from public.profiles p
               where lower(p.email) = lower(trim(p_email)) limit 1;
end;
$$;

-- ---------------------------------------------------------------------
-- Auction RPCs
-- ---------------------------------------------------------------------
create or replace function public.generate_auction_lots(p_tournament uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_auction public.auctions;
  v_start int;
  v_count int;
begin
  if not public.is_tournament_admin(p_tournament) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select * into v_auction from public.auctions where tournament_id = p_tournament;
  if not found then
    insert into public.auctions (tournament_id) values (p_tournament) returning * into v_auction;
  end if;
  if v_auction.status = 'completed' then raise exception 'Auction already completed'; end if;

  select coalesce(max(lot_order), 0) into v_start from public.auction_lots where auction_id = v_auction.id;

  with candidates as (
    select r.id as registration_id, r.player_id,
           coalesce(r.base_price, t.min_base_price) as base_price,
           row_number() over (order by p.playing_role, coalesce(r.base_price, t.min_base_price) desc, random()) as rn
    from public.registrations r
    join public.players p on p.id = r.player_id
    join public.tournaments t on t.id = r.tournament_id
    where r.tournament_id = p_tournament and r.status = 'approved'
      and not exists (select 1 from public.auction_lots l where l.registration_id = r.id)
      and not exists (select 1 from public.squad_players s where s.tournament_id = p_tournament and s.player_id = r.player_id)
  )
  insert into public.auction_lots (auction_id, tournament_id, registration_id, player_id, lot_order, base_price)
  select v_auction.id, p_tournament, registration_id, player_id, v_start + rn, base_price from candidates;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- p_status: scheduled | live | paused | completed
create or replace function public.set_auction_status(p_tournament uuid, p_status public.auction_status, p_scheduled_at timestamptz default null)
returns public.auctions language plpgsql security definer set search_path = public as $$
declare
  v_a public.auctions;
begin
  if not public.is_tournament_admin(p_tournament) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select * into v_a from public.auctions where tournament_id = p_tournament for update;
  if not found then
    insert into public.auctions (tournament_id) values (p_tournament) returning * into v_a;
  end if;
  if v_a.status = 'completed' and p_status <> 'completed' then
    raise exception 'Auction already completed';
  end if;
  if p_status = 'completed' and exists (select 1 from public.auction_lots where auction_id = v_a.id and status = 'live') then
    raise exception 'Close the live lot before completing the auction';
  end if;
  update public.auctions
     set status = p_status,
         scheduled_at = coalesce(p_scheduled_at, scheduled_at),
         started_at = case when p_status = 'live' and started_at is null then now() else started_at end,
         ended_at = case when p_status = 'completed' then now() else ended_at end
   where id = v_a.id returning * into v_a;
  if p_status = 'live' then
    update public.tournaments set status = 'auction' where id = p_tournament and status in ('draft', 'registration');
  elsif p_status = 'completed' then
    update public.tournaments set status = 'ongoing' where id = p_tournament and status = 'auction';
  end if;
  return v_a;
end;
$$;

create or replace function public.open_lot(p_lot uuid)
returns public.auction_lots language plpgsql security definer set search_path = public as $$
declare
  v_lot public.auction_lots;
  v_a public.auctions;
begin
  select * into v_lot from public.auction_lots where id = p_lot for update;
  if not found or not public.is_tournament_admin(v_lot.tournament_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select * into v_a from public.auctions where id = v_lot.auction_id for update;
  if v_a.status <> 'live' then raise exception 'Auction is not live'; end if;
  if v_lot.status not in ('queued', 'unsold') then raise exception 'Lot cannot be opened'; end if;
  if exists (select 1 from public.auction_lots where auction_id = v_a.id and status = 'live') then
    raise exception 'Another lot is already live';
  end if;
  delete from public.bids where lot_id = p_lot;
  update public.auction_lots set status = 'live', opened_at = now(), closed_at = null,
         current_bid = null, current_team_id = null
   where id = p_lot returning * into v_lot;
  update public.auctions set current_lot_id = p_lot where id = v_a.id;
  return v_lot;
end;
$$;

create or replace function public.place_bid(p_lot uuid, p_team uuid, p_amount bigint)
returns public.bids language plpgsql security definer set search_path = public as $$
declare
  v_lot public.auction_lots;
  v_a public.auctions;
  v_t public.tournaments;
  v_team public.teams;
  v_squad int;
  v_remaining bigint;
  v_reserve bigint;
  v_min bigint;
  v_bid public.bids;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into v_lot from public.auction_lots where id = p_lot for update;
  if not found then raise exception 'Lot not found'; end if;
  select * into v_team from public.teams where id = p_team;
  if not found or v_team.tournament_id <> v_lot.tournament_id then raise exception 'Team not in this tournament'; end if;
  if not public.is_team_bidder(p_team) then raise exception 'Only team owners or managers can bid' using errcode = '42501'; end if;
  select * into v_a from public.auctions where id = v_lot.auction_id;
  if v_a.status <> 'live' then raise exception 'Auction is not live'; end if;
  if v_lot.status <> 'live' then raise exception 'Bidding is closed for this player'; end if;
  if v_lot.current_team_id = p_team then raise exception 'You already hold the highest bid'; end if;

  v_min := case when v_lot.current_bid is null then v_lot.base_price else v_lot.current_bid + v_a.bid_increment end;
  if p_amount < v_min then raise exception 'Bid must be at least %', v_min; end if;

  select * into v_t from public.tournaments where id = v_lot.tournament_id;
  select count(*) into v_squad from public.squad_players where team_id = p_team;
  if v_squad >= v_t.max_squad_size then raise exception 'Squad is full'; end if;
  v_remaining := public.team_remaining_budget(p_team);
  -- keep enough purse to fill the minimum squad at minimum base price
  v_reserve := greatest(v_t.min_squad_size - v_squad - 1, 0) * v_t.min_base_price;
  if p_amount > v_remaining - v_reserve then
    raise exception 'Insufficient budget: max allowed bid is %', greatest(v_remaining - v_reserve, 0);
  end if;

  insert into public.bids (lot_id, tournament_id, team_id, amount, bidder_id)
  values (p_lot, v_lot.tournament_id, p_team, p_amount, auth.uid()) returning * into v_bid;
  update public.auction_lots set current_bid = p_amount, current_team_id = p_team where id = p_lot;
  return v_bid;
end;
$$;

-- p_result: sold | unsold
create or replace function public.close_lot(p_lot uuid, p_result text)
returns public.auction_lots language plpgsql security definer set search_path = public as $$
declare
  v_lot public.auction_lots;
begin
  select * into v_lot from public.auction_lots where id = p_lot for update;
  if not found or not public.is_tournament_admin(v_lot.tournament_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if v_lot.status <> 'live' then raise exception 'Lot is not live'; end if;

  if p_result = 'sold' then
    if v_lot.current_team_id is null then raise exception 'No bids placed; mark as unsold instead'; end if;
    update public.auction_lots set status = 'sold', sold_to_team_id = current_team_id, sold_price = current_bid,
           closed_at = now() where id = p_lot returning * into v_lot;
    insert into public.squad_players (tournament_id, team_id, player_id, lot_id, price, acquired_via)
    values (v_lot.tournament_id, v_lot.sold_to_team_id, v_lot.player_id, v_lot.id, v_lot.sold_price, 'auction');
  elsif p_result = 'unsold' then
    update public.auction_lots set status = 'unsold', closed_at = now(), current_bid = null, current_team_id = null
     where id = p_lot returning * into v_lot;
  else
    raise exception 'Unknown result %', p_result;
  end if;
  update public.auctions set current_lot_id = null where id = v_lot.auction_id;
  return v_lot;
end;
$$;

-- Direct (non-auction) assignment of a player to a team, e.g. retained/icon players.
create or replace function public.assign_player_to_team(p_registration uuid, p_team uuid, p_price bigint)
returns public.squad_players language plpgsql security definer set search_path = public as $$
declare
  v_reg public.registrations;
  v_team public.teams;
  v_row public.squad_players;
begin
  select * into v_reg from public.registrations where id = p_registration;
  if not found or not public.is_tournament_admin(v_reg.tournament_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if v_reg.status <> 'approved' then raise exception 'Only approved players can be assigned'; end if;
  select * into v_team from public.teams where id = p_team and tournament_id = v_reg.tournament_id;
  if not found then raise exception 'Team not in this tournament'; end if;
  if coalesce(p_price, 0) < 0 or coalesce(p_price, 0) > public.team_remaining_budget(p_team) then
    raise exception 'Price exceeds the team budget';
  end if;
  if exists (select 1 from public.auction_lots where registration_id = p_registration and status = 'live') then
    raise exception 'Player is currently live in the auction';
  end if;
  delete from public.auction_lots where registration_id = p_registration and status in ('queued', 'unsold');
  insert into public.squad_players (tournament_id, team_id, player_id, price, acquired_via)
  values (v_reg.tournament_id, p_team, v_reg.player_id, coalesce(p_price, 0), 'direct')
  returning * into v_row;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_staff enable row level security;
alter table public.players enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.registrations enable row level security;
alter table public.auctions enable row level security;
alter table public.auction_lots enable row level security;
alter table public.bids enable row level security;
alter table public.squad_players enable row level security;
alter table public.audit_logs enable row level security;

create policy "settings readable" on public.app_settings for select using (true);
create policy "settings admin write" on public.app_settings for all
  using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy "own profile" on public.profiles for select using (id = auth.uid() or public.is_platform_admin());
create policy "update own profile" on public.profiles for update
  using (id = auth.uid() or public.is_platform_admin()) with check (id = auth.uid() or public.is_platform_admin());

create policy "tournaments readable" on public.tournaments for select
  using ((is_public and status <> 'draft') or public.is_tournament_admin(id) or public.is_tournament_team_member(id)
         or public.is_tournament_scorer(id));
create policy "organizers create tournaments" on public.tournaments for insert
  with check (created_by = auth.uid()
              and exists (select 1 from public.profiles where id = auth.uid() and role in ('organizer', 'admin')));
create policy "admins update tournaments" on public.tournaments for update
  using (public.is_tournament_admin(id)) with check (public.is_tournament_admin(id));
create policy "admins delete tournaments" on public.tournaments for delete
  using (public.is_platform_admin() or created_by = auth.uid());

create policy "staff readable" on public.tournament_staff for select
  using (user_id = auth.uid() or public.is_tournament_admin(tournament_id));
create policy "admins manage staff" on public.tournament_staff for all
  using (public.is_tournament_admin(tournament_id)) with check (public.is_tournament_admin(tournament_id));

create policy "players readable" on public.players for select using (public.can_view_player(id));
create policy "create own passport" on public.players for insert
  with check (user_id = auth.uid() and not exists (select 1 from public.players p where p.user_id = auth.uid()));
create policy "update own passport" on public.players for update
  using (user_id = auth.uid() or public.is_platform_admin())
  with check (user_id = auth.uid() or public.is_platform_admin());

create policy "teams readable" on public.teams for select using (public.is_tournament_visible(tournament_id));
create policy "admins manage teams" on public.teams for all
  using (public.is_tournament_admin(tournament_id)) with check (public.is_tournament_admin(tournament_id));
create policy "owners update team branding" on public.teams for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- prevent owners from changing budget / owner / tournament
create or replace function public.guard_team_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_tournament_admin(old.tournament_id) then
    new.budget := old.budget;
    new.owner_id := old.owner_id;
    new.tournament_id := old.tournament_id;
    new.slug := old.slug;
  end if;
  return new;
end;
$$;
create trigger teams_guard before update on public.teams
  for each row execute function public.guard_team_update();

create policy "team members readable" on public.team_members for select
  using (public.is_team_member(team_id)
         or exists (select 1 from public.teams t where t.id = team_id and public.is_tournament_admin(t.tournament_id)));
create policy "owners manage members" on public.team_members for insert
  with check (role <> 'owner' and exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid()));
create policy "owners remove members" on public.team_members for delete
  using (role <> 'owner' and (exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
                               or user_id = auth.uid()));
create policy "admins manage members" on public.team_members for all
  using (exists (select 1 from public.teams t where t.id = team_id and public.is_tournament_admin(t.tournament_id)))
  with check (exists (select 1 from public.teams t where t.id = team_id and public.is_tournament_admin(t.tournament_id)));

-- Registrations: written only via RPCs. Approved registrations are public.
create policy "registrations readable" on public.registrations for select
  using (player_id = public.my_player_id()
         or public.is_tournament_admin(tournament_id)
         or public.is_tournament_team_member(tournament_id)
         or (status = 'approved' and public.is_tournament_visible(tournament_id)));

create policy "auctions readable" on public.auctions for select using (public.is_tournament_visible(tournament_id));
create policy "admins edit auctions" on public.auctions for update
  using (public.is_tournament_admin(tournament_id)) with check (public.is_tournament_admin(tournament_id));
create policy "lots readable" on public.auction_lots for select using (public.is_tournament_visible(tournament_id));
create policy "admins reorder lots" on public.auction_lots for update
  using (public.is_tournament_admin(tournament_id)) with check (public.is_tournament_admin(tournament_id));
create policy "admins delete queued lots" on public.auction_lots for delete
  using (public.is_tournament_admin(tournament_id) and status = 'queued');
create policy "bids readable" on public.bids for select using (public.is_tournament_visible(tournament_id));
create policy "squads readable" on public.squad_players for select using (public.is_tournament_visible(tournament_id));
create policy "admins remove squad players" on public.squad_players for delete
  using (public.is_tournament_admin(tournament_id));

-- prevent direct lot edits from changing outcome columns
-- security INVOKER on purpose: current_user must be the API role for direct
-- updates, while the security-definer auction RPCs run as the owner.
create or replace function public.guard_lot_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if pg_trigger_depth() = 1 and current_user not in ('postgres', 'supabase_admin', 'service_role') then
    -- direct API updates may only reorder or reprice queued lots
    if old.status <> 'queued' or new.status <> old.status or new.sold_price is distinct from old.sold_price
       or new.sold_to_team_id is distinct from old.sold_to_team_id or new.current_bid is distinct from old.current_bid
       or new.current_team_id is distinct from old.current_team_id or new.player_id <> old.player_id
       or new.registration_id <> old.registration_id then
      raise exception 'Use auction controls to change lot status';
    end if;
  end if;
  return new;
end;
$$;
create trigger auction_lots_guard before update on public.auction_lots
  for each row execute function public.guard_lot_update();

create policy "audit readable by admins" on public.audit_logs for select
  using (public.is_platform_admin() or (tournament_id is not null and public.is_tournament_admin(tournament_id)));

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on public.profiles, public.tournaments, public.tournament_staff, public.players,
  public.teams, public.team_members, public.auctions, public.auction_lots, public.squad_players, public.app_settings
  to authenticated;
revoke insert, update, delete on public.registrations, public.bids, public.audit_logs from anon, authenticated;
grant usage on sequence public.player_code_seq to authenticated;

revoke execute on function public.log_audit(text, text, text, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.generate_player_code() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Profiles of co-team-members / tournament staff are visible to each other
-- and to tournament admins (names + email only are used by the app).
create or replace function public.can_view_profile(p_profile uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_profile = auth.uid() or public.is_platform_admin()
    or exists (select 1 from public.team_members a join public.team_members b on a.team_id = b.team_id
               where a.user_id = auth.uid() and b.user_id = p_profile)
    or exists (select 1 from public.team_members m join public.teams t on t.id = m.team_id
               where m.user_id = p_profile and public.is_tournament_admin(t.tournament_id))
    or exists (select 1 from public.tournament_staff s
               where s.user_id = p_profile and public.is_tournament_admin(s.tournament_id));
$$;
drop policy "own profile" on public.profiles;
create policy "profiles readable" on public.profiles for select using (public.can_view_profile(id));

-- ===== 20261206000200_player_statistics.sql =====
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

-- ===== 20261206000300_team_planner_shortlists.sql =====
-- =====================================================================
-- Team Builder / Squad Planner and private Player Shortlists.
-- Visible only to members of the owning team (and never to other teams).
-- =====================================================================

create table public.team_role_requirements (
  team_id uuid not null references public.teams (id) on delete cascade,
  playing_role public.playing_role not null,
  min_count int not null default 0 check (min_count between 0 and 30),
  target_count int not null default 0 check (target_count between 0 and 30),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (team_id, playing_role),
  check (target_count >= min_count)
);

create table public.shortlists (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  note text check (note is null or char_length(note) <= 2000),
  priority smallint not null default 2 check (priority between 1 and 3), -- 1 = high
  max_bid bigint check (max_bid is null or max_bid >= 0),
  in_desired_squad boolean not null default false,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, player_id)
);
create index shortlists_team_idx on public.shortlists (team_id, priority);
create trigger shortlists_touch before update on public.shortlists
  for each row execute function public.touch_updated_at();

-- Only players registered (approved) in the team's tournament can be shortlisted.
create or replace function public.validate_shortlist()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.team_id := old.team_id;
    new.player_id := old.player_id;
    new.added_by := old.added_by;
  else
    new.added_by := coalesce(auth.uid(), new.added_by);
  end if;
  if not exists (
    select 1 from public.registrations r join public.teams t on t.tournament_id = r.tournament_id
    where t.id = new.team_id and r.player_id = new.player_id and r.status = 'approved') then
    raise exception 'Player is not an approved registrant of this tournament';
  end if;
  return new;
end;
$$;
create trigger shortlists_validate before insert or update on public.shortlists
  for each row execute function public.validate_shortlist();

alter table public.team_role_requirements enable row level security;
alter table public.shortlists enable row level security;

create policy "team reads requirements" on public.team_role_requirements for select
  using (public.is_team_member(team_id));
create policy "team writes requirements" on public.team_role_requirements for all
  using (public.is_team_bidder(team_id)) with check (public.is_team_bidder(team_id));

create policy "team reads shortlist" on public.shortlists for select using (public.is_team_member(team_id));
create policy "team adds shortlist" on public.shortlists for insert with check (public.is_team_member(team_id));
create policy "team edits shortlist" on public.shortlists for update
  using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));
create policy "team removes shortlist" on public.shortlists for delete using (public.is_team_member(team_id));

grant select, insert, update, delete on public.team_role_requirements, public.shortlists to authenticated;
revoke all on public.team_role_requirements, public.shortlists from anon;

-- ===== 20261206000400_notifications.sql =====
-- =====================================================================
-- In-app notifications + per-type preferences. Notifications are created
-- by database triggers so every code path (RPCs, admin edits) emits them.
-- =====================================================================

create table public.notification_types (
  code text primary key,
  label text not null,
  description text not null,
  sort_order int not null default 0
);
insert into public.notification_types (code, label, description, sort_order) values
  ('registration_confirmation', 'Registration confirmation', 'When you register for a tournament', 1),
  ('payment_verification', 'Payment verification', 'When your registration payment is verified', 2),
  ('registration_review', 'Registration approval', 'When your registration is approved or rejected', 3),
  ('auction_schedule', 'Auction date', 'When an auction you are part of is scheduled or rescheduled', 4),
  ('auction_status', 'Auction status', 'When the auction goes live, pauses or completes', 5),
  ('auction_result', 'Sold / unsold', 'When you are sold or go unsold in an auction', 6),
  ('team_assignment', 'Team assignment', 'When you are added to a team squad or team staff', 7),
  ('match_schedule', 'Match schedule', 'When your team''s matches are scheduled or changed', 8),
  ('match_result', 'Match results', 'When your team''s match result is published', 9),
  ('achievement', 'Achievement unlocked', 'When you earn a badge or award', 10),
  ('video_moderation', 'Highlight moderation', 'When your highlight video is approved or rejected', 11),
  ('certificate', 'Certificates', 'When a certificate is issued to you', 12);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null references public.notification_types (code),
  title text not null,
  body text,
  link text,
  metadata jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.notification_preferences (
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null references public.notification_types (code),
  in_app boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, type)
);

-- Core emitter. Respects preferences. Not callable by API clients.
create or replace function public.notify_user(
  p_user uuid, p_type text, p_title text, p_body text, p_link text, p_metadata jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null then return; end if;
  if exists (select 1 from public.notification_preferences
             where user_id = p_user and type = p_type and not in_app) then
    return;
  end if;
  insert into public.notifications (user_id, type, title, body, link, metadata)
  values (p_user, p_type, p_title, p_body, p_link, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

create or replace function public.notify_player(
  p_player uuid, p_type text, p_title text, p_body text, p_link text, p_metadata jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_user((select user_id from public.players where id = p_player),
                             p_type, p_title, p_body, p_link, p_metadata);
end;
$$;

-- Registration lifecycle -------------------------------------------------
create or replace function public.notify_registration_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_t public.tournaments;
  v_link text;
begin
  select * into v_t from public.tournaments where id = new.tournament_id;
  v_link := '/dashboard';
  if tg_op = 'INSERT' or (old.status = 'withdrawn' and new.status <> 'withdrawn') then
    perform public.notify_player(new.player_id, 'registration_confirmation',
      'Registered for ' || v_t.name,
      case when new.status = 'pending_payment'
           then 'Your registration is received. Submit your payment reference to complete it.'
           else 'Your registration is received and awaiting organiser approval.' end,
      v_link, jsonb_build_object('tournament_id', v_t.id));
    return new;
  end if;
  if new.status = old.status then return new; end if;
  if new.status = 'payment_verified' then
    perform public.notify_player(new.player_id, 'payment_verification', 'Payment verified',
      'Your payment for ' || v_t.name || ' has been verified.', v_link, jsonb_build_object('tournament_id', v_t.id));
  elsif new.status = 'approved' then
    perform public.notify_player(new.player_id, 'registration_review', 'Registration approved',
      'You are approved for ' || v_t.name || '. You will be included in the auction pool.',
      '/tournaments/' || v_t.slug, jsonb_build_object('tournament_id', v_t.id));
  elsif new.status = 'rejected' then
    perform public.notify_player(new.player_id, 'registration_review', 'Registration not approved',
      coalesce('Reason: ' || new.rejection_reason, 'Your registration for ' || v_t.name || ' was not approved.'),
      v_link, jsonb_build_object('tournament_id', v_t.id));
  end if;
  return new;
end;
$$;
create trigger registrations_notify after insert or update of status on public.registrations
  for each row execute function public.notify_registration_change();

-- Auction schedule / status ----------------------------------------------
create or replace function public.notify_auction_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_t public.tournaments;
  v_user uuid;
  v_type text;
  v_title text;
  v_body text;
begin
  select * into v_t from public.tournaments where id = new.tournament_id;
  if new.scheduled_at is distinct from old.scheduled_at and new.scheduled_at is not null then
    v_type := 'auction_schedule';
    v_title := 'Auction scheduled: ' || v_t.name;
    v_body := 'The auction is scheduled for ' || to_char(new.scheduled_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') || ' IST.';
  elsif new.status is distinct from old.status then
    v_type := 'auction_status';
    v_title := 'Auction ' || case new.status when 'live' then 'is LIVE' when 'paused' then 'paused'
                                             when 'completed' then 'completed' else 'rescheduled' end || ': ' || v_t.name;
    v_body := case new.status when 'live' then 'Bidding has started. Follow it live.'
                              when 'completed' then 'The auction is complete. Check final squads.'
                              else 'The auction status changed to ' || new.status::text || '.' end;
  else
    return new;
  end if;

  for v_user in
    select distinct p.user_id from public.registrations r join public.players p on p.id = r.player_id
    where r.tournament_id = new.tournament_id and r.status = 'approved' and p.user_id is not null
    union
    select distinct m.user_id from public.team_members m join public.teams t on t.id = m.team_id
    where t.tournament_id = new.tournament_id
  loop
    perform public.notify_user(v_user, v_type, v_title, v_body, '/tournaments/' || v_t.slug || '/auction',
                               jsonb_build_object('tournament_id', v_t.id));
  end loop;
  return new;
end;
$$;
create trigger auctions_notify after update on public.auctions
  for each row execute function public.notify_auction_change();

-- Sold / unsold -----------------------------------------------------------
create or replace function public.notify_lot_result()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_t public.tournaments;
  v_team text;
begin
  if new.status = old.status or new.status not in ('sold', 'unsold') then return new; end if;
  select * into v_t from public.tournaments where id = new.tournament_id;
  if new.status = 'sold' then
    select name into v_team from public.teams where id = new.sold_to_team_id;
    perform public.notify_player(new.player_id, 'auction_result', 'SOLD to ' || coalesce(v_team, 'a team'),
      'You were bought for ' || coalesce(new.sold_price, 0) || ' ' || v_t.currency || ' in ' || v_t.name || '.',
      '/tournaments/' || v_t.slug || '/auction', jsonb_build_object('tournament_id', v_t.id, 'team_id', new.sold_to_team_id));
  else
    perform public.notify_player(new.player_id, 'auction_result', 'Unsold in ' || v_t.name,
      'You went unsold in this round. You may be re-auctioned later.',
      '/tournaments/' || v_t.slug || '/auction', jsonb_build_object('tournament_id', v_t.id));
  end if;
  return new;
end;
$$;
create trigger lots_notify after update of status on public.auction_lots
  for each row execute function public.notify_lot_result();

-- Team assignment (squad or staff) ---------------------------------------
create or replace function public.notify_squad_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_team public.teams;
  v_t public.tournaments;
begin
  select * into v_team from public.teams where id = new.team_id;
  select * into v_t from public.tournaments where id = new.tournament_id;
  perform public.notify_player(new.player_id, 'team_assignment', 'Welcome to ' || v_team.name,
    'You are now part of ' || v_team.name || ' for ' || v_t.name || '.',
    '/tournaments/' || v_t.slug || '/teams/' || v_team.slug,
    jsonb_build_object('tournament_id', v_t.id, 'team_id', v_team.id));
  return new;
end;
$$;
create trigger squad_notify after insert on public.squad_players
  for each row execute function public.notify_squad_assignment();

create or replace function public.notify_team_member_added()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_team public.teams;
begin
  if new.user_id = auth.uid() then return new; end if;
  select * into v_team from public.teams where id = new.team_id;
  perform public.notify_user(new.user_id, 'team_assignment', 'Added to ' || v_team.name,
    'You were added as ' || new.role::text || ' of ' || v_team.name || '.', '/teams/' || v_team.id,
    jsonb_build_object('team_id', v_team.id));
  return new;
end;
$$;
create trigger team_members_notify after insert on public.team_members
  for each row execute function public.notify_team_member_added();

-- Match schedule & result --------------------------------------------------
create or replace function public.notify_match_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_t public.tournaments;
  v_a text;
  v_b text;
  v_user uuid;
  v_type text;
  v_title text;
  v_body text;
begin
  select * into v_t from public.tournaments where id = new.tournament_id;
  select name into v_a from public.teams where id = new.team_a_id;
  select name into v_b from public.teams where id = new.team_b_id;
  if tg_op = 'INSERT' or new.scheduled_at is distinct from old.scheduled_at then
    v_type := 'match_schedule';
    v_title := case when tg_op = 'INSERT' then 'Match scheduled' else 'Match rescheduled' end || ': ' || v_a || ' vs ' || v_b;
    v_body := to_char(new.scheduled_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') || ' IST'
              || coalesce(' at ' || new.venue, '');
  elsif new.status = 'completed' and old.status <> 'completed' then
    v_type := 'match_result';
    v_title := 'Result: ' || v_a || ' vs ' || v_b;
    v_body := coalesce(new.result_text, 'The match is complete.');
  else
    return new;
  end if;
  for v_user in
    select distinct p.user_id from public.squad_players s join public.players p on p.id = s.player_id
    where s.team_id in (new.team_a_id, new.team_b_id) and p.user_id is not null
    union
    select distinct m.user_id from public.team_members m where m.team_id in (new.team_a_id, new.team_b_id)
  loop
    perform public.notify_user(v_user, v_type, v_title, v_body, '/tournaments/' || v_t.slug || '/matches',
                               jsonb_build_object('tournament_id', v_t.id, 'match_id', new.id));
  end loop;
  return new;
end;
$$;
create trigger matches_notify after insert or update of scheduled_at, status on public.matches
  for each row execute function public.notify_match_change();

-- Mark all read helper -----------------------------------------------------
create or replace function public.mark_all_notifications_read()
returns int language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- RLS ---------------------------------------------------------------------
alter table public.notification_types enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;

create policy "types readable" on public.notification_types for select using (true);
create policy "own notifications" on public.notifications for select using (user_id = auth.uid());
create policy "mark own read" on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own notifications" on public.notifications for delete using (user_id = auth.uid());
create policy "own preferences" on public.notification_preferences for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- users can only flip read_at
create or replace function public.guard_notification_update()
returns trigger language plpgsql as $$
begin
  new.user_id := old.user_id; new.type := old.type; new.title := old.title; new.body := old.body;
  new.link := old.link; new.metadata := old.metadata; new.created_at := old.created_at;
  return new;
end;
$$;
create trigger notifications_guard before update on public.notifications
  for each row execute function public.guard_notification_update();

grant select on public.notification_types to anon, authenticated;
grant select, update, delete on public.notifications to authenticated;
grant select, insert, update, delete on public.notification_preferences to authenticated;
revoke all on public.notifications, public.notification_preferences from anon;
revoke execute on function public.notify_user(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.notify_player(uuid, text, text, text, text, jsonb) from public, anon, authenticated;

-- ===== 20261206000500_achievements_awards_certificates.sql =====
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

-- ===== 20261206000600_auction_simulator.sql =====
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

-- ===== 20261206000700_highlight_videos.sql =====
-- =====================================================================
-- Player highlight videos: uploads to a private storage bucket or links
-- to YouTube / Vimeo. Admin moderation + per-video privacy.
-- =====================================================================

create type public.video_source as enum ('upload', 'youtube', 'vimeo');
create type public.video_visibility as enum ('public', 'teams', 'private');
create type public.moderation_status as enum ('pending', 'approved', 'rejected');

create table public.player_videos (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 100),
  description text check (description is null or char_length(description) <= 500),
  source public.video_source not null,
  storage_path text,
  external_id text,
  mime_type text,
  size_bytes bigint,
  visibility public.video_visibility not null default 'teams',
  status public.moderation_status not null default 'pending',
  moderated_by uuid references public.profiles (id) on delete set null,
  moderated_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((source = 'upload' and storage_path is not null and external_id is null)
      or (source <> 'upload' and external_id is not null and storage_path is null)),
  check (external_id is null or external_id ~ '^[A-Za-z0-9_-]{5,20}$'),
  check (mime_type is null or mime_type in ('video/mp4', 'video/webm', 'video/quicktime')),
  check (size_bytes is null or size_bytes between 1 and 104857600)
);
create index player_videos_player_idx on public.player_videos (player_id, created_at desc);
create index player_videos_status_idx on public.player_videos (status, created_at);
create trigger player_videos_touch before update on public.player_videos
  for each row execute function public.touch_updated_at();

-- Max 10 highlight videos per player.
create or replace function public.player_videos_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.player_videos where player_id = new.player_id) >= 10 then
      raise exception 'You can have at most 10 highlight videos';
    end if;
    new.status := 'pending';
    new.moderated_by := null; new.moderated_at := null; new.rejection_reason := null;
    if new.source = 'upload' then
      select user_id into v_owner from public.players where id = new.player_id;
      if new.storage_path not like (v_owner::text || '/%') then
        raise exception 'Invalid storage path';
      end if;
    end if;
    return new;
  end if;
  -- updates
  new.player_id := old.player_id; new.source := old.source; new.storage_path := old.storage_path;
  new.external_id := old.external_id; new.mime_type := old.mime_type; new.size_bytes := old.size_bytes;
  if coalesce(current_setting('app.moderating', true), '') <> 'on' then
    new.moderated_by := old.moderated_by; new.moderated_at := old.moderated_at;
    new.rejection_reason := old.rejection_reason;
    -- editing the title/description of an approved video sends it back to moderation
    if new.title is distinct from old.title or new.description is distinct from old.description then
      new.status := 'pending';
    else
      new.status := old.status;
    end if;
  end if;
  return new;
end;
$$;
create trigger player_videos_before_write before insert or update on public.player_videos
  for each row execute function public.player_videos_before_write();

-- Platform admins, or admins of a tournament the player has registered for.
create or replace function public.can_moderate_video(p_video uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin()
      or exists (select 1 from public.player_videos v join public.registrations r on r.player_id = v.player_id
                 where v.id = p_video and public.is_tournament_admin(r.tournament_id));
$$;

create or replace function public.can_view_video(p_video uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.player_videos v join public.players p on p.id = v.player_id
    where v.id = p_video and (
      p.user_id = auth.uid()
      or public.can_moderate_video(v.id)
      or (v.status = 'approved' and (
            (v.visibility = 'public' and public.can_view_player(p.id))
            or (v.visibility in ('public', 'teams') and exists (
                  select 1 from public.registrations r
                  where r.player_id = p.id and r.status in ('approved', 'payment_verified', 'payment_submitted')
                    and (public.is_tournament_team_member(r.tournament_id) or public.is_tournament_admin(r.tournament_id))))
          ))
    )
  );
$$;

create or replace function public.moderate_video(p_video uuid, p_status public.moderation_status, p_reason text default null)
returns public.player_videos language plpgsql security definer set search_path = public as $$
declare
  v_row public.player_videos;
begin
  if not public.can_moderate_video(p_video) then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_status = 'rejected' and coalesce(trim(p_reason), '') = '' then
    raise exception 'A reason is required when rejecting';
  end if;
  perform set_config('app.moderating', 'on', true);
  update public.player_videos set status = p_status, moderated_by = auth.uid(), moderated_at = now(),
         rejection_reason = case when p_status = 'rejected' then trim(p_reason) end
   where id = p_video returning * into v_row;
  perform set_config('app.moderating', 'off', true);
  if not found then raise exception 'Video not found'; end if;
  if p_status in ('approved', 'rejected') then
    perform public.notify_player(v_row.player_id, 'video_moderation',
      case when p_status = 'approved' then 'Highlight approved' else 'Highlight not approved' end,
      '"' || v_row.title || '"' || case when p_status = 'rejected' then ' — ' || v_row.rejection_reason else ' is now visible on your profile.' end,
      '/passport/highlights', jsonb_build_object('video_id', v_row.id));
  end if;
  return v_row;
end;
$$;

create trigger audit_player_videos after insert or update or delete on public.player_videos
  for each row execute function public.audit_row_change();

alter table public.player_videos enable row level security;
create policy "videos readable" on public.player_videos for select using (public.can_view_video(id));
create policy "players add videos" on public.player_videos for insert
  with check (player_id = public.my_player_id());
create policy "players edit videos" on public.player_videos for update
  using (player_id = public.my_player_id()) with check (player_id = public.my_player_id());
create policy "players delete videos" on public.player_videos for delete
  using (player_id = public.my_player_id() or public.can_moderate_video(id));

grant select on public.player_videos to anon, authenticated;
grant insert, update, delete on public.player_videos to authenticated;

-- ===== 20261206000800_assistant_storage_realtime.sql =====
-- =====================================================================
-- Auction Intelligence Assistant history, storage buckets & policies,
-- realtime publication.
-- =====================================================================

-- Assistant history (advice only; the assistant never places bids) -------
create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  question text not null check (char_length(question) between 1 and 2000),
  answer text not null,
  model text,
  context_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index assistant_messages_team_idx on public.assistant_messages (team_id, created_at desc);

alter table public.assistant_messages enable row level security;
create policy "team reads assistant history" on public.assistant_messages for select
  using (public.is_team_member(team_id));
create policy "team writes assistant history" on public.assistant_messages for insert
  with check (public.is_team_member(team_id) and user_id = auth.uid());
grant select, insert on public.assistant_messages to authenticated;
revoke all on public.assistant_messages from anon;

-- Simple per-user rate limit for the assistant (20 / hour)
create or replace function public.assistant_rate_ok()
returns boolean language sql stable security definer set search_path = public as $$
  select count(*) < 20 from public.assistant_messages
  where user_id = auth.uid() and created_at > now() - interval '1 hour';
$$;

-- Storage buckets -----------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('tournament-assets', 'tournament-assets', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']),
  ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('highlights', 'highlights', false, 104857600, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- avatars: anyone can read; users write only inside "<uid>/"
create policy "avatars public read" on storage.objects for select using (bucket_id = 'avatars');
create policy "avatars own write" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars own update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- tournament assets: "<tournament_id>/..." writable by that tournament's admins
create or replace function public.storage_tournament_admin(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  begin
    v_id := ((storage.foldername(p_name))[1])::uuid;
  exception when others then
    return false;
  end;
  return public.is_tournament_admin(v_id);
end;
$$;
create policy "assets public read" on storage.objects for select using (bucket_id = 'tournament-assets');
create policy "assets admin write" on storage.objects for insert to authenticated
  with check (bucket_id = 'tournament-assets' and public.storage_tournament_admin(name));
create policy "assets admin update" on storage.objects for update to authenticated
  using (bucket_id = 'tournament-assets' and public.storage_tournament_admin(name));
create policy "assets admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'tournament-assets' and public.storage_tournament_admin(name));

-- payment proofs: owner writes "<uid>/..."; owner + tournament admins read
create policy "proofs own write" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "proofs read" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.registrations r
               where r.payment_proof_path = name and public.is_tournament_admin(r.tournament_id))));

-- highlights: owner writes "<uid>/..."; readable when the video row is viewable
create policy "highlights own write" on storage.objects for insert to authenticated
  with check (bucket_id = 'highlights' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "highlights own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'highlights' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "highlights read" on storage.objects for select
  using (bucket_id = 'highlights' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.player_videos v where v.storage_path = name and public.can_view_video(v.id))));

-- Realtime ----------------------------------------------------------------
alter publication supabase_realtime add table
  public.auctions, public.auction_lots, public.bids, public.squad_players, public.matches, public.notifications;

-- ===== 20261206000900_release_player_relot.sql =====
-- When an admin releases an auctioned player from a squad, return their lot
-- to "unsold" so the purse is refunded and they can be re-auctioned.
create or replace function public.on_squad_player_released()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.lot_id is not null then
    update public.auction_lots
       set status = 'unsold', sold_to_team_id = null, sold_price = null,
           current_bid = null, current_team_id = null, closed_at = now()
     where id = old.lot_id and status = 'sold';
  end if;
  return old;
end;
$$;
create trigger squad_players_release after delete on public.squad_players
  for each row execute function public.on_squad_player_released();

-- ===== 20261207000100_registration_link_flow.sql =====
-- =====================================================================
-- Registration-link flow (e.g. KPL): admin shares /register/<slug>,
-- player signs in with Google, pays via the tournament's UPI QR, uploads
-- the payment screenshot and fills in their details in one submission.
-- =====================================================================

-- Payment QR image shown on the registration page ----------------------
alter table public.tournaments add column if not exists payment_qr_url text;

-- Private per-registration details (organisers + the player only) -------
create table public.registration_details (
  registration_id uuid primary key references public.registrations (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  mobile text not null check (mobile ~ '^\+?[0-9]{10,13}$'),
  date_of_birth date not null check (date_of_birth between date '1920-01-01' and current_date),
  jersey_name text not null check (char_length(jersey_name) between 1 and 20),
  jersey_number int not null check (jersey_number between 0 and 999),
  jersey_size text not null check (jersey_size in ('XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index registration_details_tournament_idx on public.registration_details (tournament_id);
create trigger registration_details_touch before update on public.registration_details
  for each row execute function public.touch_updated_at();
create trigger audit_registration_details after insert or update or delete on public.registration_details
  for each row execute function public.audit_row_change();

alter table public.registration_details enable row level security;
create policy "details readable by player and organisers" on public.registration_details for select
  using (player_id = public.my_player_id() or public.is_tournament_admin(tournament_id));
grant select on public.registration_details to authenticated;
revoke all on public.registration_details from anon;

-- One-shot submission: registration + payment proof + details ----------
create or replace function public.submit_tournament_registration(
  p_tournament uuid,
  p_mobile text,
  p_date_of_birth date,
  p_jersey_name text,
  p_jersey_number int,
  p_jersey_size text,
  p_proof_path text,
  p_reference text default null
) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_player uuid := public.my_player_id();
  v_t public.tournaments;
  v_reg public.registrations;
  v_paid boolean;
  v_status public.registration_status;
begin
  if auth.uid() is null then raise exception 'Please sign in first' using errcode = '28000'; end if;
  if v_player is null then raise exception 'Fill in your player details first'; end if;
  select * into v_t from public.tournaments where id = p_tournament;
  if not found then raise exception 'Tournament not found'; end if;
  v_paid := v_t.registration_fee > 0;

  if v_paid and coalesce(p_proof_path, '') = '' then
    raise exception 'Upload your payment screenshot';
  end if;
  if p_proof_path is not null and p_proof_path not like (auth.uid()::text || '/%') then
    raise exception 'Invalid payment screenshot';
  end if;

  select * into v_reg from public.registrations
   where tournament_id = p_tournament and player_id = v_player for update;

  if found and v_reg.status in ('payment_verified', 'approved') then
    raise exception 'Your registration is already confirmed and can no longer be edited';
  end if;
  if (not found or v_reg.status in ('withdrawn', 'rejected'))
     and not (v_t.registration_open and v_t.status = 'registration') then
    raise exception 'Registration is closed for this tournament';
  end if;

  v_status := case when v_paid then 'payment_submitted'::registration_status
                   else 'payment_verified'::registration_status end;

  if not found then
    insert into public.registrations (tournament_id, player_id, status, base_price, payment_reference,
                                      payment_proof_path, payment_submitted_at)
    values (p_tournament, v_player, v_status, v_t.min_base_price, nullif(left(trim(p_reference), 120), ''),
            p_proof_path, case when v_paid then now() end)
    returning * into v_reg;
  else
    update public.registrations
       set status = v_status,
           payment_reference = coalesce(nullif(left(trim(p_reference), 120), ''), payment_reference),
           payment_proof_path = coalesce(p_proof_path, payment_proof_path),
           payment_submitted_at = case when v_paid then now() else payment_submitted_at end,
           rejection_reason = null
     where id = v_reg.id returning * into v_reg;
  end if;

  insert into public.registration_details (registration_id, tournament_id, player_id, mobile, date_of_birth,
                                           jersey_name, jersey_number, jersey_size)
  values (v_reg.id, p_tournament, v_player, regexp_replace(p_mobile, '[\s-]', '', 'g'), p_date_of_birth,
          upper(trim(p_jersey_name)), p_jersey_number, upper(p_jersey_size))
  on conflict (registration_id) do update
    set mobile = excluded.mobile, date_of_birth = excluded.date_of_birth, jersey_name = excluded.jersey_name,
        jersey_number = excluded.jersey_number, jersey_size = excluded.jersey_size;

  update public.profiles set phone = regexp_replace(p_mobile, '[\s-]', '', 'g') where id = auth.uid();
  return v_reg;
end;
$$;

-- Organisers are told about every new / re-submitted entry ------------
insert into public.notification_types (code, label, description, sort_order)
values ('new_registration', 'New player registrations', 'When a player submits a registration in a tournament you organise', 13)
on conflict (code) do nothing;

create or replace function public.notify_organisers_of_registration()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_t public.tournaments;
  v_name text;
  v_admin uuid;
begin
  if new.status not in ('payment_submitted', 'payment_verified') then return new; end if;
  if tg_op = 'UPDATE' and old.status = new.status then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'payment_submitted' and new.status = 'payment_verified' then return new; end if;
  select * into v_t from public.tournaments where id = new.tournament_id;
  select full_name into v_name from public.players where id = new.player_id;
  for v_admin in
    select v_t.created_by where v_t.created_by is not null
    union
    select user_id from public.tournament_staff where tournament_id = v_t.id and role = 'admin'
  loop
    perform public.notify_user(v_admin, 'new_registration', 'New registration: ' || coalesce(v_name, 'player'),
      v_t.name || case when new.status = 'payment_submitted' then ' — payment screenshot to verify.' else '.' end,
      '/admin/tournaments/' || v_t.id || '/registrations?status=' || new.status::text,
      jsonb_build_object('tournament_id', v_t.id, 'registration_id', new.id));
  end loop;
  return new;
end;
$$;
create trigger registrations_notify_organisers after insert or update of status on public.registrations
  for each row execute function public.notify_organisers_of_registration();

-- Google sign-in: use the Google name + profile picture -----------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, phone, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), new.raw_user_meta_data ->> 'name', ''),
    new.raw_user_meta_data ->> 'phone',
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ===== 20261207000200_email_notifications.sql =====
-- =====================================================================
-- Email notifications (in addition to in-app). Sent straight from the
-- database via the Brevo transactional email API using pg_net, so it works
-- for every event (payment verified, approved, SOLD/unsold, team ...) no
-- matter which code path created it. The API key lives in Supabase Vault:
--   select vault.create_secret('<brevo api key>', 'brevo_api_key');
-- Until the key + sender are configured, emails are silently skipped.
-- =====================================================================

create extension if not exists pg_net;

-- Which types email by default; players can override per type.
alter table public.notification_types add column if not exists email_default boolean not null default false;
update public.notification_types set email_default = true
 where code in ('registration_confirmation', 'payment_verification', 'registration_review', 'auction_schedule',
                'auction_result', 'team_assignment', 'certificate', 'new_registration');

alter table public.notification_preferences add column if not exists email boolean; -- null = type default

insert into public.app_settings (key, value) values
  ('email_sender_address', ''),
  ('email_sender_name', 'CricAuction'),
  ('site_url', 'http://localhost:3000')
on conflict (key) do nothing;

-- Delivery log (admins can read it to debug delivery problems)
create table public.email_log (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  to_email text not null,
  type text not null,
  subject text not null,
  request_id bigint,
  created_at timestamptz not null default now()
);
create index email_log_created_idx on public.email_log (created_at desc);
alter table public.email_log enable row level security;
create policy "admins read email log" on public.email_log for select using (public.is_platform_admin());
grant select on public.email_log to authenticated;
revoke all on public.email_log from anon;

create or replace function public.html_escape(p text)
returns text language sql immutable as $$
  select replace(replace(replace(replace(coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
$$;

-- Builds + queues one email. Never raises (email must not break the app).
create or replace function public.queue_notification_email(
  p_user uuid, p_type text, p_title text, p_body text, p_link text
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_key text;
  v_from text;
  v_from_name text;
  v_site text;
  v_to text;
  v_name text;
  v_url text;
  v_html text;
  v_req bigint;
begin
  select value into v_from from public.app_settings where key = 'email_sender_address';
  if coalesce(v_from, '') = '' then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'brevo_api_key' limit 1;
  if coalesce(v_key, '') = '' then return; end if;
  select value into v_from_name from public.app_settings where key = 'email_sender_name';
  select rtrim(value, '/') into v_site from public.app_settings where key = 'site_url';
  select coalesce(p.email, u.email), nullif(p.full_name, '') into v_to, v_name
    from public.profiles p left join auth.users u on u.id = p.id where p.id = p_user;
  if coalesce(v_to, '') = '' then return; end if;

  v_url := v_site || coalesce(p_link, '/notifications');
  v_html :=
    '<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">'
    || '<tr><td style="background:#0b1220;padding:20px 28px;color:#ffffff;font-size:20px;font-weight:bold;letter-spacing:1px">CRIC<span style="color:#4ade80">AUCTION</span></td></tr>'
    || '<tr><td style="padding:28px">'
    || '<p style="margin:0 0 8px;font-size:14px;color:#64748b">Hi ' || html_escape(coalesce(split_part(v_name, ' ', 1), 'there')) || ',</p>'
    || '<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#0f172a">' || html_escape(p_title) || '</h1>'
    || '<p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#334155">' || html_escape(p_body) || '</p>'
    || '<a href="' || html_escape(v_url) || '" style="display:inline-block;background:#15803d;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px;font-size:15px">Open CricAuction</a>'
    || '</td></tr>'
    || '<tr><td style="padding:16px 28px;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8">You received this because of your CricAuction account. '
    || '<a href="' || html_escape(v_site) || '/notifications/preferences" style="color:#64748b">Email settings</a></td></tr>'
    || '</table></td></tr></table></body></html>';

  select net.http_post(
    url := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', v_key, 'content-type', 'application/json', 'accept', 'application/json'),
    body := jsonb_build_object(
      'sender', jsonb_build_object('email', v_from, 'name', coalesce(nullif(v_from_name, ''), 'CricAuction')),
      'to', jsonb_build_array(jsonb_build_object('email', v_to, 'name', coalesce(v_name, v_to))),
      'subject', p_title,
      'htmlContent', v_html,
      'textContent', p_title || E'\n\n' || coalesce(p_body, '') || E'\n\n' || v_url
    )
  ) into v_req;

  insert into public.email_log (user_id, to_email, type, subject, request_id) values (p_user, v_to, p_type, p_title, v_req);
exception when others then
  raise warning 'notification email not queued: %', sqlerrm;
end;
$$;

-- notify_user now handles both channels independently.
create or replace function public.notify_user(
  p_user uuid, p_type text, p_title text, p_body text, p_link text, p_metadata jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_pref public.notification_preferences;
  v_email_default boolean;
begin
  if p_user is null then return; end if;
  select * into v_pref from public.notification_preferences where user_id = p_user and type = p_type;
  if coalesce(v_pref.in_app, true) then
    insert into public.notifications (user_id, type, title, body, link, metadata)
    values (p_user, p_type, p_title, p_body, p_link, coalesce(p_metadata, '{}'::jsonb));
  end if;
  select email_default into v_email_default from public.notification_types where code = p_type;
  if coalesce(v_pref.email, v_email_default, false) then
    perform public.queue_notification_email(p_user, p_type, p_title, p_body, p_link);
  end if;
end;
$$;

-- Clearer SOLD / unsold wording with formatted rupees (used in-app and email).
create or replace function public.notify_lot_result()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_t public.tournaments;
  v_team text;
  v_price text;
begin
  if new.status = old.status or new.status not in ('sold', 'unsold') then return new; end if;
  select * into v_t from public.tournaments where id = new.tournament_id;
  if new.status = 'sold' then
    select name into v_team from public.teams where id = new.sold_to_team_id;
    v_price := case when v_t.currency = 'INR' then '₹' else v_t.currency || ' ' end
               || trim(to_char(coalesce(new.sold_price, 0), 'FM999,999,999,999'));
    perform public.notify_player(new.player_id, 'auction_result',
      'SOLD to ' || coalesce(v_team, 'a team') || ' for ' || v_price,
      'Congratulations! ' || coalesce(v_team, 'A team') || ' bought you for ' || v_price || ' in the '
        || v_t.name || ' auction. Your team will contact you about matches and practice.',
      '/tournaments/' || v_t.slug || '/auction', jsonb_build_object('tournament_id', v_t.id, 'team_id', new.sold_to_team_id));
  else
    perform public.notify_player(new.player_id, 'auction_result', 'Unsold in ' || v_t.name,
      'You were not picked in this round of the ' || v_t.name || ' auction. Unsold players may be brought back later in the auction.',
      '/tournaments/' || v_t.slug || '/auction', jsonb_build_object('tournament_id', v_t.id));
  end if;
  return new;
end;
$$;

revoke execute on function public.queue_notification_email(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_user(uuid, text, text, text, text, jsonb) from public, anon, authenticated;

-- ===== 20261208000100_admin_management.sql =====
-- =====================================================================
-- Admin management ("CRUD"):
--   * tournament admins: add a player manually, edit an entry, delete an
--     entry (and its payment screenshot);
--   * platform admins: list all accounts, change roles, delete accounts.
-- Every write is audited (row triggers + explicit log_audit entries).
-- =====================================================================

-- Tournament admins may delete payment screenshots of entries in their tournaments
create policy "proofs admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and exists (
    select 1 from public.registrations r
    where r.payment_proof_path = name and public.is_tournament_admin(r.tournament_id)));

-- Shared validation for player details entered by an admin ------------------
create or replace function public.assert_player_fields(
  p_full_name text, p_mobile text, p_jersey_name text, p_jersey_number int, p_jersey_size text
) returns void language plpgsql immutable as $$
begin
  if char_length(trim(coalesce(p_full_name, ''))) < 2 then raise exception 'Enter the player''s full name'; end if;
  if regexp_replace(coalesce(p_mobile, ''), '[\s-]', '', 'g') !~ '^\+?[0-9]{10,13}$' then
    raise exception 'Enter a valid 10-digit mobile number';
  end if;
  if char_length(trim(coalesce(p_jersey_name, ''))) not between 1 and 20 then raise exception 'Enter the jersey name (max 20 letters)'; end if;
  if p_jersey_number is null or p_jersey_number not between 0 and 999 then raise exception 'Jersey number must be 0–999'; end if;
  if upper(coalesce(p_jersey_size, '')) not in ('XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL') then raise exception 'Choose a jersey size'; end if;
end;
$$;

-- Add a player who registered offline (no website account needed) ----------
create or replace function public.admin_add_player(
  p_tournament uuid,
  p_full_name text,
  p_mobile text,
  p_date_of_birth date,
  p_playing_role public.playing_role,
  p_batting_style public.batting_style,
  p_bowling_style public.bowling_style,
  p_city text,
  p_jersey_name text,
  p_jersey_number int,
  p_jersey_size text,
  p_status public.registration_status,
  p_base_price bigint default null
) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_t public.tournaments;
  v_player public.players;
  v_reg public.registrations;
begin
  if not public.is_tournament_admin(p_tournament) then raise exception 'Not authorized' using errcode = '42501'; end if;
  select * into v_t from public.tournaments where id = p_tournament;
  if not found then raise exception 'Tournament not found'; end if;
  perform public.assert_player_fields(p_full_name, p_mobile, p_jersey_name, p_jersey_number, p_jersey_size);
  if p_status not in ('payment_submitted', 'payment_verified', 'approved') then
    raise exception 'Choose the starting status: payment submitted, payment verified or approved';
  end if;
  if p_base_price is not null and p_base_price < 0 then raise exception 'Invalid base price'; end if;

  insert into public.players (user_id, full_name, city, playing_role, batting_style, bowling_style, date_of_birth)
  values (null, trim(p_full_name), nullif(trim(p_city), ''), p_playing_role, p_batting_style, p_bowling_style, p_date_of_birth)
  returning * into v_player;

  insert into public.registrations (tournament_id, player_id, status, base_price, payment_verified_by, payment_verified_at,
                                    reviewed_by, reviewed_at)
  values (p_tournament, v_player.id, p_status, coalesce(p_base_price, v_t.min_base_price),
          case when p_status in ('payment_verified', 'approved') then auth.uid() end,
          case when p_status in ('payment_verified', 'approved') then now() end,
          case when p_status = 'approved' then auth.uid() end,
          case when p_status = 'approved' then now() end)
  returning * into v_reg;

  insert into public.registration_details (registration_id, tournament_id, player_id, mobile, date_of_birth,
                                           jersey_name, jersey_number, jersey_size)
  values (v_reg.id, p_tournament, v_player.id, regexp_replace(p_mobile, '[\s-]', '', 'g'), p_date_of_birth,
          upper(trim(p_jersey_name)), p_jersey_number, upper(p_jersey_size));

  perform public.log_audit('admin_add_player', 'registrations', v_reg.id::text, p_tournament,
    jsonb_build_object('player', v_player.full_name, 'player_code', v_player.player_code, 'status', p_status));
  return v_reg;
end;
$$;

-- Edit an entry (passport basics + private details + base price) ------------
create or replace function public.admin_update_registration(
  p_registration uuid,
  p_full_name text,
  p_mobile text,
  p_date_of_birth date,
  p_playing_role public.playing_role,
  p_batting_style public.batting_style,
  p_bowling_style public.bowling_style,
  p_city text,
  p_jersey_name text,
  p_jersey_number int,
  p_jersey_size text,
  p_base_price bigint default null
) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_reg public.registrations;
begin
  select * into v_reg from public.registrations where id = p_registration for update;
  if not found or not public.is_tournament_admin(v_reg.tournament_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  perform public.assert_player_fields(p_full_name, p_mobile, p_jersey_name, p_jersey_number, p_jersey_size);
  if p_base_price is not null and p_base_price < 0 then raise exception 'Invalid base price'; end if;

  update public.players
     set full_name = trim(p_full_name), city = nullif(trim(p_city), ''), playing_role = p_playing_role,
         batting_style = p_batting_style, bowling_style = p_bowling_style
   where id = v_reg.player_id;

  insert into public.registration_details (registration_id, tournament_id, player_id, mobile, date_of_birth,
                                           jersey_name, jersey_number, jersey_size)
  values (v_reg.id, v_reg.tournament_id, v_reg.player_id, regexp_replace(p_mobile, '[\s-]', '', 'g'), p_date_of_birth,
          upper(trim(p_jersey_name)), p_jersey_number, upper(p_jersey_size))
  on conflict (registration_id) do update
    set mobile = excluded.mobile, date_of_birth = excluded.date_of_birth, jersey_name = excluded.jersey_name,
        jersey_number = excluded.jersey_number, jersey_size = excluded.jersey_size;

  if p_base_price is not null then
    update public.registrations set base_price = p_base_price where id = v_reg.id returning * into v_reg;
    update public.auction_lots set base_price = p_base_price where registration_id = v_reg.id and status = 'queued';
  end if;
  return v_reg;
end;
$$;

-- Delete an entry from a tournament ------------------------------------------
-- Not allowed once the player is in a squad or currently on the auction block.
-- Players who were added manually by an admin (no account) are removed entirely.
create or replace function public.admin_delete_registration(p_registration uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_reg public.registrations;
  v_player public.players;
  v_proof text;
begin
  select * into v_reg from public.registrations where id = p_registration for update;
  if not found or not public.is_tournament_admin(v_reg.tournament_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if exists (select 1 from public.squad_players where tournament_id = v_reg.tournament_id and player_id = v_reg.player_id) then
    raise exception 'This player is already in a team squad. Release them from the team first.';
  end if;
  if exists (select 1 from public.auction_lots where registration_id = v_reg.id and status = 'live') then
    raise exception 'This player is on the auction block right now.';
  end if;
  select * into v_player from public.players where id = v_reg.player_id;
  v_proof := v_reg.payment_proof_path;

  delete from public.auction_lots where registration_id = v_reg.id;
  delete from public.registrations where id = v_reg.id;  -- details cascade
  perform public.log_audit('admin_delete_registration', 'registrations', v_reg.id::text, v_reg.tournament_id,
    jsonb_build_object('player', v_player.full_name, 'player_code', v_player.player_code, 'status', v_reg.status));

  -- offline players (no account) only existed for this entry
  if v_player.user_id is null and not exists (select 1 from public.registrations where player_id = v_player.id) then
    delete from public.players where id = v_player.id;
  end if;
  return v_proof; -- caller removes the screenshot file from Storage
end;
$$;

-- Platform admin: accounts ---------------------------------------------------
create or replace function public.admin_list_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (
  id uuid, email text, full_name text, role public.app_role, created_at timestamptz, last_sign_in_at timestamptz,
  player_code text, player_name text, registrations int, total bigint
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  return query
  with base as (
    select u.id, u.email::text, p.full_name, p.role, u.created_at, u.last_sign_in_at, pl.player_code, pl.full_name as player_name,
           (select count(*)::int from public.registrations r where r.player_id = pl.id) as registrations
    from auth.users u
    join public.profiles p on p.id = u.id
    left join public.players pl on pl.user_id = u.id
    where p_search is null or p_search = ''
       or u.email ilike '%' || p_search || '%' or p.full_name ilike '%' || p_search || '%'
       or pl.player_code ilike '%' || p_search || '%'
  )
  select b.*, count(*) over () as total from base b
  order by (b.role = 'admin') desc, (b.role = 'organizer') desc, b.created_at desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end;
$$;

create or replace function public.admin_set_user_role(p_user uuid, p_role public.app_role)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_user = auth.uid() and p_role <> 'admin' then raise exception 'You cannot remove your own admin role'; end if;
  update public.profiles set role = p_role where id = p_user;
  if not found then raise exception 'User not found'; end if;
end;
$$;

-- Deletes the account, its passport and everything that belongs to it.
-- Returns the storage paths of the user's payment screenshots so the caller
-- can remove the files.
create or replace function public.admin_delete_user(p_user uuid)
returns text[]
language plpgsql security definer set search_path = public, auth as $$
declare
  v_email text;
  v_player uuid;
  v_paths text[];
begin
  if not public.is_platform_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'You cannot delete your own account'; end if;
  if exists (select 1 from public.profiles where id = p_user and role = 'admin') then
    raise exception 'Remove the admin role first, then delete the account';
  end if;
  select email into v_email from auth.users where id = p_user;
  if v_email is null then raise exception 'User not found'; end if;
  select id into v_player from public.players where user_id = p_user;
  if v_player is not null and exists (select 1 from public.squad_players where player_id = v_player) then
    raise exception 'This player is in a team squad. Release them from the team first.';
  end if;
  if exists (select 1 from public.teams where owner_id = p_user) then
    raise exception 'This user owns a team. Change the team owner first.';
  end if;

  select coalesce(array_agg(payment_proof_path), '{}') into v_paths
    from public.registrations where player_id = v_player and payment_proof_path is not null;

  if v_player is not null then
    delete from public.auction_lots where player_id = v_player and status <> 'live';
    delete from public.players where id = v_player;   -- registrations, details, stats cascade
  end if;
  delete from auth.users where id = p_user;            -- profile, notifications, memberships cascade
  perform public.log_audit('admin_delete_user', 'profiles', p_user::text, null, jsonb_build_object('email', v_email));
  return v_paths;
end;
$$;

revoke execute on function public.assert_player_fields(text, text, text, int, text) from public, anon;
revoke execute on function public.admin_list_users(text, int, int) from public, anon;
revoke execute on function public.admin_set_user_role(uuid, public.app_role) from public, anon;
revoke execute on function public.admin_delete_user(uuid) from public, anon;
revoke execute on function public.admin_delete_registration(uuid) from public, anon;
grant execute on function public.admin_add_player(uuid, text, text, date, public.playing_role, public.batting_style, public.bowling_style, text, text, int, text, public.registration_status, bigint) to authenticated;
grant execute on function public.admin_update_registration(uuid, text, text, date, public.playing_role, public.batting_style, public.bowling_style, text, text, int, text, bigint) to authenticated;
grant execute on function public.admin_delete_registration(uuid) to authenticated;
grant execute on function public.admin_list_users(text, int, int) to authenticated;
grant execute on function public.admin_set_user_role(uuid, public.app_role) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;

-- ===== 20261208000200_age_instead_of_dob.sql =====
-- =====================================================================
-- Registration asks for AGE (a number) instead of date of birth.
-- * registration_details.age added; date_of_birth becomes optional.
-- * Existing entries: age back-filled from their date of birth.
-- * Old functions (date-of-birth versions) keep working so the currently
--   deployed site is unaffected; a trigger fills age from date of birth.
-- * New function versions take p_age.
-- =====================================================================

alter table public.registration_details add column if not exists age int check (age between 5 and 80);
alter table public.registration_details alter column date_of_birth drop not null;

update public.registration_details
   set age = extract(year from age(current_date, date_of_birth))::int
 where age is null and date_of_birth is not null;

alter table public.registration_details
  add constraint registration_details_age_present check (age is not null or date_of_birth is not null);

create or replace function public.registration_details_fill_age()
returns trigger language plpgsql as $$
begin
  if new.age is null and new.date_of_birth is not null then
    new.age := extract(year from age(current_date, new.date_of_birth))::int;
  end if;
  return new;
end;
$$;
create trigger registration_details_fill_age before insert or update on public.registration_details
  for each row execute function public.registration_details_fill_age();

-- Player self-registration (age version) ------------------------------------
create or replace function public.submit_tournament_registration(
  p_tournament uuid,
  p_mobile text,
  p_age int,
  p_jersey_name text,
  p_jersey_number int,
  p_jersey_size text,
  p_proof_path text,
  p_reference text default null
) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_player uuid := public.my_player_id();
  v_t public.tournaments;
  v_reg public.registrations;
  v_paid boolean;
  v_status public.registration_status;
begin
  if auth.uid() is null then raise exception 'Please sign in first' using errcode = '28000'; end if;
  if v_player is null then raise exception 'Fill in your player details first'; end if;
  if p_age is null or p_age not between 8 and 80 then raise exception 'Enter a valid age (8–80)'; end if;
  select * into v_t from public.tournaments where id = p_tournament;
  if not found then raise exception 'Tournament not found'; end if;
  v_paid := v_t.registration_fee > 0;

  if v_paid and coalesce(p_proof_path, '') = '' then raise exception 'Upload your payment screenshot'; end if;
  if p_proof_path is not null and p_proof_path not like (auth.uid()::text || '/%') then
    raise exception 'Invalid payment screenshot';
  end if;

  select * into v_reg from public.registrations where tournament_id = p_tournament and player_id = v_player for update;
  if found and v_reg.status in ('payment_verified', 'approved') then
    raise exception 'Your registration is already confirmed and can no longer be edited';
  end if;
  if (not found or v_reg.status in ('withdrawn', 'rejected')) and not (v_t.registration_open and v_t.status = 'registration') then
    raise exception 'Registration is closed for this tournament';
  end if;

  v_status := case when v_paid then 'payment_submitted'::registration_status else 'payment_verified'::registration_status end;
  if not found then
    insert into public.registrations (tournament_id, player_id, status, base_price, payment_reference, payment_proof_path, payment_submitted_at)
    values (p_tournament, v_player, v_status, v_t.min_base_price, nullif(left(trim(p_reference), 120), ''), p_proof_path,
            case when v_paid then now() end)
    returning * into v_reg;
  else
    update public.registrations
       set status = v_status,
           payment_reference = coalesce(nullif(left(trim(p_reference), 120), ''), payment_reference),
           payment_proof_path = coalesce(p_proof_path, payment_proof_path),
           payment_submitted_at = case when v_paid then now() else payment_submitted_at end,
           rejection_reason = null
     where id = v_reg.id returning * into v_reg;
  end if;

  insert into public.registration_details (registration_id, tournament_id, player_id, mobile, age, date_of_birth,
                                           jersey_name, jersey_number, jersey_size)
  values (v_reg.id, p_tournament, v_player, regexp_replace(p_mobile, '[\s-]', '', 'g'), p_age, null,
          upper(trim(p_jersey_name)), p_jersey_number, upper(p_jersey_size))
  on conflict (registration_id) do update
    set mobile = excluded.mobile, age = excluded.age, date_of_birth = null, jersey_name = excluded.jersey_name,
        jersey_number = excluded.jersey_number, jersey_size = excluded.jersey_size;

  update public.profiles set phone = regexp_replace(p_mobile, '[\s-]', '', 'g') where id = auth.uid();
  return v_reg;
end;
$$;

-- The date-of-birth versions of the organiser functions were never used by
-- the deployed site, so they are replaced outright (no overloads).
drop function if exists public.admin_add_player(uuid, text, text, date, public.playing_role, public.batting_style, public.bowling_style, text, text, int, text, public.registration_status, bigint);
drop function if exists public.admin_update_registration(uuid, text, text, date, public.playing_role, public.batting_style, public.bowling_style, text, text, int, text, bigint);

-- Organiser: add a player (age version) --------------------------------------
create or replace function public.admin_add_player(
  p_tournament uuid, p_full_name text, p_mobile text, p_age int,
  p_playing_role public.playing_role, p_batting_style public.batting_style, p_bowling_style public.bowling_style,
  p_city text, p_jersey_name text, p_jersey_number int, p_jersey_size text,
  p_status public.registration_status, p_base_price bigint default null
) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_t public.tournaments;
  v_player public.players;
  v_reg public.registrations;
begin
  if not public.is_tournament_admin(p_tournament) then raise exception 'Not authorized' using errcode = '42501'; end if;
  select * into v_t from public.tournaments where id = p_tournament;
  if not found then raise exception 'Tournament not found'; end if;
  perform public.assert_player_fields(p_full_name, p_mobile, p_jersey_name, p_jersey_number, p_jersey_size);
  if p_age is null or p_age not between 5 and 80 then raise exception 'Enter a valid age (5–80)'; end if;
  if p_status not in ('payment_submitted', 'payment_verified', 'approved') then
    raise exception 'Choose the starting status: payment submitted, payment verified or approved';
  end if;
  if p_base_price is not null and p_base_price < 0 then raise exception 'Invalid base price'; end if;

  insert into public.players (user_id, full_name, city, playing_role, batting_style, bowling_style)
  values (null, trim(p_full_name), nullif(trim(p_city), ''), p_playing_role, p_batting_style, p_bowling_style)
  returning * into v_player;

  insert into public.registrations (tournament_id, player_id, status, base_price, payment_verified_by, payment_verified_at, reviewed_by, reviewed_at)
  values (p_tournament, v_player.id, p_status, coalesce(p_base_price, v_t.min_base_price),
          case when p_status in ('payment_verified', 'approved') then auth.uid() end,
          case when p_status in ('payment_verified', 'approved') then now() end,
          case when p_status = 'approved' then auth.uid() end,
          case when p_status = 'approved' then now() end)
  returning * into v_reg;

  insert into public.registration_details (registration_id, tournament_id, player_id, mobile, age, jersey_name, jersey_number, jersey_size)
  values (v_reg.id, p_tournament, v_player.id, regexp_replace(p_mobile, '[\s-]', '', 'g'), p_age,
          upper(trim(p_jersey_name)), p_jersey_number, upper(p_jersey_size));

  perform public.log_audit('admin_add_player', 'registrations', v_reg.id::text, p_tournament,
    jsonb_build_object('player', v_player.full_name, 'player_code', v_player.player_code, 'status', p_status));
  return v_reg;
end;
$$;

-- Organiser: edit an entry (age version) -------------------------------------
create or replace function public.admin_update_registration(
  p_registration uuid, p_full_name text, p_mobile text, p_age int,
  p_playing_role public.playing_role, p_batting_style public.batting_style, p_bowling_style public.bowling_style,
  p_city text, p_jersey_name text, p_jersey_number int, p_jersey_size text, p_base_price bigint default null
) returns public.registrations
language plpgsql security definer set search_path = public as $$
declare
  v_reg public.registrations;
begin
  select * into v_reg from public.registrations where id = p_registration for update;
  if not found or not public.is_tournament_admin(v_reg.tournament_id) then raise exception 'Not authorized' using errcode = '42501'; end if;
  perform public.assert_player_fields(p_full_name, p_mobile, p_jersey_name, p_jersey_number, p_jersey_size);
  if p_age is null or p_age not between 5 and 80 then raise exception 'Enter a valid age (5–80)'; end if;
  if p_base_price is not null and p_base_price < 0 then raise exception 'Invalid base price'; end if;

  update public.players
     set full_name = trim(p_full_name), city = nullif(trim(p_city), ''), playing_role = p_playing_role,
         batting_style = p_batting_style, bowling_style = p_bowling_style
   where id = v_reg.player_id;

  insert into public.registration_details (registration_id, tournament_id, player_id, mobile, age, jersey_name, jersey_number, jersey_size)
  values (v_reg.id, v_reg.tournament_id, v_reg.player_id, regexp_replace(p_mobile, '[\s-]', '', 'g'), p_age,
          upper(trim(p_jersey_name)), p_jersey_number, upper(p_jersey_size))
  on conflict (registration_id) do update
    set mobile = excluded.mobile, age = excluded.age, date_of_birth = null, jersey_name = excluded.jersey_name,
        jersey_number = excluded.jersey_number, jersey_size = excluded.jersey_size;

  if p_base_price is not null then
    update public.registrations set base_price = p_base_price where id = v_reg.id returning * into v_reg;
    update public.auction_lots set base_price = p_base_price where registration_id = v_reg.id and status = 'queued';
  end if;
  return v_reg;
end;
$$;

grant execute on function public.submit_tournament_registration(uuid, text, int, text, int, text, text, text) to authenticated;
grant execute on function public.admin_add_player(uuid, text, text, int, public.playing_role, public.batting_style, public.bowling_style, text, text, int, text, public.registration_status, bigint) to authenticated;
grant execute on function public.admin_update_registration(uuid, text, text, int, public.playing_role, public.batting_style, public.bowling_style, text, text, int, text, bigint) to authenticated;
