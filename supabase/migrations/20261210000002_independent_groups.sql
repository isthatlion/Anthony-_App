-- Groups and events that aren't run by a parish.
--
-- run_by = 'parish': as before. The parish's managers (and admins) run it; parish_id is required.
-- run_by = 'organizer': run by organizer accounts (approved by an admin, like parish managers).
--   It has its own address and map pin. parish_id, if set, is a parish it's CONNECTED to: the
--   organizer asked and that parish accepted. Connecting only lists the group on the parish's
--   page; the parish can't edit it (only disconnect it), and the organizer can't edit the parish.
-- An organizer's events belong to their group (group_id set, parish_id null).

-- Audit log: organizers are a source of their own.
alter table public.audit_log drop constraint audit_log_source_check;
alter table public.audit_log add constraint audit_log_source_check
  check (source in ('admin', 'parish_manager', 'organizer', 'pipeline', 'user_report', 'system'));

create or replace function public.audit_source() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    nullif(current_setting('anthony.source', true), ''),
    case
      when auth.uid() is null and auth.role() = 'anon' then 'user_report'   -- the public report form
      when auth.uid() is null then null
      when is_admin() then 'admin'
      when exists (select 1 from account where user_id = auth.uid() and role = 'organizer') then 'organizer'
      when exists (select 1 from account where user_id = auth.uid()) then 'parish_manager'
      else 'user_report'
    end);
$$;

-- Groups -------------------------------------------------------------------------------------------
alter table public.parish_group
  alter column parish_id drop not null,
  add column run_by   text not null default 'parish' check (run_by in ('parish', 'organizer')),
  add column city     text check (char_length(city) <= 100),
  add column location extensions.geography(point, 4326),
  add column lat      double precision generated always as (extensions.st_y(location::extensions.geometry)) stored,
  add column lng      double precision generated always as (extensions.st_x(location::extensions.geometry)) stored,
  add column timezone text not null default 'America/Toronto',
  add constraint group_parish_or_place check (
    (run_by = 'parish' and parish_id is not null)
    or (run_by = 'organizer' and address is not null and city is not null and location is not null));
create index parish_group_location_idx on public.parish_group using gist (location);

-- A parish that's deleted takes its own groups and events with it; groups connected to it stay
-- (and are simply no longer connected).
alter table public.parish_group drop constraint parish_group_parish_id_fkey;
alter table public.parish_group add constraint parish_group_parish_id_fkey
  foreign key (parish_id) references public.parish (id) on delete set null;

-- Events -------------------------------------------------------------------------------------------
alter table public.parish_event
  alter column parish_id drop not null,
  add column city     text check (char_length(city) <= 100),
  add column location extensions.geography(point, 4326),
  add column lat      double precision generated always as (extensions.st_y(location::extensions.geometry)) stored,
  add column lng      double precision generated always as (extensions.st_x(location::extensions.geometry)) stored,
  -- A parish's event (parish_id), or an organizer group's event (group_id only).
  add constraint event_has_owner check (parish_id is not null or group_id is not null),
  -- An organizer's event held somewhere other than the group's usual place needs a map pin.
  add constraint event_place_has_pin check (parish_id is not null or address is null or location is not null);
create index parish_event_location_idx on public.parish_event using gist (location);

alter table public.parish_event drop constraint parish_event_parish_id_fkey;
alter table public.parish_event add constraint parish_event_parish_id_fkey
  foreign key (parish_id) references public.parish (id) on delete set null;

create function public.delete_parish_community() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from parish_event where parish_id = old.id;
  delete from parish_group where parish_id = old.id and run_by = 'parish';
  return old;
end $$;
create trigger parish_delete_community before delete on public.parish
  for each row execute function public.delete_parish_community();

-- An event "hosted by" a group: a parish's event may name one of its own (or connected) groups;
-- an event without a parish must belong to an organizer's group.
create or replace function public.event_group_same_parish() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  g parish_group;
begin
  if new.group_id is null then
    return new;
  end if;
  select * into g from parish_group where id = new.group_id;
  if new.parish_id is null and g.run_by <> 'organizer' then
    raise exception 'A parish group''s events belong to the parish.' using errcode = '23514';
  end if;
  if new.parish_id is not null and g.parish_id is distinct from new.parish_id then
    raise exception 'That group belongs to another parish.' using errcode = '23514';
  end if;
  return new;
