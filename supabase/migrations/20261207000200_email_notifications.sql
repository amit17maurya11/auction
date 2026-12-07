-- =====================================================================
-- Email notifications (in addition to in-app). Sent straight from the
-- database via the Brevo transactional email API using pg_net, so it works
-- for every event (payment verified, approved, SOLD/unsold, team ...) no
-- matter which code path created it. The API key lives in Supabase Vault:
--   select vault.create_secret('<brevo api key>', 'brevo_api_key');
-- Until the key + sender are configured, emails are silently skipped.
-- =====================================================================

create extension if not exists pg_net;

-- Which types email by default; players can override per type.
alter table public.notification_types add column if not exists email_default boolean not null default false;
update public.notification_types set email_default = true
 where code in ('registration_confirmation', 'payment_verification', 'registration_review', 'auction_schedule',
                'auction_result', 'team_assignment', 'certificate', 'new_registration');

alter table public.notification_preferences add column if not exists email boolean; -- null = type default

insert into public.app_settings (key, value) values
  ('email_sender_address', ''),
  ('email_sender_name', 'CricAuction'),
  ('site_url', 'http://localhost:3000')
on conflict (key) do nothing;

-- Delivery log (admins can read it to debug delivery problems)
create table public.email_log (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  to_email text not null,
  type text not null,
  subject text not null,
  request_id bigint,
  created_at timestamptz not null default now()
);
create index email_log_created_idx on public.email_log (created_at desc);
alter table public.email_log enable row level security;
create policy "admins read email log" on public.email_log for select using (public.is_platform_admin());
grant select on public.email_log to authenticated;
revoke all on public.email_log from anon;

create or replace function public.html_escape(p text)
returns text language sql immutable as $$
  select replace(replace(replace(replace(coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
$$;

-- Builds + queues one email. Never raises (email must not break the app).
create or replace function public.queue_notification_email(
  p_user uuid, p_type text, p_title text, p_body text, p_link text
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_key text;
  v_from text;
  v_from_name text;
  v_site text;
  v_to text;
  v_name text;
  v_url text;
  v_html text;
  v_req bigint;
begin
  select value into v_from from public.app_settings where key = 'email_sender_address';
  if coalesce(v_from, '') = '' then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'brevo_api_key' limit 1;
  if coalesce(v_key, '') = '' then return; end if;
  select value into v_from_name from public.app_settings where key = 'email_sender_name';
  select rtrim(value, '/') into v_site from public.app_settings where key = 'site_url';
  select coalesce(p.email, u.email), nullif(p.full_name, '') into v_to, v_name
    from public.profiles p left join auth.users u on u.id = p.id where p.id = p_user;
  if coalesce(v_to, '') = '' then return; end if;

  v_url := v_site || coalesce(p_link, '/notifications');
  v_html :=
    '<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">'
    || '<tr><td style="background:#0b1220;padding:20px 28px;color:#ffffff;font-size:20px;font-weight:bold;letter-spacing:1px">CRIC<span style="color:#4ade80">AUCTION</span></td></tr>'
    || '<tr><td style="padding:28px">'
    || '<p style="margin:0 0 8px;font-size:14px;color:#64748b">Hi ' || html_escape(coalesce(split_part(v_name, ' ', 1), 'there')) || ',</p>'
    || '<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#0f172a">' || html_escape(p_title) || '</h1>'
    || '<p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#334155">' || html_escape(p_body) || '</p>'
    || '<a href="' || html_escape(v_url) || '" style="display:inline-block;background:#15803d;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px;font-size:15px">Open CricAuction</a>'
    || '</td></tr>'
    || '<tr><td style="padding:16px 28px;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8">You received this because of your CricAuction account. '
    || '<a href="' || html_escape(v_site) || '/notifications/preferences" style="color:#64748b">Email settings</a></td></tr>'
    || '</table></td></tr></table></body></html>';

  select net.http_post(
    url := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', v_key, 'content-type', 'application/json', 'accept', 'application/json'),
    body := jsonb_build_object(
      'sender', jsonb_build_object('email', v_from, 'name', coalesce(nullif(v_from_name, ''), 'CricAuction')),
      'to', jsonb_build_array(jsonb_build_object('email', v_to, 'name', coalesce(v_name, v_to))),
      'subject', p_title,
      'htmlContent', v_html,
      'textContent', p_title || E'\n\n' || coalesce(p_body, '') || E'\n\n' || v_url
    )
  ) into v_req;

  insert into public.email_log (user_id, to_email, type, subject, request_id) values (p_user, v_to, p_type, p_title, v_req);
exception when others then
  raise warning 'notification email not queued: %', sqlerrm;
end;
$$;

-- notify_user now handles both channels independently.
create or replace function public.notify_user(
  p_user uuid, p_type text, p_title text, p_body text, p_link text, p_metadata jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_pref public.notification_preferences;
  v_email_default boolean;
begin
  if p_user is null then return; end if;
  select * into v_pref from public.notification_preferences where user_id = p_user and type = p_type;
  if coalesce(v_pref.in_app, true) then
    insert into public.notifications (user_id, type, title, body, link, metadata)
    values (p_user, p_type, p_title, p_body, p_link, coalesce(p_metadata, '{}'::jsonb));
  end if;
  select email_default into v_email_default from public.notification_types where code = p_type;
  if coalesce(v_pref.email, v_email_default, false) then
    perform public.queue_notification_email(p_user, p_type, p_title, p_body, p_link);
  end if;
end;
$$;

-- Clearer SOLD / unsold wording with formatted rupees (used in-app and email).
create or replace function public.notify_lot_result()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_t public.tournaments;
  v_team text;
  v_price text;
begin
  if new.status = old.status or new.status not in ('sold', 'unsold') then return new; end if;
  select * into v_t from public.tournaments where id = new.tournament_id;
  if new.status = 'sold' then
    select name into v_team from public.teams where id = new.sold_to_team_id;
    v_price := case when v_t.currency = 'INR' then '₹' else v_t.currency || ' ' end
               || trim(to_char(coalesce(new.sold_price, 0), 'FM999,999,999,999'));
    perform public.notify_player(new.player_id, 'auction_result',
      'SOLD to ' || coalesce(v_team, 'a team') || ' for ' || v_price,
      'Congratulations! ' || coalesce(v_team, 'A team') || ' bought you for ' || v_price || ' in the '
        || v_t.name || ' auction. Your team will contact you about matches and practice.',
      '/tournaments/' || v_t.slug || '/auction', jsonb_build_object('tournament_id', v_t.id, 'team_id', new.sold_to_team_id));
  else
    perform public.notify_player(new.player_id, 'auction_result', 'Unsold in ' || v_t.name,
      'You were not picked in this round of the ' || v_t.name || ' auction. Unsold players may be brought back later in the auction.',
      '/tournaments/' || v_t.slug || '/auction', jsonb_build_object('tournament_id', v_t.id));
  end if;
  return new;
end;
$$;

revoke execute on function public.queue_notification_email(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.notify_user(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
