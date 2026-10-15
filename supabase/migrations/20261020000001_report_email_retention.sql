-- Reporters' emails are only kept while they're useful: removed 90 days after the report is
-- resolved (decided 2026-10-15). Called by the nightly job (workers/ingest, npm run occurrences).
create function public.purge_old_report_emails(p_days integer default 90) returns integer
language sql volatile security definer set search_path = public as $$
  with purged as (
    update correction_report
       set contact_email = null
     where contact_email is not null
       and status <> 'new'
       and reviewed_at < now() - make_interval(days => p_days)
    returning 1
  )
  select count(*)::integer from purged;
$$;
revoke all on function public.purge_old_report_emails(integer) from public, anon, authenticated;
