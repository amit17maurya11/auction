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
