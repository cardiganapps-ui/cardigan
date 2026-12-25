-- 087_admin_function_hardening.sql
--
-- NOT YET APPLIED to production when this file was committed. Apply it,
-- then regenerate supabase/schema.snapshot.json (see CLAUDE.md) and
-- mirror the changes in schema.sql.
--
-- 1. Signed-out visitors could call five SECURITY DEFINER functions.
--    Four check the caller inside, so no data was exposed, but there is
--    no reason for the anon role to reach them.
-- 2. diag_cron_job_state() has no check of its own and is only used by
--    api/push-diagnose.ts through the service role. Restrict it to that.
-- 3. Pin search_path on those that lack it.
-- 4. The MRR estimate used $299; the plan price everywhere else is $149.
--
-- is_admin() is deliberately untouched: RLS policies call it for every
-- role, so revoking it from anon would turn empty results into errors.

revoke execute on function public.admin_revenue_overview()      from public, anon;
revoke execute on function public.archive_bug_reports(uuid[])   from public, anon;
revoke execute on function public.get_user_profiles()           from public, anon;
revoke execute on function public.get_therapists_for_patient()  from public, anon;
grant  execute on function public.admin_revenue_overview()      to authenticated, service_role;
grant  execute on function public.archive_bug_reports(uuid[])   to authenticated, service_role;
grant  execute on function public.get_user_profiles()           to authenticated, service_role;
grant  execute on function public.get_therapists_for_patient()  to authenticated, service_role;

revoke execute on function public.diag_cron_job_state() from public, anon, authenticated;
grant  execute on function public.diag_cron_job_state() to service_role;

alter function public.archive_bug_reports(uuid[])  set search_path = public, auth;
alter function public.get_user_profiles()          set search_path = public, auth;
alter function public.get_therapists_for_patient() set search_path = public, auth;


create or replace function public.admin_revenue_overview()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  result jsonb;
  monthly_price_cents int := 14900; -- $149 MXN tax-inclusive
begin
  if not is_admin() then
    raise exception 'Forbidden';
  end if;

  with sub_stats as (
    select
      count(*) filter (
        where comp_granted is not true
        and (status in ('active','past_due')
             or (status = 'trialing' and default_payment_method is not null))
      ) as active_subs,
      count(*) filter (
        where comp_granted is not true
        and status = 'trialing'
        and default_payment_method is null
      ) as trialing_subs,
      count(*) filter (where comp_granted is true) as comp_subs,
      count(*) filter (
        where status = 'canceled'
        and updated_at > now() - interval '30 days'
      ) as cancelled_30d
    from user_subscriptions
  ),
  inv_stats as (
    select
      coalesce(sum(amount_cents) filter (
        where paid_at is not null and paid_at > now() - interval '30 days'
      ), 0) as revenue_30d_cents,
      coalesce(sum(amount_cents) filter (
        where paid_at is not null
      ), 0) as revenue_total_cents
    from stripe_invoices
  )
  select jsonb_build_object(
    'active_subs',           s.active_subs,
    'trialing_subs',         s.trialing_subs,
    'comp_subs',             s.comp_subs,
    'cancelled_30d',         s.cancelled_30d,
    'mrr_estimate_cents',    s.active_subs * monthly_price_cents,
    'revenue_30d_cents',     i.revenue_30d_cents,
    'revenue_total_cents',   i.revenue_total_cents,
    'currency',              'mxn',
    'as_of',                 now()
  ) into result
  from sub_stats s, inv_stats i;

  return result;
end;
$$;
