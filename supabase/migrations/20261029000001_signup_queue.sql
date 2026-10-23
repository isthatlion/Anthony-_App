-- Parish manager accounts, phase 3: self-sign-up, the review queue, requests for more parishes
-- (including parishes not listed yet), and change requests for details managers can't edit.
--
-- Sign-up goes through Supabase Auth (which checks the hCaptcha and limits sign-ups per IP
-- address). The form's answers travel with the sign-up; a trigger turns them into an account
-- and a request. Nothing reaches the admins until the person has confirmed their email.

-- Requests for access ----------------------------------------------------------------------------
create table public.access_request (
  id                  uuid primary key default gen_random_uuid(),
  account_id          uuid not null references public.account (id) on delete cascade,
  kind                text not null check (kind in ('signup', 'more_parishes')),
  parish_ids          uuid[] not null default '{}',
  new_parish          jsonb,                -- a parish we don't list yet: {name, address, city, website, phone}
  message             text,                 -- the applicant's note: who they are, how to check
  status              text not null default 'pending'
                      check (status in ('pending_email_verification', 'pending', 'needs_info', 'approved', 'rejected', 'withdrawn')),
  info_question       text,                 -- the admin's question when more information is needed
  info_reply          text,
  approved_parish_ids uuid[],               -- may be fewer than requested
  decision_reason     text,                 -- shown to the applicant when rejected
  decided_by          uuid references public.account (id) on delete set null,
  decided_at          timestamptz,
  submitted_at        timestamptz not null default now(),   -- when it reached the queue (after email confirmation)
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index access_request_status_idx on public.access_request (status, submitted_at);
create index access_request_account_idx on public.access_request (account_id, created_at desc);
create trigger access_request_touch before update on public.access_request
  for each row execute function public.touch_updated_at();

-- Rejected people may apply again only after an admin allows it.
alter table public.account add column may_reapply boolean not null default false;

alter table public.access_request enable row level security;
revoke all on public.access_request from anon;
create policy request_self  on public.access_request for select to authenticated
  using (account_id = my_account_id());
create policy request_admin on public.access_request for select to authenticated using (is_admin());
-- All writes go through the functions below.

-- Change requests: name, address, map location, diocese ----------------------------------------
create table public.parish_change_request (
  id              uuid primary key default gen_random_uuid(),
  parish_id       uuid not null references public.parish (id) on delete cascade,
  account_id      uuid references public.account (id) on delete set null,
  changes         jsonb not null,           -- only the fields being changed: name, address_line, city, province, postal_code, lat, lng, diocese_id
  message         text,
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  decision_reason text,
  decided_by      uuid references public.account (id) on delete set null,
  decided_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index parish_change_request_status_idx on public.parish_change_request (status, created_at);
create index parish_change_request_parish_idx on public.parish_change_request (parish_id, created_at desc);
create trigger parish_change_request_touch before update on public.parish_change_request
  for each row execute function public.touch_updated_at();
alter table public.parish_change_request enable row level security;
revoke all on public.parish_change_request from anon;
create policy change_manager_read on public.parish_change_request for select to authenticated using (is_manager_of(parish_id));
create policy change_admin_read   on public.parish_change_request for select to authenticated using (is_admin());

-- Helpers -----------------------------------------------------------------------------------------

-- Trims and caps free text so a form can't store novels.
create function public.clean_text(p text, p_max int default 2000) returns text
language sql immutable as $$
  select nullif(left(btrim(p), p_max), '');
$$;

-- Only active parishes that exist; at most 10 per request.
create function public.valid_parish_ids(p_ids uuid[]) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id order by name), '{}')
  from (select id, name from parish where id = any (coalesce(p_ids, '{}')) and is_active limit 10) p;
$$;

-- A "not listed" parish: keep only the expected fields, each trimmed.
create function public.clean_new_parish(p jsonb) returns jsonb
language sql immutable as $$
  select case when p is null or jsonb_typeof(p) <> 'object' or clean_text(p ->> 'name', 200) is null then null
    else jsonb_strip_nulls(jsonb_build_object(
      'name', clean_text(p ->> 'name', 200), 'address', clean_text(p ->> 'address', 300),
      'city', clean_text(p ->> 'city', 100), 'website', clean_text(p ->> 'website', 300),
      'phone', clean_text(p ->> 'phone', 50)))
  end;
