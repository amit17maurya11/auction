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
