-- Admin access for manual data entry.
--
-- Admins are Supabase Auth users listed in app_admin. They can read and write all
-- catalogue tables (including inactive parishes and non-live services). After editing a
-- parish, the admin app expands its schedule (same TypeScript code as the worker) and
-- saves the result with replace_parish_occurrences().

create table public.app_admin (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admin enable row level security;

create function public.is_admin() returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from app_admin where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

create policy app_admin_self on public.app_admin for select to authenticated using (user_id = auth.uid());

-- Full access for admins, alongside the existing public read policies.
create policy diocese_admin on public.diocese for all to authenticated using (is_admin()) with check (is_admin());
create policy parish_admin on public.parish for all to authenticated using (is_admin()) with check (is_admin());
create policy service_admin on public.service for all to authenticated using (is_admin()) with check (is_admin());
create policy exception_admin on public.schedule_exception for all to authenticated using (is_admin()) with check (is_admin());
create policy report_admin on public.correction_report for all to authenticated using (is_admin()) with check (is_admin());

-- Replaces a parish's generated occurrences atomically. Rows are produced by
-- expandParish() in @parish/shared, the same code the nightly worker runs.
create function public.replace_parish_occurrences(p_parish_id uuid, p_rows jsonb)
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  n integer;
begin
  if not is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  delete from service_occurrence where parish_id = p_parish_id;
  insert into service_occurrence
    (parish_id, service_id, exception_id, type, language, starts_at, ends_at, local_date, local_start, local_end, note)
  select p_parish_id, r.service_id, r.exception_id, r.type, r.language, r.starts_at, r.ends_at,
         r.local_date, r.local_start, r.local_end, r.note
  from jsonb_to_recordset(p_rows) as r(
    service_id uuid, exception_id uuid, type service_type, language text, starts_at timestamptz,
    ends_at timestamptz, local_date date, local_start time, local_end time, note text);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.replace_parish_occurrences(uuid, jsonb) from public;
grant execute on function public.replace_parish_occurrences(uuid, jsonb) to authenticated;

-- Overview for the admin parish list: what needs attention first.
create view public.admin_parish_overview with (security_invoker = true) as
select
  p.id, p.slug, p.name, p.city, p.province, p.is_active, p.phone, p.updated_at,
  d.name as diocese_name, d.slug as diocese_slug,
  count(s.id) filter (where s.status = 'live') as live_services,
  count(s.id) filter (where s.status = 'live' and s.type = 'CONFESSION') as confession_services,
  least(min(s.last_verified_at) filter (where s.status = 'live'), p.last_verified_at) as oldest_verified_at
from parish p
join diocese d on d.id = p.diocese_id
left join service s on s.parish_id = p.id
group by p.id, d.id;

grant select on public.admin_parish_overview to authenticated;
revoke all on public.admin_parish_overview from anon;