$$;

-- Self-sign-up: a new Auth user whose sign-up carried the form ---------------------------------
create function public.handle_signup() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  f        jsonb := new.raw_user_meta_data -> 'anthony_signup';
  v_ids    uuid[];
  v_new    jsonb;
  v_acct   uuid;
  v_ok     boolean := new.email_confirmed_at is not null;
begin
  if f is null or jsonb_typeof(f) <> 'object' then
    return new;  -- an ordinary sign-up (e.g. from an invite link)
  end if;
  -- One account per email. Existing, invited and rejected people are never duplicated here.
  if exists (select 1 from account where lower(email) = lower(new.email)) then
    return new;
  end if;
  v_ids := valid_parish_ids(array(select jsonb_array_elements_text(coalesce(f -> 'parish_ids', '[]'))::uuid));
  v_new := clean_new_parish(f -> 'new_parish');
  if cardinality(v_ids) = 0 and v_new is null then
    return new;  -- nothing asked for; the form doesn't allow this
  end if;

  perform set_config('anthony.source', 'system', true);  -- audit: written by the sign-up itself
  insert into account (user_id, email, full_name, phone, parish_role, role, status)
  values (new.id, lower(new.email), clean_text(f ->> 'full_name', 200), clean_text(f ->> 'phone', 50),
          case when f ->> 'parish_role' in ('pastor', 'parish_secretary', 'office_staff', 'volunteer', 'other') then f ->> 'parish_role' end,
          'parish_manager', (case when v_ok then 'pending_review' else 'pending_email_verification' end)::public.account_status)
  returning id into v_acct;
  insert into access_request (account_id, kind, parish_ids, new_parish, message, status)
  values (v_acct, 'signup', v_ids, v_new, clean_text(f ->> 'message'), case when v_ok then 'pending' else 'pending_email_verification' end);
  perform set_config('anthony.source', '', true);
  return new;
end $$;
create trigger anthony_signup after insert on auth.users
  for each row execute function public.handle_signup();

-- Email confirmed: the request now goes to the admins.
create function public.handle_email_confirmed() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_acct uuid;
begin
  perform set_config('anthony.source', 'system', true);
  update account set status = 'pending_review', status_changed_at = now()
   where user_id = new.id and status = 'pending_email_verification'
  returning id into v_acct;
  if v_acct is not null then
    update access_request set status = 'pending', submitted_at = now()
     where account_id = v_acct and status = 'pending_email_verification';
  end if;
  perform set_config('anthony.source', '', true);
  return new;
end $$;
create trigger anthony_email_confirmed after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.handle_email_confirmed();

