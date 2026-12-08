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
