-- pgTAP: parish manager accounts. Who can change what, enforced by the database itself.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(40);

-- People -----------------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000aa01', 'admin@test.org',      'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000aa02', 'pastor@stanne.org',   'authenticated', 'authenticated'),  -- manages St Anne + St Joseph
  ('00000000-0000-0000-0000-00000000aa03', 'office@stanne.org',   'authenticated', 'authenticated'),  -- second manager of St Anne
  ('00000000-0000-0000-0000-00000000aa04', 'cathedral@dio.org',   'authenticated', 'authenticated'),  -- the diocese, cathedral only
  ('00000000-0000-0000-0000-00000000aa05', 'pending@example.org', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000aa06', 'rejected@example.org','authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000aa07', 'gone@example.org',    'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000aa08', 'invited@example.org', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000aa09', 'mfa@stanne.org',      'authenticated', 'authenticated');

insert into account (id, user_id, email, role, status) values
  ('00000000-0000-0000-0000-0000000ac001', '00000000-0000-0000-0000-00000000aa01', 'admin@test.org',       'admin',          'active'),
  ('00000000-0000-0000-0000-0000000ac002', '00000000-0000-0000-0000-00000000aa02', 'pastor@stanne.org',    'parish_manager', 'active'),
  ('00000000-0000-0000-0000-0000000ac003', '00000000-0000-0000-0000-00000000aa03', 'office@stanne.org',    'parish_manager', 'active'),
  ('00000000-0000-0000-0000-0000000ac004', '00000000-0000-0000-0000-00000000aa04', 'cathedral@dio.org',    'parish_manager', 'active'),
  ('00000000-0000-0000-0000-0000000ac005', '00000000-0000-0000-0000-00000000aa05', 'pending@example.org',  'parish_manager', 'pending_review'),
  ('00000000-0000-0000-0000-0000000ac006', '00000000-0000-0000-0000-00000000aa06', 'rejected@example.org', 'parish_manager', 'rejected'),
  ('00000000-0000-0000-0000-0000000ac007', '00000000-0000-0000-0000-00000000aa07', 'gone@example.org',     'parish_manager', 'deactivated'),
  ('00000000-0000-0000-0000-0000000ac008', '00000000-0000-0000-0000-00000000aa08', 'invited@example.org',  'parish_manager', 'invited'),
  ('00000000-0000-0000-0000-0000000ac009', '00000000-0000-0000-0000-00000000aa09', 'mfa@stanne.org',       'parish_manager', 'active');

-- Places: one diocese with a cathedral and three parishes ----------------------------------------
insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000d0001', 'pm-test', 'PM Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, phone) values
  ('00000000-0000-0000-0000-0000000f0001', '00000000-0000-0000-0000-0000000d0001', 'pm-st-anne',  'St. Anne',  '1 A St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)', '416-555-0101'),
  ('00000000-0000-0000-0000-0000000f0002', '00000000-0000-0000-0000-0000000d0001', 'pm-st-joseph','St. Joseph','2 B St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)', '416-555-0102'),
  ('00000000-0000-0000-0000-0000000f0003', '00000000-0000-0000-0000-0000000d0001', 'pm-other',    'St. Other', '3 C St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)', '416-555-0103'),
  ('00000000-0000-0000-0000-0000000f0004', '00000000-0000-0000-0000-0000000d0001', 'pm-cathedral','Cathedral', '4 D St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)', '416-555-0104');

-- Assignments: everyone non-active is "assigned" to St Anne too, to prove status alone blocks them.
insert into parish_manager (account_id, parish_id) values
  ('00000000-0000-0000-0000-0000000ac002', '00000000-0000-0000-0000-0000000f0001'),
  ('00000000-0000-0000-0000-0000000ac002', '00000000-0000-0000-0000-0000000f0002'),
  ('00000000-0000-0000-0000-0000000ac003', '00000000-0000-0000-0000-0000000f0001'),
  ('00000000-0000-0000-0000-0000000ac004', '00000000-0000-0000-0000-0000000f0004'),
  ('00000000-0000-0000-0000-0000000ac005', '00000000-0000-0000-0000-0000000f0001'),
  ('00000000-0000-0000-0000-0000000ac006', '00000000-0000-0000-0000-0000000f0001'),
  ('00000000-0000-0000-0000-0000000ac007', '00000000-0000-0000-0000-0000000f0001'),
  ('00000000-0000-0000-0000-0000000ac008', '00000000-0000-0000-0000-0000000f0001'),
  ('00000000-0000-0000-0000-0000000ac009', '00000000-0000-0000-0000-0000000f0001');

