-- Phase 2: the manual checking routine, user corrections, and the check queue.

-- Corrections from the app ------------------------------------------------------------
alter table public.correction_report
  add column kind            text not null default 'other'
    check (kind in ('wrong_time', 'missing_time', 'cancelled', 'closed', 'other')),
  add column resolved_by     uuid references auth.users (id) on delete set null,
  add column verification_id bigint references public.verification (id) on delete set null;

-- Anyone may report a problem. No account, no location, an optional email.
-- A simple limit stops one parish being flooded: at most 10 open reports per parish per day.
create function public.submit_correction(
  p_parish_id     uuid,
  p_kind          text,
  p_message       text,
  p_service_id    uuid default null,
  p_contact_email text default null
) returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_message text := btrim(coalesce(p_message, ''));
begin
  if not exists (select 1 from parish where id = p_parish_id and is_active) then
    raise exception 'Unknown parish' using errcode = 'P0002';
  end if;
  if length(v_message) < 3 then
    raise exception 'Please describe what is wrong.' using errcode = '22023';
  end if;
  if length(v_message) > 1000 then
    raise exception 'Please keep the message under 1000 characters.' using errcode = '22023';
  end if;
  if p_service_id is not null
     and not exists (select 1 from service where id = p_service_id and parish_id = p_parish_id) then
    p_service_id := null;
  end if;
  if (select count(*) from correction_report
      where parish_id = p_parish_id and status = 'new' and created_at > now() - interval '1 day') >= 10 then
    raise exception 'This parish already has several reports waiting. Thank you, we will check it soon.'
      using errcode = 'P0001';
  end if;
  insert into correction_report (parish_id, service_id, kind, message, contact_email)
  values (p_parish_id, p_service_id, coalesce(nullif(p_kind, ''), 'other'), v_message, nullif(btrim(p_contact_email), ''))
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.submit_correction(uuid, text, text, uuid, text) from public;
grant execute on function public.submit_correction(uuid, text, text, uuid, text) to anon, authenticated;

-- Recording a check ---------------------------------------------------------------
-- One call, one transaction: log the check; if the source was readable, mark every live time
-- (and upcoming schedule change) at the parish as verified from that source today; and note
-- that the source worked.
create function public.record_check(
  p_parish_id   uuid,
  p_outcome     text,
  p_source_type public.source_type,
  p_source_url  text default null,
  p_source_date date default null,
  p_notes       text default null,
  p_source_id   uuid default null
) returns bigint
language plpgsql security definer
set search_path = public
as $$
declare
  v_id bigint;
begin
  if not is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  insert into verification (parish_id, verified_by, source_type, source_url, source_date, outcome, notes)
  values (p_parish_id, auth.uid(), p_source_type, nullif(p_source_url, ''), p_source_date, p_outcome, nullif(btrim(p_notes), ''))
  returning id into v_id;

  if p_outcome <> 'unreachable' then
    update service
       set last_verified_at = now(),
           source_type = p_source_type,
           source_date = coalesce(p_source_date, source_date),
           source_url = coalesce(nullif(p_source_url, ''), source_url)
     where parish_id = p_parish_id and status = 'live';
    update schedule_exception
       set last_verified_at = now()
     where parish_id = p_parish_id and end_date >= current_date;
  end if;

  if p_source_id is not null then
    update parish_source
       set last_checked_at = now(),
           confirmed = confirmed or p_outcome <> 'unreachable'
     where id = p_source_id and parish_id = p_parish_id;
  end if;
  return v_id;
end $$;
revoke all on function public.record_check(uuid, text, public.source_type, text, date, text, uuid) from public;
grant execute on function public.record_check(uuid, text, public.source_type, text, date, text, uuid) to authenticated;

-- What to check next ---------------------------------------------------------------
-- priority: 1 = open user reports, 2 = unverified (stale/never) with times, 3 = due for the
-- weekly check (> 7 days), 4 = times not entered yet, 9 = up to date.
create view public.check_queue with (security_invoker = true) as
with base as (
  select
    p.id, p.slug, p.name, p.city, p.kind, p.rite, p.region, p.zone, p.is_active, p.last_verified_at,
    d.name as diocese_name,
    verification_state(p.last_verified_at) as verification_state,
    exists (select 1 from service s where s.parish_id = p.id and s.status = 'live') as has_times,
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
    when b.has_times and b.verification_state in ('stale', 'never') then 2
    when b.has_times and b.last_verified_at < now() - interval '7 days' then 3
    when not b.has_times then 4
    else 9
  end as priority,
  case
    when b.open_reports > 0 then b.open_reports || ' user report' || case when b.open_reports > 1 then 's' else '' end
    when b.has_times and b.verification_state in ('stale', 'never') then 'Unverified'
    when b.has_times and b.last_verified_at < now() - interval '7 days' then 'Weekly check due'
    when not b.has_times then 'Times not entered'
    else 'Up to date'
  end as reason
from base b;
grant select on public.check_queue to authenticated;
revoke all on public.check_queue from anon;

-- Overview gains region/zone and open reports.
drop view public.admin_parish_overview;
create view public.admin_parish_overview with (security_invoker = true) as
select
  p.id, p.slug, p.name, p.city, p.province, p.is_active, p.phone, p.updated_at, p.kind, p.rite,
  p.region, p.zone,
  p.last_verified_at, verification_state(p.last_verified_at) as verification_state, p.location_verified,
  d.name as diocese_name, d.slug as diocese_slug,
  count(s.id) filter (where s.status = 'live') as live_services,
  count(s.id) filter (where s.status = 'live' and s.type = 'CONFESSION') as confession_services,
  least(min(s.last_verified_at) filter (where s.status = 'live'), p.last_verified_at) as oldest_verified_at,
  (select count(*) from correction_report r where r.parish_id = p.id and r.status = 'new') as open_reports
from parish p
join diocese d on d.id = p.diocese_id
left join service s on s.parish_id = p.id
group by p.id, d.id;
grant select on public.admin_parish_overview to authenticated;
revoke all on public.admin_parish_overview from anon;
