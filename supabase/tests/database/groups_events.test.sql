-- pgTAP: parish groups and events. Who sees them and who can change them.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(24);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000ba01', 'admin@ge.test',  'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000ba02', 'office@ge.test', 'authenticated', 'authenticated');
insert into account (id, user_id, email, role, status) values
  ('00000000-0000-0000-0000-0000000bc001', '00000000-0000-0000-0000-00000000ba01', 'admin@ge.test',  'admin',          'active'),
  ('00000000-0000-0000-0000-0000000bc002', '00000000-0000-0000-0000-00000000ba02', 'office@ge.test', 'parish_manager', 'active');

insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000bd001', 'ge-test', 'GE Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, is_active) values
  ('00000000-0000-0000-0000-0000000bf001', '00000000-0000-0000-0000-0000000bd001', 'ge-mine',   'St. Mine',   '1 A St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)', true),
  ('00000000-0000-0000-0000-0000000bf002', '00000000-0000-0000-0000-0000000bd001', 'ge-other',  'St. Other',  '2 B St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)', true),
  ('00000000-0000-0000-0000-0000000bf003', '00000000-0000-0000-0000-0000000bd001', 'ge-closed', 'St. Closed', '3 C St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)', false);
insert into parish_manager (account_id, parish_id) values
  ('00000000-0000-0000-0000-0000000bc002', '00000000-0000-0000-0000-0000000bf001');

-- Seed data, written as the database owner (no audit, no stamp).
insert into parish_group (id, parish_id, name, kind, rrule, start_local, schedule_note, status) values
  ('00000000-0000-0000-0000-0000000b6001', '00000000-0000-0000-0000-0000000bf001', 'Knights of Columbus', 'mens', 'FREQ=MONTHLY;BYDAY=2TU', '19:30', null, 'live'),
  ('00000000-0000-0000-0000-0000000b6002', '00000000-0000-0000-0000-0000000bf001', 'Old choir', 'music', null, null, 'Disbanded', 'retired'),
  ('00000000-0000-0000-0000-0000000b6003', '00000000-0000-0000-0000-0000000bf003', 'Closed parish group', 'prayer', null, null, 'Fridays', 'live'),
  ('00000000-0000-0000-0000-0000000b6004', '00000000-0000-0000-0000-0000000bf002', 'Young adults', 'young_adults', 'FREQ=WEEKLY;BYDAY=TH', '19:00', null, 'live');
insert into parish_event (id, parish_id, title, kind, starts_on, start_local, ends_on, status) values
  ('00000000-0000-0000-0000-0000000be001', '00000000-0000-0000-0000-0000000bf001', 'Fish fry',      'social',  current_date + 10, '17:00', null, 'live'),
  ('00000000-0000-0000-0000-0000000be002', '00000000-0000-0000-0000-0000000bf001', 'Past retreat',  'prayer',  current_date - 9, null, current_date - 7, 'live'),
  ('00000000-0000-0000-0000-0000000be003', '00000000-0000-0000-0000-0000000bf001', 'Draft picnic',  'social',  current_date + 20, null, null, 'pending'),
  ('00000000-0000-0000-0000-0000000be004', '00000000-0000-0000-0000-0000000bf001', 'Ongoing mission','prayer', current_date - 2, null, current_date + 2, 'live');