-- mfa@stanne.org has turned on two-factor (so must use it).
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values ('00000000-0000-0000-0000-00000000ff09', '00000000-0000-0000-0000-00000000aa09', 'phone app', 'totp', 'verified', now(), now());

insert into service (id, parish_id, type, rrule, start_local, duration_min, source_type) values
  ('00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-0000000f0001', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '10:00', 60, 'diocesan_directory'),
  ('00000000-0000-0000-0000-0000000e0003', '00000000-0000-0000-0000-0000000f0003', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '11:00', 60, 'bulletin');

-- A helper: act as someone. ------------------------------------------------------------------
create function pg_temp.as_user(p_user text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;
set local role authenticated;

-- 1. Pending, rejected, deactivated and invited accounts can change nothing ----------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000aa05');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0001'), false, 'pending: cannot edit even an assigned parish');
select throws_ok($$insert into service (parish_id, type, rrule, start_local, duration_min)
  values ('00000000-0000-0000-0000-0000000f0001', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '17:00', 60)$$, '42501', null, 'pending: direct insert rejected');
select is((select count(*)::int from parish_manager), 1, 'pending: sees only its own (requested) assignment');

select pg_temp.as_user('00000000-0000-0000-0000-00000000aa06');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0001'), false, 'rejected: cannot edit');
select results_eq($$with u as (update service set start_local = '09:00' where id = '00000000-0000-0000-0000-0000000e0001' returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'rejected: direct update changes nothing');

select pg_temp.as_user('00000000-0000-0000-0000-00000000aa07');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0001'), false, 'deactivated: cannot edit');
select results_eq($$with d as (delete from service where id = '00000000-0000-0000-0000-0000000e0001' returning 1) select count(*)::int from d$$,
  $$values (0)$$, 'deactivated: direct delete removes nothing');

select pg_temp.as_user('00000000-0000-0000-0000-00000000aa08');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0001'), false, 'invited (not yet accepted): cannot edit');

-- 2. An active manager edits assigned parishes only -----------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000aa02');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0001'), true, 'manager: can edit St Anne');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0002'), true, 'manager with two parishes: can edit St Joseph too');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0003'), false, 'manager: cannot edit an unassigned parish');
select lives_ok($$insert into service (id, parish_id, type, rrule, start_local, duration_min)
  values ('00000000-0000-0000-0000-0000000e0002', '00000000-0000-0000-0000-0000000f0001', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '15:00', 45)$$,
  'manager: adds a time to St Anne');
select results_eq($$select source_type::text, source_date = current_date, last_verified_at is not null from service where id = '00000000-0000-0000-0000-0000000e0002'$$,
  $$values ('parish_dashboard', true, true)$$, 'manager edits are labelled "Updated by the parish" and count as confirmed today');
select throws_ok($$insert into service (parish_id, type, rrule, start_local, duration_min)
  values ('00000000-0000-0000-0000-0000000f0003', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '17:00', 60)$$, '42501', null, 'manager: adding to an unassigned parish is rejected');
select throws_ok($$update service set parish_id = '00000000-0000-0000-0000-0000000f0003' where id = '00000000-0000-0000-0000-0000000e0002'$$,
  '42501', null, 'manager: moving a time to an unassigned parish (changing the ID) is rejected');