end $$;

-- Organizers ---------------------------------------------------------------------------------------
create table public.group_organizer (
  account_id uuid not null references public.account (id) on delete cascade,
  -- Checked at commit, so a new group's organizer can be recorded while the group is being saved.
  group_id   uuid not null references public.parish_group (id) on delete cascade deferrable initially deferred,
  added_at   timestamptz not null default now(),
  primary key (account_id, group_id)
);
create index group_organizer_group_idx on public.group_organizer (group_id);

-- An active organizer account (with its two-step code, if turned on).
create function public.is_active_organizer() returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_satisfied() and exists (
    select 1 from account a where a.user_id = auth.uid() and a.role = 'organizer' and a.status = 'active');
$$;

create function public.is_organizer_of(p_group_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_active_organizer() and exists (
    select 1 from group_organizer o join account a on a.id = o.account_id
    where o.group_id = p_group_id and a.user_id = auth.uid());
$$;

-- The one rule for changing a group: admins; a parish's managers for a parish's group; its
-- organizers for an organizer's group. Connecting a group to a parish changes neither.
create function public.can_edit_group(p_group_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (
    select 1 from parish_group g where g.id = p_group_id
      and ((g.run_by = 'parish' and can_edit_parish(g.parish_id))
        or (g.run_by = 'organizer' and is_organizer_of(g.id))));
$$;

-- Events: a parish's event follows the parish; an organizer's event follows its group.
create function public.can_edit_event(p_parish_id uuid, p_group_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_parish_id is not null then can_edit_parish(p_parish_id)
              else p_group_id is not null and can_edit_group(p_group_id) end;
$$;

grant execute on function public.is_active_organizer(), public.is_organizer_of(uuid),
  public.can_edit_group(uuid), public.can_edit_event(uuid, uuid) to anon, authenticated;

-- A new group made by an organizer is theirs. At most 5 groups per organizer, to keep it honest.
create function public.claim_new_group() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_acct uuid;
begin
  if new.run_by <> 'organizer' or is_admin() then
    return new;
  end if;
  select id into v_acct from account where user_id = auth.uid() and role = 'organizer' and status = 'active';
  if v_acct is null then
    return new;
  end if;
  if (select count(*) from group_organizer where account_id = v_acct) >= 5 then
    raise exception 'An organizer account can run up to 5 groups. Contact us if you need more.' using errcode = '54000';
  end if;
  new.id := coalesce(new.id, gen_random_uuid());
  insert into group_organizer (account_id, group_id) values (v_acct, new.id);
  return new;
end $$;
create trigger parish_group_claim before insert on public.parish_group
  for each row execute function public.claim_new_group();

-- Who runs a group, and which parish it's connected to, change only through the functions
-- below (or by an admin).
create function public.group_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or is_admin() or current_setting('anthony.connecting', true) = 'on' then
    return new;
  end if;
  if new.run_by is distinct from old.run_by then
    raise exception 'Only admins can change who runs a group.' using errcode = '42501';
  end if;
  if old.run_by = 'organizer' and new.parish_id is distinct from old.parish_id then
    raise exception 'Ask the parish to connect, or disconnect, from the group''s page.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger parish_group_guard before update on public.parish_group
  for each row execute function public.group_guard();

-- Who can see and change what ----------------------------------------------------------------------
drop policy group_read on public.parish_group;
drop policy group_edit on public.parish_group;
drop policy event_read on public.parish_event;
drop policy event_edit on public.parish_event;

-- The public: live groups (a parish's group only while its parish is listed).
create policy group_read on public.parish_group for select to anon, authenticated using (
  status = 'live'
  and (run_by = 'organizer' or exists (select 1 from public.parish p where p.id = parish_id and p.is_active)));
create policy group_edit_read on public.parish_group for select to authenticated using (can_edit_group(id));
create policy group_insert on public.parish_group for insert to authenticated with check (
  (run_by = 'parish' and can_edit_parish(parish_id))
  or (run_by = 'organizer' and parish_id is null and (is_admin() or is_active_organizer())));
create policy group_update on public.parish_group for update to authenticated
  using (can_edit_group(id))
  with check ((run_by = 'parish' and can_edit_parish(parish_id)) or (run_by = 'organizer' and (is_admin() or is_organizer_of(id))));
create policy group_delete on public.parish_group for delete to authenticated using (can_edit_group(id));

create policy event_read on public.parish_event for select to anon, authenticated using (
  status = 'live' and coalesce(ends_on, starts_on) >= current_date - 1
  and case when parish_id is not null then exists (select 1 from public.parish p where p.id = parish_id and p.is_active)
           else exists (select 1 from public.parish_group g where g.id = group_id and g.status = 'live') end);
create policy event_edit on public.parish_event for all to authenticated
  using (can_edit_event(parish_id, group_id)) with check (can_edit_event(parish_id, group_id));

alter table public.group_organizer enable row level security;
create policy organizer_self  on public.group_organizer for select to authenticated using (account_id = my_account_id());
create policy organizer_admin on public.group_organizer for all to authenticated using (is_admin()) with check (is_admin());
grant select on public.group_organizer to authenticated;
grant insert, update, delete on public.group_organizer to authenticated;

-- Connecting a group to a parish ---------------------------------------------------------------
create table public.group_parish_request (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.parish_group (id) on delete cascade,
  parish_id     uuid not null references public.parish (id) on delete cascade,
  account_id    uuid references public.account (id) on delete set null,     -- who asked
  message       text check (char_length(message) <= 1000),
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  decision_note text check (char_length(decision_note) <= 1000),
  decided_by    uuid references public.account (id) on delete set null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index group_parish_request_one_pending on public.group_parish_request (group_id) where status = 'pending';
create index group_parish_request_parish_idx on public.group_parish_request (parish_id, status);
create trigger group_parish_request_touch before update on public.group_parish_request
  for each row execute function public.touch_updated_at();
alter table public.group_parish_request enable row level security;
revoke all on public.group_parish_request from anon;
create policy connect_read on public.group_parish_request for select to authenticated
  using (is_admin() or is_organizer_of(group_id) or can_edit_parish(parish_id));
grant select on public.group_parish_request to authenticated;
-- All writes go through the functions below.

-- The organizer asks a parish to list their group.
create function public.request_group_connection(p_group_id uuid, p_parish_id uuid, p_message text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  g    parish_group;
  v_id uuid;
begin
  select * into g from parish_group where id = p_group_id;
  if not found or g.run_by <> 'organizer' or not (is_organizer_of(g.id) or is_admin()) then
    raise exception 'Only the group''s organizers can ask a parish to connect.' using errcode = '42501';
  end if;
  if g.parish_id is not null then
    raise exception 'This group is already connected to a parish. Disconnect it first.' using errcode = '22023';
  end if;
  if not exists (select 1 from parish where id = p_parish_id and is_active) then
    raise exception 'Choose a parish from the list.' using errcode = '22023';
  end if;
  if exists (select 1 from group_parish_request where group_id = g.id and status = 'pending') then
    raise exception 'There''s already a request waiting for this group.' using errcode = '22023';
  end if;
  if (select count(*) from group_parish_request where group_id = g.id and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Too many requests today. Please try again tomorrow.' using errcode = '54000';
  end if;
  insert into group_parish_request (group_id, parish_id, account_id, message)
  values (g.id, p_parish_id, my_account_id(), clean_text(p_message, 1000))
  returning id into v_id;
  return v_id;
end $$;

-- The organizer changes their mind.
create function public.withdraw_group_connection(p_request_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update group_parish_request set status = 'withdrawn', decided_at = now()
   where id = p_request_id and status = 'pending'
     and (is_admin() or is_organizer_of(group_id));
  if not found then
    raise exception 'This request isn''t waiting any more.' using errcode = '22023';
  end if;
end $$;

-- The parish (its managers, or an admin) accepts or declines.
create function public.decide_group_connection(p_request_id uuid, p_accept boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r group_parish_request;
begin
  select * into r from group_parish_request where id = p_request_id for update;
  if not found or not can_edit_parish(r.parish_id) then
    raise exception 'Only the parish can answer this request.' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'This request has already been answered.' using errcode = '22023';
  end if;
  update group_parish_request
     set status = case when p_accept then 'accepted' else 'declined' end,
         decision_note = clean_text(p_note, 1000), decided_by = my_account_id(), decided_at = now()
   where id = r.id;
  if p_accept then
    perform set_config('anthony.connecting', 'on', true);
    update parish_group set parish_id = r.parish_id where id = r.group_id and parish_id is null;
    perform set_config('anthony.connecting', '', true);
  end if;
end $$;

-- Either side can end a connection: the group's organizers, or the parish it's connected to.
create function public.disconnect_group(p_group_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  g parish_group;
begin
  select * into g from parish_group where id = p_group_id;
  if not found or g.run_by <> 'organizer' or g.parish_id is null then
    raise exception 'This group isn''t connected to a parish.' using errcode = '22023';
  end if;
  if not (is_admin() or is_organizer_of(g.id) or can_edit_parish(g.parish_id)) then
    raise exception 'Only the group''s organizers or the parish can disconnect it.' using errcode = '42501';
  end if;
  perform set_config('anthony.connecting', 'on', true);
  update parish_group set parish_id = null where id = g.id;
  perform set_config('anthony.connecting', '', true);
end $$;

grant execute on function public.request_group_connection(uuid, uuid, text), public.withdraw_group_connection(uuid),
  public.decide_group_connection(uuid, boolean, text), public.disconnect_group(uuid) to authenticated;
revoke execute on function public.request_group_connection(uuid, uuid, text), public.withdraw_group_connection(uuid),
  public.decide_group_connection(uuid, boolean, text), public.disconnect_group(uuid) from anon;

-- Becoming an organizer: sign-up, review, and what the dashboard shows ------------------------------
alter table public.access_request drop constraint access_request_kind_check;
alter table public.access_request add constraint access_request_kind_check
  check (kind in ('signup', 'more_parishes', 'organizer'));
-- The group an organizer wants to list: {name, city, website}. They add the details once approved.
alter table public.access_request add column new_group jsonb;

create function public.clean_new_group(p jsonb) returns jsonb
language sql immutable as $$
  select case when p is null or jsonb_typeof(p) <> 'object' or clean_text(p ->> 'name', 120) is null then null
    else jsonb_strip_nulls(jsonb_build_object(
      'name', clean_text(p ->> 'name', 120), 'city', clean_text(p ->> 'city', 100),
      'website', clean_text(p ->> 'website', 300)))
  end;
$$;

-- Sign-up: a form with kind 'organizer' makes an organizer account and its request.
create or replace function public.handle_signup() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  f        jsonb := new.raw_user_meta_data -> 'anthony_signup';
  v_ids    uuid[];
  v_new    jsonb;
  v_group  jsonb;
  v_acct   uuid;
  v_ok     boolean := new.email_confirmed_at is not null;
  v_org    boolean;
begin
  if f is null or jsonb_typeof(f) <> 'object' then
    return new;  -- an ordinary sign-up (e.g. from an invite link)
  end if;
  -- One account per email. Existing, invited and rejected people are never duplicated here.
  if exists (select 1 from account where lower(email) = lower(new.email)) then
    return new;
  end if;
  v_org := f ->> 'kind' = 'organizer';
  if v_org then
    v_group := clean_new_group(f -> 'new_group');
    if v_group is null then
      return new;  -- the form requires the group's name
    end if;
    v_ids := '{}';
  else
    v_ids := valid_parish_ids(array(select jsonb_array_elements_text(coalesce(f -> 'parish_ids', '[]'))::uuid));
    v_new := clean_new_parish(f -> 'new_parish');
    if cardinality(v_ids) = 0 and v_new is null then
      return new;  -- nothing asked for; the form doesn't allow this
    end if;
  end if;

  perform set_config('anthony.source', 'system', true);  -- audit: written by the sign-up itself
  insert into account (user_id, email, full_name, phone, parish_role, role, status)
  values (new.id, lower(new.email), clean_text(f ->> 'full_name', 200), clean_text(f ->> 'phone', 50),
          case when not v_org and f ->> 'parish_role' in ('pastor', 'parish_secretary', 'office_staff', 'volunteer', 'other') then f ->> 'parish_role' end,
          (case when v_org then 'organizer' else 'parish_manager' end)::public.account_role,
          (case when v_ok then 'pending_review' else 'pending_email_verification' end)::public.account_status)
  returning id into v_acct;
  insert into access_request (account_id, kind, parish_ids, new_parish, new_group, message, status)
  values (v_acct, case when v_org then 'organizer' else 'signup' end, v_ids, v_new, v_group, clean_text(f ->> 'message'),
          case when v_ok then 'pending' else 'pending_email_verification' end);
  perform set_config('anthony.source', '', true);
  return new;
end $$;

-- Admin decisions: approving an organizer needs no parishes.
create or replace function public.admin_decide_request(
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
    if r.kind = 'organizer' then
      v_ids := '{}';
    else
      select coalesce(array_agg(id), '{}') into v_ids from parish where id = any (coalesce(p_parish_ids, '{}'));
      if cardinality(v_ids) = 0 then
        raise exception 'Choose at least one parish to approve.' using errcode = '22023';
      end if;
      insert into parish_manager (account_id, parish_id, assigned_by)
      select a.id, x, my_account_id() from unnest(v_ids) x on conflict do nothing;
    end if;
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

-- What the signed-in person may do: organizers also get their groups.
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object(
      'account_id', a.id,
      'role', a.role,
      'status', a.status,
      'status_reason', a.status_reason,
      'full_name', a.full_name,
      'mfa', case
        when session_aal() = 'aal2' then 'ok'
        when exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified') then 'needs_code'
        when a.role = 'admin' then 'needs_setup'
        else 'ok' end,
      'has_mfa', exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'),
      'parishes', coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'city', p.city) order by p.name)
        from parish_manager pm join parish p on p.id = pm.parish_id where pm.account_id = a.id), '[]'::jsonb),
      'groups', coalesce((
        select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'city', g.city) order by g.name)
        from group_organizer o join parish_group g on g.id = o.group_id where o.account_id = a.id), '[]'::jsonb))
    from account a where a.user_id = auth.uid()),
    jsonb_build_object('role', null, 'status', 'none'));
$$;

-- Audit: organizers and connection requests are logged like everything else.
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
         when tg_table_name in ('parish_manager', 'access_request', 'parish_change_request', 'group_organizer', 'group_parish_request')
           then (v_row ->> 'account_id')::uuid end,
    v_before, v_after, v_changed);
  return null;
end $$;

create trigger audit after insert or update or delete on public.group_organizer      for each row execute function public.audit_row();
create trigger audit after insert or update or delete on public.group_parish_request for each row execute function public.audit_row();

-- Finding them near someone: an organizer's group or event uses its own map pin ------------------
drop function public.nearby_groups(double precision, double precision, double precision, public.activity_kind[], integer);
drop function public.nearby_events(double precision, double precision, double precision, public.activity_kind[], date, date, integer, timestamptz);

create function public.nearby_groups(
  p_lat       double precision,
  p_lng       double precision,
  p_radius_km double precision        default 25,
  p_kinds     public.activity_kind[]  default null,
  p_limit     integer                 default 60
)
returns table (
  id               uuid,
  name             text,
  kind             public.activity_kind,
  run_by           text,
  description      text,
  rrule            text,
  start_local      time,
  duration_min     integer,
  schedule_note    text,
  language         text,
  location_name    text,
  address          text,
  city             text,
  contact_name     text,
  contact_email    text,
  contact_phone    text,
  website          text,
  last_verified_at timestamptz,
  parish_id        uuid,
  parish_slug      text,
  parish_name      text,
  parish_address   text,
  parish_city      text,
  lat              double precision,
  lng              double precision,
  distance_m       double precision
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g)
  select g.id, g.name, g.kind, g.run_by, g.description, g.rrule, g.start_local, g.duration_min, g.schedule_note, g.language,
         g.location_name, g.address, g.city, g.contact_name, g.contact_email, g.contact_phone, g.website, g.last_verified_at,
         p.id, p.slug, p.name, p.address_line, p.city,
         coalesce(g.lat, p.lat), coalesce(g.lng, p.lng), st_distance(coalesce(g.location, p.location), o.g)
  from parish_group g
  left join parish p on p.id = g.parish_id
  cross join origin o
  where coalesce(g.location, p.location) is not null
    and st_dwithin(coalesce(g.location, p.location), o.g, p_radius_km * 1000)
    and (p_kinds is null or g.kind = any (p_kinds))
  order by st_distance(coalesce(g.location, p.location), o.g), g.name
  limit least(greatest(p_limit, 1), 200);
$$;

-- An organizer's event is at its own place, or else its group's.
create function public.nearby_events(
  p_lat       double precision,
  p_lng       double precision,
  p_radius_km double precision        default 25,
  p_kinds     public.activity_kind[]  default null,
  p_from      date                    default null,
  p_to        date                    default null,
  p_limit     integer                 default 60,
  p_now       timestamptz             default now()
)
returns table (
  id             uuid,
  title          text,
  kind           public.activity_kind,
  description    text,
  starts_on      date,
  start_local    time,
  ends_on        date,
  end_local      time,
  language       text,
  location_name  text,
  address        text,
  city           text,
  contact_name   text,
  contact_email  text,
  contact_phone  text,
  website        text,
  group_id       uuid,
  group_name     text,
  parish_id      uuid,
  parish_slug    text,
  parish_name    text,
  parish_address text,
  parish_city    text,
  lat            double precision,
  lng            double precision,
  distance_m     double precision
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g),
  placed as (
    select e.*, grp.name as grp_name, p.slug as p_slug, p.name as p_name, p.address_line as p_address, p.city as p_city,
           -- Where it is: its own pin, else the parish's, else its group's (and that group's parish).
           coalesce(e.location, p.location, grp.location, gp.location) as where_at,
           coalesce(e.address, case when p.id is null then grp.address end) as shown_address,
           coalesce(e.city, case when p.id is null then grp.city end) as shown_city,
           coalesce(p.timezone, grp.timezone) as tz
    from parish_event e
    left join parish p on p.id = e.parish_id
    left join parish_group grp on grp.id = e.group_id
    left join parish gp on gp.id = grp.parish_id
  )
  select x.id, x.title, x.kind, x.description, x.starts_on, x.start_local, x.ends_on, x.end_local, x.language,
         x.location_name, x.shown_address, x.shown_city, x.contact_name, x.contact_email, x.contact_phone, x.website,
         x.group_id, x.grp_name, x.parish_id, x.p_slug, x.p_name, x.p_address, x.p_city,
         st_y(x.where_at::geometry), st_x(x.where_at::geometry), st_distance(x.where_at, o.g)
  from placed x
  cross join origin o
  cross join lateral (select (p_now at time zone x.tz) as local_now) l
  where x.where_at is not null
    and st_dwithin(x.where_at, o.g, p_radius_km * 1000)
    and (p_kinds is null or x.kind = any (p_kinds))
    and coalesce(x.ends_on, x.starts_on) >= l.local_now::date
    and not (coalesce(x.ends_on, x.starts_on) = l.local_now::date and x.end_local is not null and x.end_local <= l.local_now::time)
    and (p_from is null or coalesce(x.ends_on, x.starts_on) >= p_from)
    and (p_to is null or x.starts_on <= p_to)
  order by x.starts_on, x.start_local nulls first, st_distance(x.where_at, o.g)
  limit least(greatest(p_limit, 1), 200);
$$;

grant execute on function public.nearby_groups, public.nearby_events to anon, authenticated;

-- Calendar files: an organizer's group or event has no parish address or time zone of its own.
create or replace function public.event_ics(p_event_id uuid, apikey text default null) returns "*/*"
language plpgsql stable security invoker
set search_path = public
as $$
declare
  body text;
begin
  select concat_ws(E'\r\n',
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Anthony//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:event-' || e.id || '@anthony',
    'DTSTAMP:' || to_char(now() at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
    case
      when e.start_local is null then 'DTSTART;VALUE=DATE:' || to_char(e.starts_on, 'YYYYMMDD')
      else 'DTSTART:' || to_char((e.starts_on + e.start_local) at time zone x.tz at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"')
    end,
    case
      when e.start_local is null then 'DTEND;VALUE=DATE:' || to_char(coalesce(e.ends_on, e.starts_on) + 1, 'YYYYMMDD')
      when e.end_local is not null then
        'DTEND:' || to_char((coalesce(e.ends_on, e.starts_on) + e.end_local) at time zone x.tz at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"')
      when e.ends_on is not null and e.ends_on <> e.starts_on then 'DTEND;VALUE=DATE:' || to_char(e.ends_on + 1, 'YYYYMMDD')
      else 'DTEND:' || to_char((e.starts_on + e.start_local + interval '1 hour') at time zone x.tz at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"')
    end,
    ics_fold('SUMMARY:' || ics_escape(e.title || coalesce(' · ' || p.name, ''))),
    ics_fold('LOCATION:' || ics_escape(concat_ws(', ', e.location_name, x.place))),
    ics_fold('DESCRIPTION:' || ics_escape(concat_ws(E'\n', e.description, 'From Anthony'))),
    case when e.website is not null then ics_fold('URL:' || e.website) end,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  )
  into body
  from parish_event e
  left join parish p on p.id = e.parish_id
  left join parish_group grp on grp.id = e.group_id
  cross join lateral (select
    coalesce(p.timezone, grp.timezone, 'America/Toronto') as tz,
    coalesce(concat_ws(', ', e.address, e.city), case when p.id is not null then p.name || ', ' || p.address_line || ', ' || p.city end,
             concat_ws(', ', grp.address, grp.city)) as place) x
  where e.id = p_event_id;

  if body is null then
    raise sqlstate 'PGRST' using
      message = json_build_object('code', '404', 'message', 'This event is no longer listed.')::text,
      detail = json_build_object('status', 404, 'headers', json_build_object('Content-Type', 'application/json'))::text;
  end if;

  perform set_config('response.headers', json_build_array(
    json_build_object('Content-Type', 'text/calendar; charset=utf-8'),
    json_build_object('Content-Disposition', 'inline; filename="anthony-event.ics"'),
    json_build_object('Cache-Control', 'no-store')
  )::text, true);
  return convert_to(body, 'UTF8')::"*/*";
end $$;

create or replace function public.group_ics(p_group_id uuid, p_first date, apikey text default null) returns "*/*"
language plpgsql stable security invoker
set search_path = public
as $$
declare
  body text;
begin
  select concat_ws(E'\r\n',
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Anthony//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:group-' || g.id || '@anthony',
    'DTSTAMP:' || to_char(now() at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
    'DTSTART;TZID=' || x.tz || ':' || to_char(p_first + g.start_local, 'YYYYMMDD"T"HH24MISS'),
    'DTEND;TZID=' || x.tz || ':' || to_char(p_first + g.start_local + make_interval(mins => g.duration_min), 'YYYYMMDD"T"HH24MISS'),
    'RRULE:' || g.rrule,
    ics_fold('SUMMARY:' || ics_escape(g.name)),
    ics_fold('LOCATION:' || ics_escape(concat_ws(', ', g.location_name, x.place))),
    ics_fold('DESCRIPTION:' || ics_escape(concat_ws(E'\n', g.description,
      'Meetings can change. Please check with the group' || case when p.id is not null then ' or the parish' else '' end || '.', 'From Anthony'))),
    case when g.website is not null then ics_fold('URL:' || g.website) end,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  )
  into body
  from parish_group g
  left join parish p on p.id = g.parish_id
  cross join lateral (select
    case when g.run_by = 'parish' then p.timezone else g.timezone end as tz,
    case when g.address is not null then concat_ws(', ', g.address, g.city)
         else p.name || ', ' || p.address_line || ', ' || p.city end as place) x
  where g.id = p_group_id and g.rrule is not null and g.start_local is not null and p_first is not null;

  if body is null then
    raise sqlstate 'PGRST' using
      message = json_build_object('code', '404', 'message', 'This group has no regular meeting time to add.')::text,
      detail = json_build_object('status', 404, 'headers', json_build_object('Content-Type', 'application/json'))::text;
  end if;

  perform set_config('response.headers', json_build_array(
    json_build_object('Content-Type', 'text/calendar; charset=utf-8'),
    json_build_object('Content-Disposition', 'inline; filename="anthony-group.ics"'),
    json_build_object('Cache-Control', 'no-store')
  )::text, true);
  return convert_to(body, 'UTF8')::"*/*";
end $$;
