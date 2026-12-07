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
