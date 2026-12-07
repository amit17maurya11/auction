# CricAuction — cricket tournament registration & live auction platform

Next.js 16 (App Router, Server Actions) + Supabase (Postgres, Auth, Storage, Realtime, RLS).

## Features

| # | Feature | Where |
|---|---------|-------|
| 1 | Permanent Player Passport (`SE-YYYY-NNNNN` IDs, verification) | `/passport`, `/passport/edit` |
| 2 | Public player profile, QR code, social sharing | `/players/[playerId]`, `/api/players/[code]/qr` |
| 3 | Player performance dashboard (verified stats only) | `/passport/stats`, admin scorecards |
| 4 | Team Builder & Squad Planner | `/teams/[teamId]/planner` |
| 5 | Private shortlists, notes, comparison | `/teams/[teamId]/shortlist`, `/compare` |
| 6 | In-app notifications (realtime) + preferences | header bell, `/notifications` |
| 7 | Achievements & badges (auto from verified data + admin awards) | profile, `/passport/achievements` |
| 8 | Auction simulator (isolated `sim_*` tables) | `/simulator` |
| 9 | Highlight videos (upload / YouTube / Vimeo, moderation, privacy) | `/passport/highlights`, `/admin/moderation` |
| 10 | Auction Intelligence Assistant (advice only, never bids) | `/teams/[teamId]/assistant` |
| + | Public tournament pages, live auction board, live scores, leaderboards, awards | `/tournaments/[slug]/*` |
| + | Digital certificates with QR verification | `/passport/certificates`, `/verify/[no]` |
| + | Audit logs | `/admin/tournaments/[id]/audit` |

## Setup

1. **Install:** `npm install`
2. **Supabase project:** create one at supabase.com (Postgres 15+).
3. **Database:** apply the migrations in order (`supabase/migrations/*.sql`):
   - with the Supabase CLI: `supabase link --project-ref <ref> && supabase db push`, or
   - paste each file into the SQL editor in filename order.
4. **Environment:** `cp .env.example .env.local` and fill in:

   | Variable | Required | Purpose |
   |----------|----------|---------|
   | `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase anon key (RLS enforces all access) |
   | `NEXT_PUBLIC_SITE_URL` | yes | Public URL used in QR codes, share links, certificates |
   | `ANTHROPIC_API_KEY` | optional | Enables Claude-written advice in the assistant; without it the rule-based analysis still works |

   No service-role key is needed: every privileged operation goes through RLS or `security definer` RPCs that check permissions.
5. **Auth settings (Supabase dashboard → Authentication → URL configuration):** set Site URL to `NEXT_PUBLIC_SITE_URL` and add `<site>/auth/callback` to redirect URLs.
6. **First platform admin:** sign up in the app, then run in the SQL editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   -- optional: let someone create tournaments
   update public.profiles set role = 'organizer' where email = 'organiser@example.com';
   ```
7. **Player ID prefix** (default `SE`): `update public.app_settings set value = 'XX' where key = 'player_code_prefix';`
8. `npm run dev` → http://localhost:3000

## Roles

- **Platform admin** (`profiles.role = 'admin'`): everything, passport verification, all moderation.
- **Organizer**: can create tournaments; becomes admin of tournaments they create.
- **Tournament staff**: `admin` (full control of that tournament) or `scorer` (fixtures' live scores and player stats only).
- **Team members**: `owner` / `manager` (can bid, plan) / `analyst` (read-only planning). Shortlists and plans are private to the team.
- **Players**: any signed-in user with a passport.

## Database

Migrations (`supabase/migrations`):

1. `…0100_base_platform` — profiles, tournaments, staff, players (passport), registrations, teams, auction (lots, bids, squads), audit logs, permission helpers, auction/registration RPCs, RLS.
2. `…0200_player_statistics` — matches, `player_match_stats`, verification RPC, career/tournament stat views (verified data only).
3. `…0300_team_planner_shortlists` — `team_role_requirements`, `shortlists`.
4. `…0400_notifications` — notification types, notifications, preferences, triggers for every lifecycle event.
5. `…0500_achievements_awards_certificates` — achievement catalogue, auto-awarding on match verification, tournament awards, certificates.
6. `…0600_auction_simulator` — `sim_sessions`, `sim_teams`, `sim_players`, `sim_bids` (never touch real tables).
7. `…0700_highlight_videos` — `player_videos`, moderation, visibility.
8. `…0800_assistant_storage_realtime` — assistant history, storage buckets + policies, realtime publication.

Storage buckets created by migration: `avatars` (public), `tournament-assets` (public), `payment-proofs` (private), `highlights` (private, 100 MB, mp4/webm/mov).

### Database tests

`supabase/tests/run_db_tests.sh` runs all migrations plus an RLS/flow test suite against a scratch Postgres (uses a minimal stub of Supabase's `auth`/`storage` schemas):

```bash
PGHOST=/path/to/socket PGPORT=5432 PGUSER=postgres ./supabase/tests/run_db_tests.sh
```

Shortcut for the SQL editor: `supabase/setup_all.sql` contains every migration concatenated in order.

```bash
# (regenerate after changing migrations)
for f in supabase/migrations/*.sql; do cat "$f"; echo; done > supabase/setup_all.sql
```

## External services

- **Supabase** — database, auth (email/password), storage, realtime.
- **Anthropic Claude API** (optional) — model `claude-opus-5-5` for the Auction Intelligence Assistant.
- **YouTube / Vimeo** — embedded highlight links (privacy-enhanced embeds; no API key needed).

## Running in production

```bash
npm run build && npx next start -p 3000 -H 0.0.0.0
```

Always use the production build for real use — `npm run dev` compiles pages on first visit (4–8 s) and is only for development. After changing code, rebuild and restart.

Note: the project is on **Next 16**. Next 15.5 production builds left in-place page updates (form saves, live auction board) stuck; upgrading fixed it. Auth checks verify the Supabase JWT locally (`getClaims`, ES256 keys), and session/proxy logic lives in `src/proxy.ts`.
