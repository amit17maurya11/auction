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
