-- Parish manager accounts, phase 2: admins create manager accounts and send a 7-day invite link.
-- The person opens the link, signs up or signs in with the invited email, and the account
-- becomes active with its parishes already assigned (no approval queue: an admin created it).
--
-- Invite links carry a random token; only its SHA-256 hash is stored, so a copy of the database
-- can't be used to accept invites. No passwords are ever created or shown: people choose their own.

create table public.account_invite (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.account (id) on delete cascade,
  token_hash  text not null unique,
  created_by  uuid references public.account (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  used_at     timestamptz,
  revoked_at  timestamptz            -- replaced by a newer link, or the account was deactivated
);
create index account_invite_account_idx on public.account_invite (account_id, created_at desc);
alter table public.account_invite enable row level security;
revoke all on public.account_invite from anon;
create policy invite_admin_read on public.account_invite for select to authenticated using (is_admin());

create function public.invite_hash(p_token text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- The caller's own account row (null when they have none).
create function public.my_account_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from account where user_id = auth.uid();
$$;

-- A new link for an invited account; older unused links stop working. Returns the token, which
-- is shown (or emailed) once and never stored.
create function public.issue_invite(p_account_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  -- gen_random_uuid() is cryptographically random: two give 244 random bits.
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update account_invite set revoked_at = now()
   where account_id = p_account_id and used_at is null and revoked_at is null;
  insert into account_invite (account_id, token_hash, created_by)
  values (p_account_id, invite_hash(v_token), my_account_id());
  return v_token;
end $$;
revoke execute on function public.issue_invite(uuid) from public, anon, authenticated;

-- Admin: create a parish manager (or another admin) and their first invite link.
create function public.admin_create_account(
  p_email       text,
  p_full_name   text,
  p_parish_role text,
  p_parish_ids  uuid[],
  p_role        public.account_role default 'parish_manager',
  p_phone       text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(p_email));
  v_id    uuid;
begin
  if not is_admin() then
    raise exception 'Only admins can create accounts.' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if exists (select 1 from account where lower(email) = v_email) then
    raise exception 'There is already an account for %. Find it in the list instead.', v_email using errcode = '23505';
  end if;
  if p_role = 'parish_manager' and coalesce(cardinality(p_parish_ids), 0) = 0 then
    raise exception 'Choose at least one parish.' using errcode = '22023';
  end if;

  insert into account (email, full_name, phone, parish_role, role, status, created_by)
  values (v_email, nullif(btrim(p_full_name), ''), nullif(btrim(p_phone), ''), p_parish_role, p_role, 'invited', my_account_id())
  returning id into v_id;

  if p_role = 'parish_manager' then
    insert into parish_manager (account_id, parish_id, assigned_by)
    select v_id, pid, my_account_id() from unnest(p_parish_ids) pid
    on conflict do nothing;
  end if;

  return jsonb_build_object('account_id', v_id, 'token', issue_invite(v_id));
end $$;

-- Admin: a fresh 7-day link for someone who hasn't accepted yet.
create function public.admin_resend_invite(p_account_id uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'Only admins can send invites.' using errcode = '42501';
  end if;
  if not exists (select 1 from account where id = p_account_id and status = 'invited') then
    raise exception 'This account has already accepted its invite, or isn''t an invited account.' using errcode = '22023';
  end if;
  return issue_invite(p_account_id);
end $$;

-- Admin: deactivate (keeps the record and history; signs nothing in) or reactivate an account.
create function public.admin_set_account_status(p_account_id uuid, p_active boolean, p_reason text default null)
returns public.account_status
language plpgsql security definer set search_path = public as $$
declare
  v account;
  v_status public.account_status;
begin
  if not is_admin() then
    raise exception 'Only admins can change accounts.' using errcode = '42501';
  end if;
  select * into v from account where id = p_account_id;
  if not found then
    raise exception 'No such account.' using errcode = '22023';
  end if;
  if v.id = my_account_id() then
    raise exception 'You can''t deactivate your own account.' using errcode = '22023';
  end if;
  -- Reactivating someone who never accepted their invite puts them back to "invited".
  v_status := case when not p_active then 'deactivated'
                   when v.user_id is null then 'invited'
                   else 'active' end;
  update account set status = v_status, status_reason = nullif(btrim(p_reason), ''), status_changed_at = now()
   where id = p_account_id;
  if not p_active then
    update account_invite set revoked_at = now() where account_id = p_account_id and used_at is null and revoked_at is null;
  end if;
  return v_status;
end $$;

-- Admin: set exactly which parishes a manager looks after.
create function public.admin_set_parishes(p_account_id uuid, p_parish_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'Only admins can change assignments.' using errcode = '42501';
  end if;
  if not exists (select 1 from account where id = p_account_id and role = 'parish_manager') then
    raise exception 'Parishes are assigned to parish manager accounts only.' using errcode = '22023';
  end if;
  delete from parish_manager where account_id = p_account_id and parish_id <> all (coalesce(p_parish_ids, '{}'));
  insert into parish_manager (account_id, parish_id, assigned_by)
  select p_account_id, pid, my_account_id() from unnest(coalesce(p_parish_ids, '{}')) pid
  on conflict do nothing;
end $$;

-- Invite page, before signing in: who the link is for and whether it still works.
-- Knowing the token is what makes this safe to answer.
create function public.invite_info(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object(
      'state', case
        when i.used_at is not null or a.status = 'active' then 'used'
        when i.revoked_at is not null or a.status <> 'invited' then 'revoked'
        when i.expires_at < now() then 'expired'
        else 'ok' end,
      'email', a.email,
      'full_name', a.full_name,
      'role', a.role,
      'expires_at', i.expires_at,
      'parishes', coalesce((
        select jsonb_agg(p.name || ', ' || p.city order by p.name)
        from parish_manager pm join parish p on p.id = pm.parish_id where pm.account_id = a.id), '[]'::jsonb))
    from account_invite i join account a on a.id = i.account_id
    where i.token_hash = invite_hash(p_token)),
    jsonb_build_object('state', 'invalid'));
$$;

-- Invite page, once signed in with the invited email: links this sign-in to the account and
-- makes it active. Returns 'ok', or a reason: invalid, expired, used, revoked, wrong_email,
-- has_account.
create function public.accept_invite(p_token text) returns text
language plpgsql security definer set search_path = public as $$
declare
  i account_invite;
  a account;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select * into i from account_invite where token_hash = invite_hash(p_token) for update;
  if not found then return 'invalid'; end if;
  select * into a from account where id = i.account_id for update;
  if i.used_at is not null or a.status = 'active' then return 'used'; end if;
  if i.revoked_at is not null or a.status <> 'invited' then return 'revoked'; end if;
  if i.expires_at < now() then return 'expired'; end if;
  if lower(coalesce(auth.email(), '')) <> lower(a.email) then return 'wrong_email'; end if;
  if exists (select 1 from account where user_id = auth.uid() and id <> a.id) then return 'has_account'; end if;

  update account set user_id = auth.uid(), status = 'active', status_changed_at = now(), last_login_at = now()
   where id = a.id;
  update account_invite set used_at = now() where id = i.id;
  update account_invite set revoked_at = now() where account_id = a.id and id <> i.id and used_at is null and revoked_at is null;
  return 'ok';
end $$;

-- What the signed-in person may do, for routing the admin site:
--   { role, status, status_reason, mfa: 'ok' | 'needs_code' | 'needs_setup', parishes: [...] }
-- mfa 'needs_setup' is for admins only (required); managers may turn it on but don't have to.
create function public.my_access() returns jsonb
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
        from parish_manager pm join parish p on p.id = pm.parish_id where pm.account_id = a.id), '[]'::jsonb))
    from account a where a.user_id = auth.uid()),
    jsonb_build_object('role', null, 'status', 'none'));
$$;

-- Records each sign-in on the account (shown on the Accounts page).
create function public.touch_login() returns void
language sql security definer set search_path = public as $$
  update account set last_login_at = now() where user_id = auth.uid();
$$;

grant execute on function public.invite_info(text) to anon, authenticated;
grant execute on function public.accept_invite(text), public.my_access(), public.touch_login(),
  public.my_account_id(), public.admin_create_account(text, text, text, uuid[], public.account_role, text),
  public.admin_resend_invite(uuid), public.admin_set_account_status(uuid, boolean, text),
  public.admin_set_parishes(uuid, uuid[]) to authenticated;
revoke execute on function public.accept_invite(text), public.my_access(), public.touch_login(),
  public.admin_create_account(text, text, text, uuid[], public.account_role, text),
  public.admin_resend_invite(uuid), public.admin_set_account_status(uuid, boolean, text),
  public.admin_set_parishes(uuid, uuid[]) from anon;

-- Sign-ins aren't changes worth an audit entry: skip updates that only move last_login_at.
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
         when tg_table_name = 'parish_manager' then (v_row ->> 'account_id')::uuid end,
    v_before, v_after, v_changed);
  return null;
end $$;
