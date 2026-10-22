-- Parish manager accounts, phase 1: accounts and statuses, parish assignments, one permission
-- check used everywhere (can_edit_parish), two-factor required for admins, and an audit log
-- written by the database itself so no screen or API call can skip it.
--
-- Roles: admin (our team, every parish), parish_manager (only assigned parishes), public (read).
-- Only `active` accounts can change anything; every rule below is enforced here, not in the UI.

-- Accounts ----------------------------------------------------------------------------------
create type public.account_status as enum
  ('pending_email_verification', 'pending_review', 'invited', 'active', 'rejected', 'deactivated');
create type public.account_role as enum ('admin', 'parish_manager');

create table public.account (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid unique references auth.users (id) on delete set null,  -- null until they first sign in
  email             text not null,
  full_name         text,
  phone             text,
  parish_role       text check (parish_role in ('pastor', 'parish_secretary', 'office_staff', 'volunteer', 'other')),
  role              public.account_role not null default 'parish_manager',
  status            public.account_status not null,
  status_reason     text,                      -- e.g. why a request was rejected
  status_changed_at timestamptz not null default now(),
  created_by        uuid references public.account (id) on delete set null,
  last_login_at     timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index account_email_idx on public.account (lower(email));
create trigger account_touch before update on public.account
  for each row execute function public.touch_updated_at();

-- One account can manage several parishes; one parish can have several managers.
create table public.parish_manager (
  account_id  uuid not null references public.account (id) on delete cascade,
  parish_id   uuid not null references public.parish (id) on delete cascade,
  assigned_by uuid references public.account (id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (account_id, parish_id)
);
create index parish_manager_parish_idx on public.parish_manager (parish_id);

-- Existing admins become admin accounts.
insert into public.account (user_id, email, role, status)
select a.user_id, u.email, 'admin', 'active'
from public.app_admin a join auth.users u on u.id = a.user_id;

-- Permission checks ------------------------------------------------------------------------------

-- Two-factor: a session is 'aal2' after the person has entered their authenticator code.
create function public.session_aal() returns text
language sql stable as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1');
$$;

-- People who have turned two-factor on must use it (the pattern recommended by Supabase).
create function public.mfa_satisfied() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select session_aal() = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;

-- Admins: an active admin account, signed in with two-factor. Required, not optional.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select session_aal() = 'aal2'
     and exists (select 1 from account a where a.user_id = auth.uid() and a.role = 'admin' and a.status = 'active');
$$;

-- For the admin site's sign-in screen: 'ok', 'needs_mfa' (admin, but no two-factor yet this
-- session), or 'none'.
create function public.admin_access() returns text
language sql stable security definer set search_path = public as $$
  select case
    when not exists (select 1 from account a where a.user_id = auth.uid() and a.role = 'admin' and a.status = 'active') then 'none'
    when session_aal() = 'aal2' then 'ok'
    else 'needs_mfa'
  end;
$$;

-- The one rule for changing a parish's data: an admin, or an ACTIVE parish manager assigned to
-- that parish (pending, invited, rejected and deactivated accounts never qualify).
create function public.can_edit_parish(p_parish_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin()
      or (mfa_satisfied() and exists (
            select 1 from parish_manager pm join account a on a.id = pm.account_id
            where pm.parish_id = p_parish_id and a.user_id = auth.uid()
              and a.role = 'parish_manager' and a.status = 'active'));
$$;

-- True for an active parish manager acting on their own parish (not an admin).
create function public.is_manager_of(p_parish_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not is_admin() and can_edit_parish(p_parish_id);
$$;

grant execute on function public.session_aal(), public.mfa_satisfied(), public.admin_access(),
  public.can_edit_parish(uuid), public.is_manager_of(uuid) to anon, authenticated;

-- The old admin list is now part of `account`.
drop policy app_admin_self on public.app_admin;
drop table public.app_admin;

-- Row-level security ---------------------------------------------------------------------------
alter table public.account        enable row level security;
alter table public.parish_manager enable row level security;

create policy account_self  on public.account for select to authenticated using (user_id = auth.uid());
create policy account_admin on public.account for all to authenticated using (is_admin()) with check (is_admin());
create policy pm_self  on public.parish_manager for select to authenticated
  using (account_id in (select id from public.account where user_id = auth.uid()));
create policy pm_admin on public.parish_manager for all to authenticated using (is_admin()) with check (is_admin());

-- Parishes: admins do everything; managers see and update their own (phone and website only,
-- enforced by parish_manager_guard below). Only admins add or delete parishes.
create policy parish_manager_read   on public.parish for select to authenticated using (can_edit_parish(id));
create policy parish_manager_update on public.parish for update to authenticated
  using (is_manager_of(id)) with check (is_manager_of(id));

-- Times, schedule changes and seasons: anyone who can edit the parish.
drop policy service_admin   on public.service;
drop policy exception_admin on public.schedule_exception;
drop policy season_admin    on public.schedule_season;
create policy service_edit   on public.service            for all to authenticated
  using (can_edit_parish(parish_id)) with check (can_edit_parish(parish_id));
create policy exception_edit on public.schedule_exception for all to authenticated
  using (can_edit_parish(parish_id)) with check (can_edit_parish(parish_id));
create policy season_edit    on public.schedule_season    for all to authenticated
  using (can_edit_parish(parish_id)) with check (can_edit_parish(parish_id));

-- Sources: managers may keep their website and bulletin links up to date.
create policy source_manager on public.parish_source for all to authenticated
  using (is_manager_of(parish_id) and kind in ('website', 'website_schedule', 'bulletin_pdf', 'bulletin_listing'))
  with check (is_manager_of(parish_id) and kind in ('website', 'website_schedule', 'bulletin_pdf', 'bulletin_listing'));

-- Checks ("Times are still correct"): managers may see their own parish's history.
create policy verify_manager_read on public.verification for select to authenticated using (is_manager_of(parish_id));

-- Managers may change only contact fields on the parish record. Name, address, location,
-- diocese and the rest go through a change request to the admins.
create function public.parish_manager_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  -- lat/lng are computed from `location` (still protected) and are blank while this trigger runs.
  allowed constant text[] := array['phone', 'website', 'updated_at', 'last_verified_at', 'lat', 'lng'];
begin
  if auth.uid() is not null and not is_admin() then
    if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
      raise exception 'Parish managers can change the phone number and website here. Ask for other changes with a change request.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger parish_manager_guard before update on public.parish
  for each row execute function public.parish_manager_guard();

-- A parish's own edits: labelled "Updated by the parish" and counted as confirmed today.
create function public.stamp_parish_edit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and is_manager_of(new.parish_id) then
    new.source_type := 'parish_dashboard';
    new.source_date := current_date;
    new.last_verified_at := now();
  end if;
  return new;
end $$;
create trigger service_parish_edit   before insert or update on public.service
  for each row execute function public.stamp_parish_edit();
create trigger exception_parish_edit before insert or update on public.schedule_exception
  for each row execute function public.stamp_parish_edit();

-- Functions that change data now ask can_edit_parish instead of "admin only".
create or replace function public.replace_parish_occurrences(p_parish_id uuid, p_rows jsonb)
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  n integer;
begin
  if not can_edit_parish(p_parish_id) then
    raise exception 'not allowed for this parish' using errcode = '42501';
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

-- "Times are still correct": a manager's confirmation is always recorded as the parish's own.
create or replace function public.record_check(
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
  v_type public.source_type := p_source_type;
begin
  if not can_edit_parish(p_parish_id) then
    raise exception 'not allowed for this parish' using errcode = '42501';
  end if;
  if not is_admin() then
    v_type := 'parish_dashboard';
  end if;
  insert into verification (parish_id, verified_by, source_type, source_url, source_date, outcome, notes)
  values (p_parish_id, auth.uid(), v_type, nullif(p_source_url, ''), p_source_date, p_outcome, nullif(btrim(p_notes), ''))
  returning id into v_id;

  if p_outcome <> 'unreachable' then
    update service
       set last_verified_at = now(),
           source_type = v_type,
           source_date = coalesce(p_source_date, source_date, case when v_type = 'parish_dashboard' then current_date end),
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

-- Audit log --------------------------------------------------------------------------------------
-- Every change to parish data, accounts and assignments: who, what (before and after), when,
-- and the source. Written by triggers, so it can't be skipped. Admins read it; nobody edits it.
create table public.audit_log (
  id               bigint generated always as identity primary key,
  at               timestamptz not null default now(),
  source           text not null check (source in ('admin', 'parish_manager', 'pipeline', 'user_report', 'system')),
  actor_user_id    uuid,
  actor_account_id uuid,
  actor_email      text,
  action           text not null check (action in ('insert', 'update', 'delete')),
  table_name       text not null,
  row_id           text,
  parish_id        uuid,
  account_id       uuid,                 -- the account affected (account and assignment changes)
  before           jsonb,
  after            jsonb,
  changed          text[]                -- columns that changed (updates)
);
create index audit_log_at_idx      on public.audit_log (at desc);
create index audit_log_parish_idx  on public.audit_log (parish_id, at desc);
create index audit_log_account_idx on public.audit_log (account_id, at desc);
alter table public.audit_log enable row level security;
create policy audit_admin_read on public.audit_log for select to authenticated using (is_admin());

-- Who is acting. Server jobs say so with the `anthony.source` setting ('pipeline'); the public
-- report form is 'user_report'. Unlabelled server writes (migrations, seeds, copies between
-- databases) aren't logged.
create function public.audit_source() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    nullif(current_setting('anthony.source', true), ''),
    case
      when auth.uid() is null and auth.role() = 'anon' then 'user_report'   -- the public report form
      when auth.uid() is null then null
      when is_admin() then 'admin'
      when exists (select 1 from account where user_id = auth.uid()) then 'parish_manager'
      else 'user_report'
    end);
$$;

create function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_source  text := audit_source();
  v_before  jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_after   jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row     jsonb := coalesce(v_after, v_before);
  v_changed text[];
  v_account account;
begin
  if v_source is null then
    return null;
  end if;
  -- Reporters' emails are deleted 90 days after their report is resolved; never keep copies here.
  if tg_table_name = 'correction_report' then
    v_before := v_before - 'contact_email';
    v_after := v_after - 'contact_email';
    v_row := v_row - 'contact_email';
  end if;
  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_changed
    from jsonb_object_keys(v_after) k
    where k <> 'updated_at' and v_after -> k is distinct from v_before -> k;
    if v_changed is null then
      return null;  -- nothing but the timestamp changed
    end if;
  end if;
  select * into v_account from account where user_id = auth.uid();
  insert into audit_log (source, actor_user_id, actor_account_id, actor_email, action, table_name, row_id,
                         parish_id, account_id, before, after, changed)
  values (
    v_source, auth.uid(), v_account.id, v_account.email, lower(tg_op), tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'account_id'),
    case when tg_table_name = 'parish' then (v_row ->> 'id')::uuid else (v_row ->> 'parish_id')::uuid end,
    case when tg_table_name = 'account' then (v_row ->> 'id')::uuid
         when tg_table_name = 'parish_manager' then (v_row ->> 'account_id')::uuid end,
    v_before, v_after, v_changed);
  return null;
end $$;

create trigger audit after insert or update or delete on public.parish             for each row execute function public.audit_row();
create trigger audit after insert or update or delete on public.service            for each row execute function public.audit_row();
create trigger audit after insert or update or delete on public.schedule_exception for each row execute function public.audit_row();
create trigger audit after insert or update or delete on public.schedule_season    for each row execute function public.audit_row();
create trigger audit after insert or update or delete on public.parish_source      for each row execute function public.audit_row();
create trigger audit after insert or update or delete on public.account            for each row execute function public.audit_row();
create trigger audit after insert or update or delete on public.parish_manager     for each row execute function public.audit_row();
create trigger audit after insert or update or delete on public.correction_report  for each row execute function public.audit_row();
create trigger audit after insert                      on public.verification       for each row execute function public.audit_row();