-- Signed-in people asking for parishes --------------------------------------------------------
-- Active managers: more parishes. Rejected people whom an admin has allowed: a new application.
create function public.request_parishes(p_parish_ids uuid[], p_new_parish jsonb default null, p_message text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  a     account;
  v_ids uuid[];
  v_new jsonb := clean_new_parish(p_new_parish);
  v_id  uuid;
begin
  select * into a from account where user_id = auth.uid();
  if not found or a.role <> 'parish_manager' then
    raise exception 'Only parish manager accounts can ask for parishes.' using errcode = '42501';
  end if;
  if not mfa_satisfied() then
    raise exception 'Enter your two-step code first.' using errcode = '42501';
  end if;
  if not (a.status = 'active' or (a.status = 'rejected' and a.may_reapply)) then
    raise exception 'Your account can’t make requests right now.' using errcode = '42501';
  end if;
  -- Already managed parishes don't need asking for.
  v_ids := array(select x from unnest(valid_parish_ids(p_parish_ids)) x
                 where not exists (select 1 from parish_manager pm where pm.account_id = a.id and pm.parish_id = x));
  if cardinality(v_ids) = 0 and v_new is null then
    raise exception 'Choose a parish, or tell us about one that isn’t listed.' using errcode = '22023';
  end if;
  if exists (select 1 from access_request where account_id = a.id and status in ('pending', 'needs_info')) then
    raise exception 'You already have a request waiting. We’ll get back to you soon.' using errcode = '22023';
  end if;
  if (select count(*) from access_request where account_id = a.id and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Too many requests today. Please try again tomorrow.' using errcode = '54000';
  end if;

  insert into access_request (account_id, kind, parish_ids, new_parish, message)
  values (a.id, case when a.status = 'active' then 'more_parishes' else 'signup' end, v_ids, v_new, clean_text(p_message))
  returning id into v_id;
  if a.status = 'rejected' then
    update account set status = 'pending_review', may_reapply = false, status_reason = null, status_changed_at = now() where id = a.id;
  end if;
  return v_id;
end $$;

-- The applicant answers an admin's question; the request goes back to the queue.
create function public.answer_request(p_request_id uuid, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if clean_text(p_reply) is null then
    raise exception 'Write your answer first.' using errcode = '22023';
  end if;
  update access_request set info_reply = clean_text(p_reply), status = 'pending', submitted_at = now()
   where id = p_request_id and account_id = my_account_id() and status = 'needs_info';
  if not found then
    raise exception 'This request isn’t waiting for an answer.' using errcode = '22023';
  end if;
end $$;

-- Admin decisions ------------------------------------------------------------------------------
-- p_decision: 'approve' (p_parish_ids may be fewer than, or different from, those requested,
-- e.g. a parish just added for a "not listed" request), 'reject' (reason required), or
-- 'needs_info' (question required).
create function public.admin_decide_request(
  p_request_id uuid, p_decision text, p_parish_ids uuid[] default null, p_message text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  r access_request;
  a account;
  v_ids uuid[];
begin
  if not is_admin() then
    raise exception 'Only admins can decide requests.' using errcode = '42501';
  end if;
  select * into r from access_request where id = p_request_id for update;
  if not found or r.status not in ('pending', 'needs_info') then
    raise exception 'This request has already been decided.' using errcode = '22023';
  end if;
  select * into a from account where id = r.account_id for update;

  if p_decision = 'approve' then
    select coalesce(array_agg(id), '{}') into v_ids from parish where id = any (coalesce(p_parish_ids, '{}'));
    if cardinality(v_ids) = 0 then
      raise exception 'Choose at least one parish to approve.' using errcode = '22023';
    end if;
    insert into parish_manager (account_id, parish_id, assigned_by)
    select a.id, x, my_account_id() from unnest(v_ids) x on conflict do nothing;
    update access_request set status = 'approved', approved_parish_ids = v_ids, decision_reason = clean_text(p_message),
           decided_by = my_account_id(), decided_at = now() where id = r.id;
    if a.status in ('pending_review', 'rejected') then
      update account set status = 'active', status_reason = null, status_changed_at = now() where id = a.id;
    end if;
  elsif p_decision = 'reject' then
    if clean_text(p_message) is null then
      raise exception 'Give a reason; the applicant will see it.' using errcode = '22023';
    end if;
    update access_request set status = 'rejected', decision_reason = clean_text(p_message),
           decided_by = my_account_id(), decided_at = now() where id = r.id;
    -- A first application rejected: the account is rejected. An active manager keeps their parishes.
    if a.status = 'pending_review' then
      update account set status = 'rejected', status_reason = clean_text(p_message), may_reapply = false, status_changed_at = now()
       where id = a.id;
    end if;
  elsif p_decision = 'needs_info' then
    if clean_text(p_message) is null then
      raise exception 'Write the question for the applicant.' using errcode = '22023';
    end if;
    update access_request set status = 'needs_info', info_question = clean_text(p_message), info_reply = null where id = r.id;
  else
    raise exception 'Unknown decision %', p_decision using errcode = '22023';
  end if;
end $$;

-- Admin: let a rejected person apply again (after reviewing why they were rejected).
create function public.admin_allow_reapply(p_account_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  update account set may_reapply = true where id = p_account_id and status = 'rejected';
  if not found then
    raise exception 'Only rejected accounts can be allowed to apply again.' using errcode = '22023';
  end if;
end $$;

-- Change requests ------------------------------------------------------------------------------
create function public.request_parish_change(p_parish_id uuid, p_changes jsonb, p_message text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  allowed constant text[] := array['name', 'address_line', 'city', 'province', 'postal_code', 'lat', 'lng', 'diocese_id'];
  v_changes jsonb;
  v_id uuid;
begin
  if not is_manager_of(p_parish_id) then
    raise exception 'Only this parish’s managers can ask for changes.' using errcode = '42501';
  end if;
  select coalesce(jsonb_object_agg(key, value), '{}') into v_changes
  from jsonb_each(coalesce(p_changes, '{}')) where key = any (allowed) and value <> 'null'::jsonb;
  if v_changes = '{}' then
    raise exception 'Nothing to change.' using errcode = '22023';
  end if;
  if (v_changes ? 'lat') <> (v_changes ? 'lng') then
    raise exception 'A map location needs both latitude and longitude.' using errcode = '22023';
  end if;
  if (select count(*) from parish_change_request where parish_id = p_parish_id and status = 'pending') >= 5 then
    raise exception 'This parish already has several changes waiting. We’ll get to them soon.' using errcode = '54000';
  end if;
  insert into parish_change_request (parish_id, account_id, changes, message)
  values (p_parish_id, my_account_id(), v_changes, clean_text(p_message))
  returning id into v_id;
  return v_id;
end $$;

create function public.admin_decide_change(p_request_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  r parish_change_request;
  c jsonb;
begin
  if not is_admin() then
    raise exception 'Only admins can decide change requests.' using errcode = '42501';
  end if;
  select * into r from parish_change_request where id = p_request_id and status = 'pending' for update;
  if not found then
    raise exception 'This change request has already been decided.' using errcode = '22023';
  end if;
  c := r.changes;
  if p_approve then
    update parish set
      name         = coalesce(c ->> 'name', name),
      address_line = coalesce(c ->> 'address_line', address_line),
      city         = coalesce(c ->> 'city', city),
      province     = coalesce(c ->> 'province', province),
      postal_code  = coalesce(c ->> 'postal_code', postal_code),
      diocese_id   = coalesce((c ->> 'diocese_id')::uuid, diocese_id),
      location     = case when c ? 'lat'
                          then format('SRID=4326;POINT(%s %s)', (c ->> 'lng')::float8, (c ->> 'lat')::float8)::extensions.geography
                          else location end
    where id = r.parish_id;
  elsif clean_text(p_reason) is null then
    raise exception 'Give a reason; the parish will see it.' using errcode = '22023';
  end if;
  update parish_change_request
     set status = case when p_approve then 'approved' else 'rejected' end,
         decision_reason = clean_text(p_reason), decided_by = my_account_id(), decided_at = now()
   where id = r.id;
end $$;

-- Queue for the admin menu badge.
create function public.admin_waiting_count() returns integer
language sql stable security definer set search_path = public as $$
  select case when not is_admin() then 0 else
    (select count(*) from access_request where status = 'pending')::int
  + (select count(*) from parish_change_request where status = 'pending')::int end;
$$;

-- Permissions ----------------------------------------------------------------------------------
revoke execute on function public.handle_signup(), public.handle_email_confirmed() from public, anon, authenticated;
revoke execute on function public.request_parishes(uuid[], jsonb, text), public.answer_request(uuid, text),
  public.admin_decide_request(uuid, text, uuid[], text), public.admin_allow_reapply(uuid),
  public.request_parish_change(uuid, jsonb, text), public.admin_decide_change(uuid, boolean, text),
  public.admin_waiting_count() from public, anon;
grant execute on function public.request_parishes(uuid[], jsonb, text), public.answer_request(uuid, text),
  public.admin_decide_request(uuid, text, uuid[], text), public.admin_allow_reapply(uuid),
  public.request_parish_change(uuid, jsonb, text), public.admin_decide_change(uuid, boolean, text),
  public.admin_waiting_count() to authenticated;

-- Audit: requests and decisions are logged like everything else.
create trigger audit after insert or update or delete on public.access_request        for each row execute function public.audit_row();
create trigger audit after insert or update or delete on public.parish_change_request for each row execute function public.audit_row();

create or replace function public.audit_row() returns trigger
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
    where k not in ('updated_at', 'last_login_at') and v_after -> k is distinct from v_before -> k;
    if v_changed is null then
      return null;  -- nothing but timestamps changed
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
         when tg_table_name in ('parish_manager', 'access_request', 'parish_change_request') then (v_row ->> 'account_id')::uuid end,
    v_before, v_after, v_changed);
  return null;
end $$;
