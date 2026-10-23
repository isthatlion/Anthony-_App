-- pgTAP: admin-created accounts and invite links.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(34);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000bb01', 'admin@test.org',      'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000bb02', 'pastor@stmary.org',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000bb03', 'stranger@example.org','authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000bb04', 'late@stmary.org',     'authenticated', 'authenticated');
insert into account (id, user_id, email, role, status) values
  ('00000000-0000-0000-0000-0000000bc001', '00000000-0000-0000-0000-00000000bb01', 'admin@test.org', 'admin', 'active');

insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000d0002', 'inv-test', 'Invite Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location) values
  ('00000000-0000-0000-0000-0000000f1001', '00000000-0000-0000-0000-0000000d0002', 'inv-st-mary', 'St. Mary', '1 A St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)'),
  ('00000000-0000-0000-0000-0000000f1002', '00000000-0000-0000-0000-0000000d0002', 'inv-st-paul', 'St. Paul', '2 B St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)'),
  ('00000000-0000-0000-0000-0000000f1003', '00000000-0000-0000-0000-0000000d0002', 'inv-other',   'St. Other','3 C St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)');

create function pg_temp.as_user(p_user text, p_email text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'email', p_email, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;
create temp table t (k text primary key, v text);
grant all on t to authenticated, anon;
set local role authenticated;

-- 1. Only admins (with two-factor) create accounts --------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb01', 'admin@test.org', 'aal1');
select throws_ok($$select admin_create_account('x@y.org', 'X', 'pastor', array['00000000-0000-0000-0000-0000000f1001'::uuid])$$,
  '42501', null, 'admin without two-factor cannot create accounts');
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb03', 'stranger@example.org');
select throws_ok($$select admin_create_account('x@y.org', 'X', 'pastor', array['00000000-0000-0000-0000-0000000f1001'::uuid])$$,
  '42501', null, 'a non-admin cannot create accounts');

-- 2. Admin creates a manager for two parishes -------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb01', 'admin@test.org', 'aal2');
insert into t select 'created', admin_create_account(' Pastor@StMary.org ', 'Fr. John', 'pastor',
  array['00000000-0000-0000-0000-0000000f1001', '00000000-0000-0000-0000-0000000f1002']::uuid[])::text;
insert into t select 'acct', (v::jsonb) ->> 'account_id' from t where k = 'created';
insert into t select 'token', (v::jsonb) ->> 'token' from t where k = 'created';

select is((select status::text from account where id = (select v::uuid from t where k = 'acct')), 'invited', 'new account starts as invited');
select is((select email from account where id = (select v::uuid from t where k = 'acct')), 'pastor@stmary.org', 'email is stored trimmed and lower-case');
select is((select count(*)::int from parish_manager where account_id = (select v::uuid from t where k = 'acct')), 2, 'both parishes assigned');
select is(length((select v from t where k = 'token')), 64, 'invite token is long and random');
select is((select count(*)::int from account_invite where token_hash = (select v from t where k = 'token')), 0, 'the token itself is never stored');
select ok((select expires_at between now() + interval '6 days 23 hours' and now() + interval '7 days 1 minute'
           from account_invite where account_id = (select v::uuid from t where k = 'acct')), 'invite lasts 7 days');
select throws_ok($$select admin_create_account('pastor@stmary.org', 'Again', 'pastor', array['00000000-0000-0000-0000-0000000f1001'::uuid])$$,
  '23505', null, 'duplicate email is refused');
select throws_ok($$select admin_create_account('nobody@stmary.org', 'No parishes', 'pastor', '{}')$$,
  '22023', null, 'a manager needs at least one parish');
select is((select status::text from account where id = (select v::uuid from t where k = 'acct')), 'invited',
  'invited manager cannot edit yet (status)');

-- 3. The invite page, before sign-in -------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select invite_info((select v from t where k = 'token')) ->> 'state'), 'ok', 'anon: valid invite reads ok');
select is((select invite_info((select v from t where k = 'token')) ->> 'email'), 'pastor@stmary.org', 'anon: invite shows its email');
select is((select jsonb_array_length(invite_info((select v from t where k = 'token')) -> 'parishes')), 2, 'anon: invite lists the parishes');
select is((select invite_info('not-a-token') ->> 'state'), 'invalid', 'anon: unknown token is invalid');
select throws_ok($$select accept_invite('x')$$, '42501', null, 'anon cannot accept invites');
select throws_ok($$select * from account_invite$$, '42501', null, 'anon cannot read invites');
reset role;
set local role authenticated;

-- 4. Signed in with the wrong email: refused ------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb03', 'stranger@example.org');
select is(accept_invite((select v from t where k = 'token')), 'wrong_email', 'someone else cannot use the link');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f1001'), false, 'stranger still cannot edit');

-- 5. The right person accepts: active at once, no approval needed --------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb02', 'pastor@stmary.org');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f1001'), false, 'before accepting: cannot edit');
select is(accept_invite((select v from t where k = 'token')), 'ok', 'invited person accepts');
select is((my_access() ->> 'status'), 'active', 'account is active after accepting');
select is(jsonb_array_length(my_access() -> 'parishes'), 2, 'my_access lists both parishes');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f1002'), true, 'manager can edit the second parish too');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f1003'), false, 'but not a parish they were not given');
select is(accept_invite((select v from t where k = 'token')), 'used', 'a link works only once');

-- 6. Expired and replaced links ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb01', 'admin@test.org', 'aal2');
insert into t select 'late', admin_create_account('late@stmary.org', 'Late', 'office_staff', array['00000000-0000-0000-0000-0000000f1001'::uuid]) ->> 'token';
insert into t select 'late2', admin_resend_invite((select id from account where email = 'late@stmary.org'));
reset role;
update account_invite set expires_at = now() - interval '1 minute' where token_hash = invite_hash((select v from t where k = 'late2'));
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb04', 'late@stmary.org');
select is(accept_invite((select v from t where k = 'late')), 'revoked', 'resending replaces the older link');
select is(accept_invite((select v from t where k = 'late2')), 'expired', 'an expired link is refused');
select is((my_access() ->> 'status'), 'none', 'expired invite leaves no access');

-- 7. Deactivating stops everything; reactivating restores -------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb01', 'admin@test.org', 'aal2');
select is(admin_set_account_status((select v::uuid from t where k = 'acct'), false, 'Left the parish')::text, 'deactivated', 'admin deactivates');
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb02', 'pastor@stmary.org');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f1001'), false, 'deactivated manager cannot edit');
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb01', 'admin@test.org', 'aal2');
select is(admin_set_account_status((select v::uuid from t where k = 'acct'), true)::text, 'active', 'admin reactivates');
select lives_ok($$select admin_set_parishes((select v::uuid from t where k = 'acct'), array['00000000-0000-0000-0000-0000000f1002'::uuid])$$,
  'admin changes assignments');
select pg_temp.as_user('00000000-0000-0000-0000-00000000bb02', 'pastor@stmary.org');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f1001'), false, 'removed parish: no longer editable');

select * from finish();
rollback;