create function pg_temp.as_user(p_user text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;

-- 1. The public ------------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
select results_eq($$select name from parish_group where parish_id in ('00000000-0000-0000-0000-0000000bf001', '00000000-0000-0000-0000-0000000bf003') order by name$$,
  $$values ('Knights of Columbus')$$, 'public sees live groups of active parishes only');
select results_eq($$select title from parish_event where parish_id = '00000000-0000-0000-0000-0000000bf001' order by title$$,
  $$values ('Fish fry'), ('Ongoing mission')$$, 'public sees upcoming and ongoing live events, not past or unpublished');
select throws_ok($$insert into parish_group (parish_id, name, kind, schedule_note)
  values ('00000000-0000-0000-0000-0000000bf001', 'Spam', 'other', 'x')$$, '42501', null, 'public cannot add a group');
select results_eq($$with u as (update parish_event set title = 'Hacked' returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'public cannot change events');

-- 2. A parish manager ------------------------------------------------------------------------
reset role;
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000ba02');
select lives_ok($$insert into parish_group (id, parish_id, name, kind, description, rrule, start_local, duration_min, location_name, contact_email, website)
  values ('00000000-0000-0000-0000-0000000b6010', '00000000-0000-0000-0000-0000000bf001', 'Tuesday Bible study', 'bible_study',
          'We read next Sunday''s Gospel.', 'FREQ=WEEKLY;BYDAY=TU', '19:00', 90, 'Parish hall', 'bible@ge.test', 'https://ge.test/bible')$$,
  'manager adds a group to their parish');
select isnt((select last_verified_at from parish_group where id = '00000000-0000-0000-0000-0000000b6010'), null,
  'a manager''s save counts as confirming the group');
select lives_ok($$insert into parish_event (id, parish_id, group_id, title, kind, starts_on, start_local, end_local)
  values ('00000000-0000-0000-0000-0000000be010', '00000000-0000-0000-0000-0000000bf001', '00000000-0000-0000-0000-0000000b6010',
          'Advent evening', 'bible_study', current_date + 5, '19:00', '21:00')$$,
  'manager adds an event hosted by their group');
select results_eq($$select count(*)::int from parish_event where parish_id = '00000000-0000-0000-0000-0000000bf001'$$,
  $$values (5)$$, 'manager sees all their parish''s events, including past and unpublished');
select results_eq($$with u as (update parish_group set name = 'Knights of Columbus Council 1234' where id = '00000000-0000-0000-0000-0000000b6001' returning 1) select count(*)::int from u$$,
  $$values (1)$$, 'manager edits their parish''s group');
select results_eq($$with d as (delete from parish_event where id = '00000000-0000-0000-0000-0000000be003' returning 1) select count(*)::int from d$$,
  $$values (1)$$, 'manager deletes their parish''s event');
select throws_ok($$insert into parish_group (parish_id, name, kind, schedule_note)
  values ('00000000-0000-0000-0000-0000000bf002', 'Not mine', 'other', 'x')$$, '42501', null, 'manager cannot add to another parish');
select results_eq($$with u as (update parish_group set name = 'Taken over' where id = '00000000-0000-0000-0000-0000000b6004' returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'manager cannot change another parish''s group');
select throws_ok($$insert into parish_event (parish_id, group_id, title, kind, starts_on)
  values ('00000000-0000-0000-0000-0000000bf001', '00000000-0000-0000-0000-0000000b6004', 'Borrowed group', 'social', current_date + 3)$$,
  '23514', null, 'an event can''t be hosted by another parish''s group');

-- 3. Checks on what's entered ----------------------------------------------------------------
select throws_ok($$insert into parish_group (parish_id, name, kind) values ('00000000-0000-0000-0000-0000000bf001', 'No schedule', 'other')$$,
  '23514', null, 'a group needs meeting times or a note');
select throws_ok($$insert into parish_group (parish_id, name, kind, rrule) values ('00000000-0000-0000-0000-0000000bf001', 'No time', 'other', 'FREQ=WEEKLY;BYDAY=MO')$$,
  '23514', null, 'a group with meeting days needs a time');
select throws_ok($$insert into parish_event (parish_id, title, kind, starts_on, ends_on) values ('00000000-0000-0000-0000-0000000bf001', 'Backwards', 'other', current_date + 5, current_date + 4)$$,
  '23514', null, 'an event can''t end before it starts');
select throws_ok($$insert into parish_event (parish_id, title, kind, starts_on, start_local, end_local) values ('00000000-0000-0000-0000-0000000bf001', 'Backwards time', 'other', current_date + 5, '20:00', '19:00')$$,
  '23514', null, 'a one-day event can''t end before it starts');
select throws_ok($$insert into parish_group (parish_id, name, kind, schedule_note, website) values ('00000000-0000-0000-0000-0000000bf001', 'Bad link', 'other', 'x', 'ge.test')$$,
  '23514', null, 'websites must be full addresses');
select throws_ok($$insert into parish_group (parish_id, name, kind, schedule_note, contact_email) values ('00000000-0000-0000-0000-0000000bf001', 'Bad email', 'other', 'x', 'not-an-email')$$,
  '23514', null, 'emails must look like emails');

-- 4. Admins ----------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000ba01', 'aal2');
select lives_ok($$insert into parish_event (parish_id, title, kind, starts_on) values ('00000000-0000-0000-0000-0000000bf002', 'Diocesan youth day', 'youth', current_date + 30)$$,
  'admin adds an event to any parish');
select results_eq($$with u as (update parish_group set status = 'retired' where id = '00000000-0000-0000-0000-0000000b6004' returning 1) select count(*)::int from u$$,
  $$values (1)$$, 'admin hides any parish''s group');

-- 5. The audit log ---------------------------------------------------------------------------
reset role;
select results_eq($$select source, action from audit_log where table_name = 'parish_group' and row_id = '00000000-0000-0000-0000-0000000b6010'$$,
  $$values ('parish_manager'::text, 'insert'::text)$$, 'a manager''s new group is in the audit log');
select results_eq($$select count(*)::int from audit_log where table_name = 'parish_event' and parish_id = '00000000-0000-0000-0000-0000000bf001' and source = 'parish_manager'$$,
  $$values (2)$$, 'a manager''s event add and delete are in the audit log');
select results_eq($$select source from audit_log where table_name = 'parish_group' and row_id = '00000000-0000-0000-0000-0000000b6004'$$,
  $$values ('admin'::text)$$, 'an admin''s change is in the audit log');

select * from finish();
rollback;
