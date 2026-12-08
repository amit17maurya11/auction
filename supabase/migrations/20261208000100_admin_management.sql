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
