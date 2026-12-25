-- 088_admin_app_usage.sql
--
-- NOT YET APPLIED to production when this file was committed. Apply it,
-- then regenerate supabase/schema.snapshot.json (see CLAUDE.md) and
-- mirror the function in schema.sql.
--
-- When does each account actually open the app?
--
-- auth.users.last_sign_in_at only moves when someone types a password or
-- taps a sign-in link. Sessions stay open for months, so it can be half a
-- year behind for a daily user. Supabase does record every token refresh,
-- which happens when the app is opened, so this summarises those.
--
-- Read-only. Returns dates and browser signatures: no tokens and no IPs.
-- Only the service role may call it (api/admin-user-activity.ts and
-- api/admin-user-detail.ts, both behind requireAdmin).
--
-- { "<user id>": { "last": timestamptz, "days": ["YYYY-MM-DD", ...],
--                  "devices": [{ "agent", "last" }]  -- only with p_uid
-- } }

create or replace function public.admin_app_usage(p_uid uuid default null, p_days integer default 120)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with logins as (
    -- Scripts and health probes are not people.
    select s.id, s.user_id, s.user_agent,
           greatest(s.created_at, s.refreshed_at at time zone 'UTC') as seen
    from auth.sessions s
    where (p_uid is null or s.user_id = p_uid)
      and coalesce(s.user_agent, '') !~* '^(curl|node|python|undici|postman)'
  ),
  opens as (
    select l.user_id, l.seen as at from logins l
    union all
    select l.user_id, t.created_at
    from logins l
    join auth.refresh_tokens t on t.session_id = l.id
  ),
  days as (
    select distinct o.user_id, (o.at at time zone 'America/Mexico_City')::date as day
    from opens o
    where o.at >= now() - make_interval(days => p_days)
  ),
  per_user as (
    select o.user_id, max(o.at) as last from opens o group by o.user_id
  )
  select coalesce(jsonb_object_agg(u.user_id, jsonb_build_object(
    'last', u.last,
    'days', coalesce((select jsonb_agg(d.day order by d.day) from days d where d.user_id = u.user_id), '[]'::jsonb),
    'devices', case when p_uid is null then null else (
      select jsonb_agg(jsonb_build_object('agent', l.user_agent, 'last', l.seen) order by l.seen desc)
      from logins l where l.user_id = u.user_id) end
  )), '{}'::jsonb)
  from per_user u;
$$;

revoke execute on function public.admin_app_usage(uuid, integer) from public, anon, authenticated;
grant  execute on function public.admin_app_usage(uuid, integer) to service_role;
