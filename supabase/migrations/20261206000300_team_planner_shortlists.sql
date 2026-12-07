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
