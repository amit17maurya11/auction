-- End-to-end database tests: permissions (RLS), RPC state machines,
-- triggers (notifications, achievements, certificates, audit).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

create or replace function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
  if p is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;

create or replace function pg_temp.check(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'ASSERTION FAILED: %', p_msg; end if;
end $$;

-- expect a statement to fail with an error containing p_pattern
create or replace function pg_temp.expect_error(p_sql text, p_pattern text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ilike '%' || p_pattern || '%' then return; end if;
    raise exception 'Expected error "%" but got "%" for: %', p_pattern, sqlerrm, p_sql;
  end;
  raise exception 'Expected error "%" but statement succeeded: %', p_pattern, p_sql;
end $$;

grant execute on all functions in schema pg_temp to anon, authenticated;

-- ---------------------------------------------------------------- users
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.dev', '{"full_name":"Platform Admin"}'),
  ('00000000-0000-0000-0000-00000000000b', 'org@test.dev', '{"full_name":"Olivia Organiser"}'),
  ('00000000-0000-0000-0000-000000000001', 'own1@test.dev', '{"full_name":"Owner One"}'),
  ('00000000-0000-0000-0000-000000000002', 'own2@test.dev', '{"full_name":"Owner Two"}'),
  ('00000000-0000-0000-0000-000000000003', 'p1@test.dev', '{"full_name":"Pat Player"}'),
  ('00000000-0000-0000-0000-000000000004', 'p2@test.dev', '{"full_name":"Sam Spinner"}'),
  ('00000000-0000-0000-0000-000000000005', 'scorer@test.dev', '{"full_name":"Sid Scorer"}'),
  ('00000000-0000-0000-0000-000000000006', 'out@test.dev', '{"full_name":"Oscar Outsider"}');
select pg_temp.check((select count(*) from public.profiles where email like '%@test.dev') = 8, 'profiles auto-created');
update public.profiles set role = 'admin' where email = 'admin@test.dev';
update public.profiles set role = 'organizer' where email = 'org@test.dev';

\set ADMIN '''00000000-0000-0000-0000-00000000000a'''
\set ORG '''00000000-0000-0000-0000-00000000000b'''
\set OWN1 '''00000000-0000-0000-0000-000000000001'''
\set OWN2 '''00000000-0000-0000-0000-000000000002'''
\set P1 '''00000000-0000-0000-0000-000000000003'''
\set P2 '''00000000-0000-0000-0000-000000000004'''
\set SCORER '''00000000-0000-0000-0000-000000000005'''
\set OUT '''00000000-0000-0000-0000-000000000006'''

-- ------------------------------------------------- profile role guard
select pg_temp.as_user(:P1);
update public.profiles set role = 'admin' where id = :P1;
reset role;
select pg_temp.check((select role from public.profiles where id = :P1) = 'user', 'user cannot self-promote');

-- -------------------------------------------------------- tournaments
select pg_temp.as_user(:P1);
select pg_temp.expect_error($$insert into public.tournaments (slug, name, created_by) values ('x-cup', 'X Cup', '00000000-0000-0000-0000-000000000003')$$, 'row-level security');
select pg_temp.as_user(:ORG);
insert into public.tournaments (id, slug, name, created_by, status, registration_open, registration_fee,
  team_budget, min_base_price, min_squad_size, max_squad_size)
values ('10000000-0000-0000-0000-000000000001', 'summer-cup', 'Summer Cup', :ORG, 'registration', true, 500,
  100000, 10000, 2, 4);
reset role;

-- ---------------------------------------------------------- passport
select pg_temp.as_user(:P1);
insert into public.players (user_id, full_name, playing_role, is_verified, player_code)
values (:P1, 'Pat Player', 'batsman', true, 'HACK-1');
select pg_temp.check((select player_code ~ '^SE-\d{4}-\d{5}$' and not is_verified from public.players where user_id = :P1),
  'player code generated, cannot self-verify');
select pg_temp.expect_error($$insert into public.players (user_id, full_name, playing_role) values ('00000000-0000-0000-0000-000000000003', 'Dup', 'bowler')$$, 'row-level security');
select pg_temp.as_user(:P2);
insert into public.players (user_id, full_name, playing_role, bowling_style) values (:P2, 'Sam Spinner', 'bowler', 'right_arm_off_spin');
reset role;
-- the failed-to-match update affects 0 rows rather than erroring; assert name unchanged
select pg_temp.check((select full_name from public.players where user_id = :P1) = 'Pat Player', 'cannot edit other passport');

-- ------------------------------------------------------- registration
select pg_temp.as_user(:P1);
select public.register_for_tournament('10000000-0000-0000-0000-000000000001');
select pg_temp.expect_error($$select public.register_for_tournament('10000000-0000-0000-0000-000000000001')$$, 'already registered');
select pg_temp.check((select status from public.registrations limit 1) = 'pending_payment', 'fee => pending payment');
select pg_temp.check((select count(*) from public.notifications where type = 'registration_confirmation') = 1, 'confirmation notification');
select pg_temp.expect_error($$select public.submit_registration_payment((select id from public.registrations limit 1), 'UTR123', 'someone-else/proof.png')$$, 'Invalid payment proof');
select public.submit_registration_payment((select id from public.registrations limit 1), 'UTR123', '00000000-0000-0000-0000-000000000003/proof.png');
select pg_temp.as_user(:P2);
select public.register_for_tournament('10000000-0000-0000-0000-000000000001');
select pg_temp.check((select count(*) from public.registrations) = 1, 'player sees only own registration');
select pg_temp.as_user(:OUT);
select pg_temp.expect_error($$select public.review_registration((select id from public.registrations limit 1), 'verify_payment')$$, 'Not authorized');
select pg_temp.as_user(:ORG);
select pg_temp.expect_error($$select public.review_registration((select r.id from public.registrations r join public.players p on p.id=r.player_id where p.user_id='00000000-0000-0000-0000-000000000003'), 'approve')$$, 'Payment must be verified');
select public.review_registration(r.id, 'verify_payment') from public.registrations r;
select public.review_registration(r.id, 'approve', null, 20000, true) from public.registrations r;
reset role;
select pg_temp.check((select bool_and(is_verified) from public.players), 'approval verified identities');
select pg_temp.check((select count(*) from public.notifications where type in ('payment_verification', 'registration_review')) = 4, 'payment + approval notifications');
select pg_temp.as_user(:P1);
update public.players set full_name = 'Patrick Player' where user_id = :P1;
reset role;
select pg_temp.check((select not is_verified from public.players where user_id = :P1), 'identity edit resets verification');
select pg_temp.as_user(:ORG);
select public.set_player_verified((select id from public.players where user_id = :P1), true);
reset role;

-- Anonymous can see approved registrations of public tournaments, and passports
select pg_temp.as_user(null);
select pg_temp.check((select count(*) from public.registrations) = 2, 'anon sees approved registrations');
select pg_temp.check((select count(*) from public.players) = 2, 'anon sees public passports');
select pg_temp.check((select count(*) from public.profiles) = 0, 'anon cannot see profiles');
reset role;

-- --------------------------------------------------------------- teams
select pg_temp.as_user(:ORG);
insert into public.teams (id, tournament_id, name, slug, owner_id, budget) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Red Hawks', 'red-hawks', :OWN1, 100000),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Blue Lions', 'blue-lions', :OWN2, 100000);
insert into public.tournament_staff (tournament_id, user_id, role) values ('10000000-0000-0000-0000-000000000001', :SCORER, 'scorer');
reset role;
select pg_temp.check((select count(*) from public.team_members where role = 'owner') = 2, 'owners mirrored into team_members');
select pg_temp.as_user(:OWN1);
update public.teams set budget = 999999999, name = 'Red Hawks XI' where id = '20000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.check((select budget = 100000 and name = 'Red Hawks XI' from public.teams where id = '20000000-0000-0000-0000-000000000001'), 'owner can rename but not change budget');

-- ----------------------------------------------------------- shortlist
select pg_temp.as_user(:OWN1);
insert into public.shortlists (team_id, player_id, note, in_desired_squad, max_bid)
select '20000000-0000-0000-0000-000000000001', id, 'Strong opener', true, 40000 from public.players where user_id = :P1;
insert into public.team_role_requirements (team_id, playing_role, min_count, target_count)
values ('20000000-0000-0000-0000-000000000001', 'bowler', 1, 2);
select pg_temp.check((select count(*) from public.shortlists) = 1, 'owner sees own shortlist');
select pg_temp.as_user(:OWN2);
select pg_temp.check((select count(*) from public.shortlists) = 0, 'other team cannot see shortlist');
select pg_temp.check((select count(*) from public.team_role_requirements) = 0, 'other team cannot see plan');
select pg_temp.expect_error($$insert into public.shortlists (team_id, player_id) select '20000000-0000-0000-0000-000000000001', id from public.players limit 1$$, 'row-level security');
select pg_temp.as_user(:ORG);
select pg_temp.check((select count(*) from public.shortlists) = 0, 'tournament admin cannot see private shortlist');
reset role;

-- ------------------------------------------------------------- auction
select pg_temp.as_user(:ORG);
select pg_temp.check(public.generate_auction_lots('10000000-0000-0000-0000-000000000001') = 2, 'lots generated');
select public.set_auction_status('10000000-0000-0000-0000-000000000001', 'scheduled', now() + interval '2 days');
reset role;
select pg_temp.check((select count(*) from public.notifications where type = 'auction_schedule') >= 4, 'auction schedule notifications to players + owners');
select pg_temp.as_user(:ORG);
select public.set_auction_status('10000000-0000-0000-0000-000000000001', 'live');
select public.open_lot((select l.id from public.auction_lots l join public.players p on p.id = l.player_id where p.user_id = :P1));
select pg_temp.expect_error($$update public.auction_lots set status = 'sold' where status = 'live'$$, 'auction controls');
reset role;

select pg_temp.as_user(:P1);
select pg_temp.expect_error($$select public.place_bid((select id from public.auction_lots where status='live'), '20000000-0000-0000-0000-000000000001', 20000)$$, 'Only team owners');
select pg_temp.as_user(:OWN1);
select pg_temp.expect_error($$select public.place_bid((select id from public.auction_lots where status='live'), '20000000-0000-0000-0000-000000000001', 15000)$$, 'at least 20000');
select public.place_bid((select id from public.auction_lots where status='live'), '20000000-0000-0000-0000-000000000001', 20000);
select pg_temp.expect_error($$select public.place_bid((select id from public.auction_lots where status='live'), '20000000-0000-0000-0000-000000000001', 30000)$$, 'already hold');
select pg_temp.expect_error($$select public.place_bid((select id from public.auction_lots where status='live'), '20000000-0000-0000-0000-000000000002', 30000)$$, 'Only team owners');
select pg_temp.as_user(:OWN2);
select pg_temp.expect_error($$select public.place_bid((select id from public.auction_lots where status='live'), '20000000-0000-0000-0000-000000000002', 22000)$$, 'at least 25000');
-- budget 100000, min squad 2 => must reserve 1 * 10000 => max bid 90000
select pg_temp.expect_error($$select public.place_bid((select id from public.auction_lots where status='live'), '20000000-0000-0000-0000-000000000002', 95000)$$, 'Insufficient budget');
select public.place_bid((select id from public.auction_lots where status='live'), '20000000-0000-0000-0000-000000000002', 25000);
select pg_temp.expect_error($$select public.close_lot((select id from public.auction_lots where status='live'), 'sold')$$, 'Not authorized');
select pg_temp.as_user(:ORG);
select public.close_lot((select id from public.auction_lots where status='live'), 'sold');
reset role;
select pg_temp.check((select team_id = '20000000-0000-0000-0000-000000000002' and price = 25000 from public.squad_players), 'sold player in squad');
select pg_temp.check(public.team_remaining_budget('20000000-0000-0000-0000-000000000002') = 75000, 'budget reduced');
select pg_temp.check((select count(*) from public.notifications n join public.players p on p.user_id = n.user_id
                      where p.user_id = :P1 and n.type = 'auction_result' and n.title like 'SOLD%') = 1, 'sold notification');
select pg_temp.check((select count(*) from public.notifications where user_id = :P1 and type = 'team_assignment') = 1, 'team assignment notification');
-- second player goes unsold, then assigned directly to Red Hawks
select pg_temp.as_user(:ORG);
select public.open_lot((select id from public.auction_lots where status = 'queued'));
select public.close_lot((select id from public.auction_lots where status = 'live'), 'unsold');
select public.assign_player_to_team((select r.id from public.registrations r join public.players p on p.id = r.player_id where p.user_id = :P2),
  '20000000-0000-0000-0000-000000000001', 10000);
select public.set_auction_status('10000000-0000-0000-0000-000000000001', 'completed');
reset role;
select pg_temp.check((select status from public.tournaments) = 'ongoing', 'tournament ongoing after auction');
-- releasing an auctioned player re-lots them (then re-sign to keep later tests stable)
select pg_temp.as_user(:ORG);
delete from public.squad_players where team_id = '20000000-0000-0000-0000-000000000002';
reset role;
select pg_temp.check((select l.status = 'unsold' and l.sold_price is null from public.auction_lots l join public.players p on p.id = l.player_id where p.user_id = :P1), 'released player lot back to unsold');
select pg_temp.check(public.team_remaining_budget('20000000-0000-0000-0000-000000000002') = 100000, 'purse refunded on release');
insert into public.squad_players (tournament_id, team_id, player_id, price)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', id, 25000 from public.players where user_id = :P1;

-- ------------------------------------------------------- matches/stats
select pg_temp.as_user(:SCORER);
select pg_temp.expect_error($$insert into public.matches (tournament_id, team_a_id, team_b_id, scheduled_at) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', now())$$, 'row-level security');
select pg_temp.as_user(:ORG);
insert into public.matches (id, tournament_id, match_no, team_a_id, team_b_id, scheduled_at, venue)
values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1,
        '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', now() + interval '1 day', 'Main Ground');
reset role;
select pg_temp.check((select count(*) from public.notifications where type = 'match_schedule') >= 2, 'match schedule notifications');

select pg_temp.as_user(:P1);
select pg_temp.expect_error($$insert into public.player_match_stats (match_id, tournament_id, player_id, team_id, batted, runs, balls_faced) select '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', id, '20000000-0000-0000-0000-000000000002', true, 200, 50 from public.players where user_id = '00000000-0000-0000-0000-000000000003'$$, 'row-level security');
select pg_temp.as_user(:SCORER);
select pg_temp.expect_error($$insert into public.player_match_stats (match_id, tournament_id, player_id, team_id, batted, runs) select '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', id, '20000000-0000-0000-0000-000000000001', true, 10 from public.players where user_id = '00000000-0000-0000-0000-000000000003'$$, 'not in the team squad');
insert into public.player_match_stats (match_id, tournament_id, player_id, team_id, batted, runs, balls_faced, fours, sixes, is_out, catches)
select '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', id, '20000000-0000-0000-0000-000000000002', true, 104, 60, 10, 4, false, 1
from public.players where user_id = :P1;
insert into public.player_match_stats (match_id, tournament_id, player_id, team_id, balls_bowled, runs_conceded, wickets, hat_tricks)
select '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', id, '20000000-0000-0000-0000-000000000001', 24, 30, 5, 1
from public.players where user_id = :P2;
update public.matches set status = 'live', team_a_score = '120/6 (20)', scheduled_at = now() - interval '5 days'
 where id = '30000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.check((select scheduled_at > now() from public.matches), 'scorer cannot reschedule match');
select pg_temp.check((select status = 'live' and team_a_score = '120/6 (20)' from public.matches), 'scorer can update live score');
select pg_temp.as_user(null);
select pg_temp.check((select count(*) from public.player_match_stats) = 0, 'unverified stats hidden from public');
select pg_temp.as_user(:SCORER);
select pg_temp.expect_error($$select public.set_match_stats_verified('30000000-0000-0000-0000-000000000001', true)$$, 'Not authorized');
select pg_temp.as_user(:ORG);
update public.matches set player_of_match_id = (select id from public.players where user_id = :P1),
  winner_team_id = '20000000-0000-0000-0000-000000000002', result_text = 'Blue Lions won by 20 runs'
 where id = '30000000-0000-0000-0000-000000000001';
select public.set_match_stats_verified('30000000-0000-0000-0000-000000000001', true);
reset role;
select pg_temp.check((select count(*) from public.player_achievements pa join public.players p on p.id = pa.player_id
                      where p.user_id = :P1 and achievement_code in ('century_club', 'player_of_the_match')) = 2, 'century + POTM achievements');
select pg_temp.check((select count(*) from public.player_achievements pa join public.players p on p.id = pa.player_id
                      where p.user_id = :P2 and achievement_code in ('five_wicket_haul', 'hat_trick_hero')) = 2, 'five-for + hat-trick achievements');
select pg_temp.check((select count(*) from public.certificates where certificate_type = 'player_of_match') = 1, 'POTM certificate issued');
select pg_temp.check((select count(*) from public.notifications where type = 'achievement') = 4, 'achievement notifications');
select pg_temp.check((select count(*) from public.notifications where type = 'match_result') >= 2, 'match result notifications');
select pg_temp.check((select runs = 104 and highest_score = 104 and highest_score_not_out and strike_rate = 173.33 and batting_average is null
                      from public.player_career_stats c join public.players p on p.id = c.player_id where p.user_id = :P1), 'career batting aggregates');
select pg_temp.check((select wickets = 5 and economy = 7.50 and best_bowling_wickets = 5 and best_bowling_runs = 30
                      from public.player_career_stats c join public.players p on p.id = c.player_id where p.user_id = :P2), 'career bowling aggregates');
select pg_temp.as_user(null);
select pg_temp.check((select count(*) from public.player_match_stats) = 2, 'verified stats public');
select pg_temp.as_user(:SCORER);
select pg_temp.expect_error($$update public.player_match_stats set runs = 150$$, 'verified and locked');
-- unlock revokes automatic match achievements
select pg_temp.as_user(:ORG);
select public.set_match_stats_verified('30000000-0000-0000-0000-000000000001', false);
reset role;
select pg_temp.check((select count(*) from public.player_achievements where match_id is not null) = 0, 'unlock revokes match achievements');
select pg_temp.check((select revoked from public.certificates where certificate_type = 'player_of_match'), 'unlock revokes POTM certificate');
select pg_temp.as_user(:ORG);
select public.set_match_stats_verified('30000000-0000-0000-0000-000000000001', true);
reset role;
select pg_temp.check((select count(*) from public.player_achievements where match_id is not null) = 4, 're-verify re-awards');
select pg_temp.check((select not revoked from public.certificates where certificate_type = 'player_of_match'), 're-verify restores certificate');

-- -------------------------------------------------- awards/certificates
select pg_temp.as_user(:OWN1);
select pg_temp.expect_error($$select public.set_tournament_award('10000000-0000-0000-0000-000000000001', 'winner', '20000000-0000-0000-0000-000000000002', null)$$, 'Not authorized');
select pg_temp.as_user(:ORG);
select public.set_tournament_award('10000000-0000-0000-0000-000000000001', 'winner', '20000000-0000-0000-0000-000000000002', null);
select public.set_tournament_award('10000000-0000-0000-0000-000000000001', 'best_bowler', null, (select id from public.players where user_id = :P2));
select pg_temp.check(public.issue_participation_certificates('10000000-0000-0000-0000-000000000001') = 2, 'participation certificates');
select pg_temp.expect_error($$select public.award_manual_achievement((select id from public.players where user_id='00000000-0000-0000-0000-000000000003'), '10000000-0000-0000-0000-000000000001', 'century_club', 'nope')$$, 'automatically');
select public.award_manual_achievement((select id from public.players where user_id = :P1), '10000000-0000-0000-0000-000000000001', 'special_recognition', 'Great spirit');
-- reassign winner -> previous squad loses achievement/certificate
select public.set_tournament_award('10000000-0000-0000-0000-000000000001', 'winner', '20000000-0000-0000-0000-000000000001', null);
reset role;
select pg_temp.check((select count(*) from public.player_achievements pa join public.players p on p.id = pa.player_id
                      where achievement_code = 'tournament_winner' and p.user_id = :P2) = 1, 'new winner squad awarded');
select pg_temp.check((select count(*) from public.player_achievements pa join public.players p on p.id = pa.player_id
                      where achievement_code = 'tournament_winner' and p.user_id = :P1) = 0, 'old winner squad revoked');
select pg_temp.check((select bool_and(revoked) from public.certificates c join public.players p on p.id = c.player_id
                      where certificate_type = 'winner' and p.user_id = :P1), 'old winner certificate revoked');
select pg_temp.as_user(null);
select pg_temp.check((select count(*) from public.certificates where certificate_no like 'CERT-%') >= 4, 'certificates publicly verifiable');
-- players hide achievements from public profile
select pg_temp.as_user(:P1);
update public.player_achievements set is_displayed = false, achievement_code = 'century_club' where achievement_code = 'special_recognition';
reset role;
select pg_temp.check((select not is_displayed from public.player_achievements where achievement_code = 'special_recognition'), 'player can hide achievement, not change it');
select pg_temp.as_user(null);
select pg_temp.check((select count(*) from public.player_achievements where achievement_code = 'special_recognition') = 0, 'hidden achievement not public');
reset role;

-- ---------------------------------------------------------- simulator
select pg_temp.as_user(:OWN1);
insert into public.sim_sessions (id, owner_id, name, source, budget, bid_increment, num_teams)
values ('40000000-0000-0000-0000-000000000001', :OWN1, 'Practice', 'sample', 100000, 5000, 4);
insert into public.sim_teams (session_id, name, budget, is_user) values ('40000000-0000-0000-0000-000000000001', 'Me', 100000, true);
select pg_temp.as_user(:OWN2);
select pg_temp.check((select count(*) from public.sim_sessions) + (select count(*) from public.sim_teams) = 0, 'simulator private');
select pg_temp.expect_error($$insert into public.sim_teams (session_id, name, budget) values ('40000000-0000-0000-0000-000000000001', 'x', 1)$$, 'row-level security');
reset role;

-- ------------------------------------------------------------- videos
select pg_temp.as_user(:P2);
insert into public.player_videos (player_id, title, source, external_id, visibility, status)
select id, 'Five-for highlights', 'youtube', 'dQw4w9WgXcQ', 'teams', 'approved' from public.players where user_id = :P2;
select pg_temp.expect_error($$insert into public.player_videos (player_id, title, source, storage_path, mime_type, size_bytes) select id, 'Upload', 'upload', 'not-mine/x.mp4', 'video/mp4', 100 from public.players where user_id = '00000000-0000-0000-0000-000000000004'$$, 'Invalid storage path');
reset role;
select pg_temp.check((select status from public.player_videos) = 'pending', 'new videos are pending moderation');
select pg_temp.as_user(:OWN1);
select pg_temp.check((select count(*) from public.player_videos) = 0, 'pending video hidden from teams');
select pg_temp.expect_error($$select public.moderate_video((select id from public.player_videos limit 1), 'approved')$$, 'Not authorized');
select pg_temp.as_user(:ORG);
select pg_temp.expect_error($$select public.moderate_video((select id from public.player_videos limit 1), 'rejected', '')$$, 'reason is required');
select public.moderate_video((select id from public.player_videos limit 1), 'approved');
select pg_temp.as_user(:OWN1);
select pg_temp.check((select count(*) from public.player_videos) = 1, 'approved teams video visible to team owner');
select pg_temp.as_user(:OUT);
select pg_temp.check((select count(*) from public.player_videos) = 0, 'teams-only video hidden from outsiders');
select pg_temp.as_user(:P2);
update public.player_videos set visibility = 'public', status = 'approved';
select pg_temp.as_user(null);
select pg_temp.check((select count(*) from public.player_videos) = 1, 'public approved video visible to anon');
select pg_temp.as_user(:P2);
update public.player_videos set title = 'Changed title';
select pg_temp.as_user(null);
select pg_temp.check((select count(*) from public.player_videos) = 0, 'edited video returns to moderation');
reset role;
select pg_temp.check((select count(*) from public.notifications where type = 'video_moderation') = 1, 'moderation notification');

-- -------------------------------------------------------- notifications
select pg_temp.as_user(:P1);
select pg_temp.check((select count(*) from public.notifications where user_id <> :P1) = 0, 'only own notifications');
select pg_temp.expect_error($$insert into public.notifications (user_id, type, title) values ('00000000-0000-0000-0000-000000000003', 'achievement', 'fake')$$, 'permission denied');
update public.notifications set title = 'tampered', read_at = now() where user_id = :P1;
select pg_temp.check((select count(*) from public.notifications where title = 'tampered') = 0, 'only read_at can change');
select pg_temp.check((select count(*) from public.notifications where read_at is null) = 0, 'marked read');
insert into public.notification_preferences (user_id, type, in_app) values (:P1, 'achievement', false);
select pg_temp.expect_error($$select public.notify_user('00000000-0000-0000-0000-000000000003', 'achievement', 'x', 'y', null)$$, 'permission denied');
reset role;
select public.notify_user(:P1, 'achievement', 'Muted', 'x', null);
select pg_temp.check((select count(*) from public.notifications where title = 'Muted') = 0, 'preferences respected');

-- ------------------------------------------------------------- audit
select pg_temp.as_user(:P1);
select pg_temp.check((select count(*) from public.audit_logs) = 0, 'players cannot read audit logs');
select pg_temp.as_user(:ORG);
select pg_temp.check((select count(*) from public.audit_logs where entity_type = 'bids') = 2, 'bids audited');
select pg_temp.check((select count(*) from public.audit_logs where entity_type = 'registrations' and action = 'update') >= 4, 'registration changes audited');
select pg_temp.check((select actor_id from public.audit_logs where entity_type = 'tournament_awards' order by id desc limit 1) = :ORG, 'actor recorded');
reset role;


-- ------------------------------------------- registration-link flow (KPL)
select pg_temp.as_user(:ORG);
insert into public.tournaments (id, slug, name, created_by, status, registration_open, registration_fee, team_budget, min_base_price)
values ('10000000-0000-0000-0000-0000000000a1', 'kpl', 'Ketkipada Premier League', :ORG, 'registration', true, 300, 100000, 1000);
select pg_temp.as_user(:OUT);
select pg_temp.expect_error($$select public.submit_tournament_registration('10000000-0000-0000-0000-0000000000a1', '9876543210', '1999-05-01'::date, 'OSCAR', 7, 'L', '00000000-0000-0000-0000-000000000006/pay.png')$$, 'player details first');
insert into public.players (user_id, full_name, playing_role) values (:OUT, 'Oscar Outsider', 'all_rounder');
select pg_temp.expect_error($$select public.submit_tournament_registration('10000000-0000-0000-0000-0000000000a1', '9876543210', '1999-05-01'::date, 'OSCAR', 7, 'L', null)$$, 'payment screenshot');
select pg_temp.expect_error($$select public.submit_tournament_registration('10000000-0000-0000-0000-0000000000a1', '9876543210', '1999-05-01'::date, 'OSCAR', 7, 'L', 'someone-else/pay.png')$$, 'Invalid payment screenshot');
select pg_temp.expect_error($$select public.submit_tournament_registration('10000000-0000-0000-0000-0000000000a1', '12345', '1999-05-01'::date, 'OSCAR', 7, 'L', '00000000-0000-0000-0000-000000000006/pay.png')$$, 'check constraint');
select public.submit_tournament_registration('10000000-0000-0000-0000-0000000000a1', '98765 43210', '1999-05-01'::date, 'Oscar', 7, 'l', '00000000-0000-0000-0000-000000000006/pay.png', 'UTR999');
select pg_temp.check((select status = 'payment_submitted' and payment_proof_path like '%/pay.png' from public.registrations where tournament_id = '10000000-0000-0000-0000-0000000000a1'), 'kpl registration submitted');
select pg_temp.check((select mobile = '9876543210' and jersey_name = 'OSCAR' and jersey_size = 'L' from public.registration_details), 'details normalised + visible to player');
-- resubmitting updates the same entry
select public.submit_tournament_registration('10000000-0000-0000-0000-0000000000a1', '9876543210', '1999-05-01'::date, 'OZZY', 10, 'XL', '00000000-0000-0000-0000-000000000006/pay2.png');
select pg_temp.check((select count(*) = 1 and bool_and(jersey_number = 10) from public.registration_details), 'resubmission updates entry');
select pg_temp.as_user(:OWN1);
select pg_temp.check((select count(*) from public.registration_details) = 0, 'other users cannot see private details');
select pg_temp.as_user(null);
select pg_temp.expect_error($$select count(*) from public.registration_details$$, 'permission denied');
select pg_temp.as_user(:ORG);
select pg_temp.check((select count(*) from public.registration_details where jersey_name = 'OZZY') = 1, 'organiser sees details');
select pg_temp.check((select count(*) from public.notifications where type = 'new_registration') >= 1, 'organiser notified of new entry');
select public.review_registration((select id from public.registrations where tournament_id = '10000000-0000-0000-0000-0000000000a1'), 'verify_payment');
select pg_temp.as_user(:OUT);
select pg_temp.expect_error($$select public.submit_tournament_registration('10000000-0000-0000-0000-0000000000a1', '9876543210', '1999-05-01'::date, 'X', 1, 'M', '00000000-0000-0000-0000-000000000006/pay3.png')$$, 'already confirmed');
reset role;


-- ----------------------------------------------------------- email notifications
-- not configured yet -> nothing sent
select pg_temp.check((select count(*) from net.calls) = 0, 'no emails before email is configured');
update public.app_settings set value = 'league@example.com' where key = 'email_sender_address';
update public.app_settings set value = 'https://cric.example' where key = 'site_url';
insert into vault.decrypted_secrets values ('brevo_api_key', 'test-key');
-- simulate organiser flow on a fresh registration of P2 in KPL
select pg_temp.as_user(:P2);
select public.submit_tournament_registration('10000000-0000-0000-0000-0000000000a1', '9123456780', '1998-02-02'::date, 'SAM', 9, 'M', '00000000-0000-0000-0000-000000000004/pay.png');
select pg_temp.as_user(:ORG);
select public.review_registration((select r.id from public.registrations r join public.players p on p.id = r.player_id where p.user_id = :P2 and r.tournament_id = '10000000-0000-0000-0000-0000000000a1'), 'verify_payment');
select public.review_registration((select r.id from public.registrations r join public.players p on p.id = r.player_id where p.user_id = :P2 and r.tournament_id = '10000000-0000-0000-0000-0000000000a1'), 'approve');
reset role;
select pg_temp.check((select count(*) from net.calls where body->'to'->0->>'email' = 'p2@test.dev' and body->>'subject' = 'Payment verified') = 1, 'payment verified email sent');
select pg_temp.check((select count(*) from net.calls where body->'to'->0->>'email' = 'p2@test.dev' and body->>'subject' = 'Registration approved') = 1, 'approval email sent');
select pg_temp.check((select bool_and(headers->>'api-key' = 'test-key' and url like 'https://api.brevo.com/%' and body->'sender'->>'email' = 'league@example.com') from net.calls), 'brevo request shape');
select pg_temp.check((select body->>'htmlContent' like '%https://cric.example/%' from net.calls order by id desc limit 1), 'email links to site url');
select pg_temp.check((select count(*) from public.email_log) = (select count(*) from net.calls), 'email log written');
-- SOLD email with team + formatted price
select pg_temp.as_user(:ORG);
insert into public.teams (id, tournament_id, name, slug, owner_id, budget) values ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000a1', 'Ketkipada Tigers', 'tigers', :OWN1, 100000);
select public.generate_auction_lots('10000000-0000-0000-0000-0000000000a1');
select public.set_auction_status('10000000-0000-0000-0000-0000000000a1', 'live');
select public.open_lot((select l.id from public.auction_lots l join public.players p on p.id = l.player_id where p.user_id = :P2 and l.tournament_id = '10000000-0000-0000-0000-0000000000a1'));
select pg_temp.as_user(:OWN1);
select public.place_bid((select id from public.auction_lots where status = 'live' and tournament_id = '10000000-0000-0000-0000-0000000000a1'), '20000000-0000-0000-0000-0000000000b1', 12000);
select pg_temp.as_user(:ORG);
select public.close_lot((select id from public.auction_lots where status = 'live' and tournament_id = '10000000-0000-0000-0000-0000000000a1'), 'sold');
reset role;
select pg_temp.check((select count(*) from net.calls where body->'to'->0->>'email' = 'p2@test.dev' and body->>'subject' = 'SOLD to Ketkipada Tigers for ₹12,000') = 1, 'sold email with team + price');
select pg_temp.check((select count(*) from net.calls where body->'to'->0->>'email' = 'p2@test.dev' and body->>'subject' = 'Welcome to Ketkipada Tigers') = 1, 'team assignment email');
-- player turns email off for a type -> in-app still created, no email
insert into public.notification_preferences (user_id, type, in_app, email) values (:P2, 'certificate', true, false);
select public.notify_user(:P2, 'certificate', 'Muted email', 'x', null);
select pg_temp.check((select count(*) from net.calls where body->>'subject' = 'Muted email') = 0, 'email opt-out respected');
select pg_temp.check((select count(*) from public.notifications where title = 'Muted email') = 1, 'in-app still delivered when email off');
-- html is escaped
select public.queue_notification_email(:P2, 'certificate', '<b>x</b>', '<script>', null);
select pg_temp.check((select body->>'htmlContent' not like '%<script>%' from net.calls order by id desc limit 1), 'email html escaped');


-- ------------------------------------------------------- admin management (CRUD)
select pg_temp.as_user(:OWN1);
select pg_temp.expect_error($$select public.admin_add_player('10000000-0000-0000-0000-0000000000a1', 'Cash Player', '9000000001', 22, 'batsman', 'right_hand', 'none', 'Ketkipada', 'CASH', 5, 'M', 'approved')$$, 'Not authorized');
select pg_temp.as_user(:ORG);
select pg_temp.expect_error($$select public.admin_add_player('10000000-0000-0000-0000-0000000000a1', 'X', '9000000001', 22, 'batsman', 'right_hand', 'none', null, 'CASH', 5, 'M', 'approved')$$, 'full name');
select pg_temp.expect_error($$select public.admin_add_player('10000000-0000-0000-0000-0000000000a1', 'Cash Player', '123', 22, 'batsman', 'right_hand', 'none', null, 'CASH', 5, 'M', 'approved')$$, 'mobile');
select public.admin_add_player('10000000-0000-0000-0000-0000000000a1', 'Cash Player', '90000 00001', 22, 'batsman', 'right_hand', 'none', 'Ketkipada', 'cash', 5, 'm', 'approved', 7000);
select pg_temp.check((select r.status = 'approved' and r.base_price = 7000 and p.user_id is null and p.player_code like 'SE-%' and d.mobile = '9000000001' and d.jersey_name = 'CASH'
                      from public.registrations r join public.players p on p.id = r.player_id join public.registration_details d on d.registration_id = r.id
                      where p.full_name = 'Cash Player'), 'admin added offline player');
select public.admin_update_registration((select r.id from public.registrations r join public.players p on p.id = r.player_id where p.full_name = 'Cash Player'),
  'Cash Player Edited', '9000000002', 23, 'bowler', 'left_hand', 'left_arm_fast', 'Mumbai', 'EDIT', 9, 'XL', 8000);
select pg_temp.check((select p.full_name = 'Cash Player Edited' and p.playing_role = 'bowler' and d.mobile = '9000000002' and d.jersey_size = 'XL' and r.base_price = 8000
                      from public.registrations r join public.players p on p.id = r.player_id join public.registration_details d on d.registration_id = r.id
                      where p.full_name = 'Cash Player Edited'), 'admin edited entry');
select public.admin_delete_registration((select r.id from public.registrations r join public.players p on p.id = r.player_id where p.full_name = 'Cash Player Edited'));
select pg_temp.check((select count(*) from public.players where full_name = 'Cash Player Edited') = 0, 'deleting offline entry removes its passport too');
-- squad players cannot be deleted
select pg_temp.expect_error($$select public.admin_delete_registration((select r.id from public.registrations r join public.players p on p.id = r.player_id where p.user_id = '00000000-0000-0000-0000-000000000004' and r.tournament_id = '10000000-0000-0000-0000-0000000000a1'))$$, 'team squad');
-- accounts: only platform admins
select pg_temp.expect_error($$select * from public.admin_list_users()$$, 'Not authorized');
select pg_temp.expect_error($$select public.admin_set_user_role('00000000-0000-0000-0000-000000000006', 'admin')$$, 'Not authorized');
select pg_temp.as_user(:ADMIN);
select pg_temp.check((select count(*) from public.admin_list_users() ) >= 8, 'admin lists users');
select pg_temp.check((select count(*) from public.admin_list_users('scorer')) = 1, 'user search');
select public.admin_set_user_role('00000000-0000-0000-0000-000000000006', 'organizer');
select pg_temp.check((select role from public.profiles where id = '00000000-0000-0000-0000-000000000006') = 'organizer', 'role changed');
select pg_temp.expect_error($$select public.admin_set_user_role('00000000-0000-0000-0000-00000000000a', 'user')$$, 'own admin role');
select pg_temp.expect_error($$select public.admin_delete_user('00000000-0000-0000-0000-00000000000a')$$, 'own account');
select pg_temp.expect_error($$select public.admin_delete_user('00000000-0000-0000-0000-000000000001')$$, 'owns a team');
select public.admin_delete_user('00000000-0000-0000-0000-000000000006');
reset role;
select pg_temp.check((select count(*) from auth.users where id = '00000000-0000-0000-0000-000000000006') = 0
                     and (select count(*) from public.players where full_name = 'Oscar Outsider') = 0, 'user + passport deleted');
select pg_temp.check((select count(*) from public.audit_logs where action in ('admin_add_player', 'admin_delete_registration', 'admin_delete_user')) = 3, 'admin actions audited');


-- ------------------------------------------------------- age instead of date of birth
select pg_temp.check((select bool_and(age is not null) from public.registration_details), 'existing entries back-filled with age');
select pg_temp.as_user(:ORG);
select public.admin_add_player('10000000-0000-0000-0000-0000000000a1', 'Age Player', '9000000009', 24, 'batsman', 'right_hand', 'none', null, 'AGE', 3, 'M', 'approved');
select pg_temp.check((select d.age = 24 and d.date_of_birth is null from public.registration_details d join public.players p on p.id = d.player_id where p.full_name = 'Age Player'), 'admin adds player with age');
select pg_temp.expect_error($$select public.admin_add_player('10000000-0000-0000-0000-0000000000a1', 'Too Old', '9000000008', 120, 'batsman', 'right_hand', 'none', null, 'X', 3, 'M', 'approved')$$, 'valid age');
select public.admin_update_registration((select r.id from public.registrations r join public.players p on p.id = r.player_id where p.full_name = 'Age Player'),
  'Age Player', '9000000009', 31, 'batsman', 'right_hand', 'none', null, 'AGE', 3, 'M');
select pg_temp.check((select d.age = 31 from public.registration_details d join public.players p on p.id = d.player_id where p.full_name = 'Age Player'), 'admin edits age');
reset role;
-- player self-registration with age (new tournament so the player can register)
select pg_temp.as_user(:ORG);
insert into public.tournaments (id, slug, name, created_by, status, registration_open, registration_fee) values ('10000000-0000-0000-0000-0000000000c1', 'age-cup', 'Age Cup', :ORG, 'registration', true, 0);
select pg_temp.as_user(:P1);
select pg_temp.expect_error($$select public.submit_tournament_registration(p_tournament => '10000000-0000-0000-0000-0000000000c1', p_mobile => '9876500000', p_age => 3, p_jersey_name => 'PAT', p_jersey_number => 1, p_jersey_size => 'M', p_proof_path => null)$$, 'valid age');
select public.submit_tournament_registration(p_tournament => '10000000-0000-0000-0000-0000000000c1', p_mobile => '9876500000', p_age => 27, p_jersey_name => 'PAT', p_jersey_number => 1, p_jersey_size => 'M', p_proof_path => null);
select pg_temp.check((select age = 27 from public.registration_details where tournament_id = '10000000-0000-0000-0000-0000000000c1'), 'player registers with age');
-- the old (date of birth) version still works and fills age automatically
select pg_temp.as_user(:P2);
select public.submit_tournament_registration(p_tournament => '10000000-0000-0000-0000-0000000000c1', p_mobile => '9876500001', p_date_of_birth => '2000-01-01', p_jersey_name => 'SAM', p_jersey_number => 2, p_jersey_size => 'M', p_proof_path => null);
select pg_temp.check((select d.age between 25 and 27 from public.registration_details d join public.players p on p.id = d.player_id where d.tournament_id = '10000000-0000-0000-0000-0000000000c1' and p.user_id = :P2), 'old DOB version still works, age derived');
reset role;

select 'ok' as result;
