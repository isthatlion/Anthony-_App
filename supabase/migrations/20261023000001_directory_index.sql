-- Indexing a diocese's online directory on request ("Index now" in the admin site).
-- The admin site queues a run; the indexer (workers/ingest, `npm run indexer`) picks it up,
-- reads the directory politely, and records what it did here.
--
-- Times taken from a directory are saved as live services with source_type 'diocesan_directory'
-- and no verification date, so the app labels them "From the diocesan directory, not yet checked
-- against the bulletin". The indexer never changes services a person entered or checked.

create table public.directory_index_run (
  id            bigint generated always as identity primary key,
  diocese_id    uuid not null references public.diocese (id) on delete cascade,
  requested_by  uuid references auth.users (id) on delete set null,
  requested_at  timestamptz not null default now(),
  status        text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  started_at    timestamptz,
  finished_at   timestamptz,
  -- { pagesRead, parishesSeen, parishesAdded, timesAdded, timesChanged, timesUnchanged,
  --   skippedChecked, missingFromDirectory: [names], errors: [..] }
  summary       jsonb,
  error         text
);
create index directory_index_run_diocese_idx on public.directory_index_run (diocese_id, requested_at desc);

alter table public.directory_index_run enable row level security;
create policy index_run_admin on public.directory_index_run for all to authenticated using (is_admin()) with check (is_admin());

-- Wake the indexer as soon as a run is queued.
create function public.notify_directory_index() returns trigger
language plpgsql as $$
begin
  perform pg_notify('directory_index', new.id::text);
  return new;
end $$;
create trigger directory_index_run_notify after insert on public.directory_index_run
  for each row execute function public.notify_directory_index();

-- Check queue: parishes whose only times come from a directory are "to confirm".
drop view public.check_queue;
create view public.check_queue with (security_invoker = true) as
with base as (
  select
    p.id, p.slug, p.name, p.city, p.kind, p.rite, p.region, p.zone, p.is_active, p.last_verified_at,
    d.name as diocese_name,
    verification_state(p.last_verified_at) as verification_state,
    exists (select 1 from service s where s.parish_id = p.id and s.status = 'live') as has_times,
    exists (select 1 from service s where s.parish_id = p.id and s.status = 'live'
            and s.source_type <> 'diocesan_directory') as has_checked_times,
    (select count(*) from correction_report r where r.parish_id = p.id and r.status = 'new') as open_reports,
    (select ps.id from parish_source ps where ps.parish_id = p.id
      order by ps.is_primary desc, ps.confirmed desc, (ps.kind in ('bulletin_pdf', 'bulletin_listing')) desc, ps.created_at
      limit 1) as primary_source_id
  from parish p
  join diocese d on d.id = p.diocese_id
  where p.is_active
)
select b.*,
  case
    when b.open_reports > 0 then 1
    when b.has_checked_times and b.verification_state in ('stale', 'never') then 2
    when b.has_checked_times and b.last_verified_at < now() - interval '7 days' then 3
    when not b.has_checked_times then 4
    else 9
  end as priority,
  case
    when b.open_reports > 0 then b.open_reports || ' user report' || case when b.open_reports > 1 then 's' else '' end
    when b.has_checked_times and b.verification_state in ('stale', 'never') then 'Unverified'
    when b.has_checked_times and b.last_verified_at < now() - interval '7 days' then 'Weekly check due'
    when b.has_times then 'Directory times to confirm'
    else 'Times not entered'
  end as reason
from base b;
grant select on public.check_queue to authenticated;
revoke all on public.check_queue from anon;
