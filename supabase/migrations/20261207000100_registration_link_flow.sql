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