select results_eq($$with u as (update service set start_local = '07:00' where id = '00000000-0000-0000-0000-0000000e0003' returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'manager: updating another parish''s time changes nothing');
select is((select count(*)::int from service where parish_id = '00000000-0000-0000-0000-0000000f0003' and status <> 'live'), 0, 'manager: cannot see another parish''s hidden times');
select lives_ok($$update parish set phone = '416-555-0199', website = 'https://stanne.example.org' where id = '00000000-0000-0000-0000-0000000f0001'$$,
  'manager: can update the phone and website');
select throws_ok($$update parish set name = 'St. Anne Renamed' where id = '00000000-0000-0000-0000-0000000f0001'$$,
  '42501', null, 'manager: cannot rename the parish');
select throws_ok($$update parish set address_line = '99 Elsewhere' where id = '00000000-0000-0000-0000-0000000f0001'$$,
  '42501', null, 'manager: cannot change the address');
select results_eq($$with d as (delete from parish where id = '00000000-0000-0000-0000-0000000f0001' returning 1) select count(*)::int from d$$,
  $$values (0)$$, 'manager: cannot delete the parish');
select throws_ok($$insert into diocese (slug, name, timezone) values ('x', 'X', 'America/Toronto')$$, '42501', null, 'manager: cannot add a diocese');
select lives_ok($$insert into parish_source (parish_id, kind, url) values ('00000000-0000-0000-0000-0000000f0001', 'bulletin_listing', 'https://stanne.example.org/bulletins')$$,
  'manager: can add a bulletin link');
select throws_ok($$insert into parish_source (parish_id, kind, url) values ('00000000-0000-0000-0000-0000000f0003', 'website', 'https://evil.example')$$,
  '42501', null, 'manager: cannot add links to another parish');
select lives_ok($$select record_check('00000000-0000-0000-0000-0000000f0001', 'unchanged', 'bulletin')$$, 'manager: "Times are still correct"');
select is((select source_type::text from verification where parish_id = '00000000-0000-0000-0000-0000000f0001' order by id desc limit 1),
  'parish_dashboard', 'manager: a confirmation is always recorded as the parish''s own');
select throws_ok($$select record_check('00000000-0000-0000-0000-0000000f0003', 'unchanged', 'bulletin')$$, '42501', null, 'manager: cannot confirm another parish');
select is((select count(*)::int from account), 1, 'manager: sees only its own account');
select is((select count(*)::int from audit_log), 0, 'manager: cannot read the audit log');

-- 3. A parish with two managers; a diocese's cathedral account ------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000aa03');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0001'), true, 'second manager of the same parish: can edit it');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0002'), false, 'second manager: not the other parish of the first');
select pg_temp.as_user('00000000-0000-0000-0000-00000000aa04');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0004'), true, 'cathedral account: can edit the cathedral');
select is((select count(*)::int from parish p where p.diocese_id = '00000000-0000-0000-0000-0000000d0001' and can_edit_parish(p.id)), 1,
  'cathedral account: no other parish in its diocese');

-- 4. Two-factor -------------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000aa09', 'aal1');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0001'), false, 'manager who turned on two-factor: blocked without it');
select pg_temp.as_user('00000000-0000-0000-0000-00000000aa09', 'aal2');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0001'), true, 'manager who turned on two-factor: allowed with it');
select pg_temp.as_user('00000000-0000-0000-0000-00000000aa01', 'aal1');
select is(admin_access(), 'needs_mfa', 'admin without two-factor: needs to set it up / enter a code');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0003'), false, 'admin without two-factor: cannot edit');
select pg_temp.as_user('00000000-0000-0000-0000-00000000aa01', 'aal2');
select is(can_edit_parish('00000000-0000-0000-0000-0000000f0003'), true, 'admin with two-factor: can edit any parish');

-- 5. Audit log: every change recorded, with who and from where ------------------------------------
select results_eq($$select source, actor_email, action, table_name from audit_log
                    where parish_id = '00000000-0000-0000-0000-0000000f0001' and table_name = 'service' and action = 'insert' order by id$$,
  $$values ('parish_manager', 'pastor@stanne.org', 'insert', 'service')$$, 'audit: the manager''s new time is logged with who did it');
select ok((select changed @> array['phone', 'website'] and before ->> 'phone' = '416-555-0101' and after ->> 'phone' = '416-555-0199'
           from audit_log where table_name = 'parish' and parish_id = '00000000-0000-0000-0000-0000000f0001' and 'phone' = any (changed)),
  'audit: before and after values are kept');

select * from finish();
rollback;
