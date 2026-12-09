-- pgTAP: groups and events run by organizers rather than a parish, and connecting them to a parish.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(30);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000ca01', 'org@ig.test',    'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000ca02', 'other@ig.test',  'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000ca03', 'office@ig.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000ca04', 'wait@ig.test',   'authenticated', 'authenticated');
insert into account (id, user_id, email, role, status) values
  ('00000000-0000-0000-0000-0000000cc001', '00000000-0000-0000-0000-00000000ca01', 'org@ig.test',    'organizer',      'active'),
  ('00000000-0000-0000-0000-0000000cc002', '00000000-0000-0000-0000-00000000ca02', 'other@ig.test',  'organizer',      'active'),
  ('00000000-0000-0000-0000-0000000cc003', '00000000-0000-0000-0000-00000000ca03', 'office@ig.test', 'parish_manager', 'active'),
  ('00000000-0000-0000-0000-0000000cc004', '00000000-0000-0000-0000-00000000ca04', 'wait@ig.test',   'organizer',      'pending_review');
insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000cd001', 'ig-test', 'IG Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, is_active) values
  ('00000000-0000-0000-0000-0000000cf001', '00000000-0000-0000-0000-0000000cd001', 'ig-st', 'St. Near', '1 A St', 'Faraway', 'ON', 'America/Toronto', 'SRID=4326;POINT(-61 51)', true);
insert into parish_manager (account_id, parish_id) values ('00000000-0000-0000-0000-0000000cc003', '00000000-0000-0000-0000-0000000cf001');

create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

-- 1. An organizer adds their group ------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000ca01');
select lives_ok($$insert into parish_group (id, run_by, name, kind, description, address, city, location, schedule_note, status)
  values ('00000000-0000-0000-0000-0000000c6001', 'organizer', 'Café theology', 'young_adults', 'Faith and coffee.',
          '10 Main St', 'Faraway', 'SRID=4326;POINT(-61.01 51)', 'Every other Thursday', 'live')$$, 'an organizer adds a group of their own');
select results_eq($$select count(*)::int from group_organizer where group_id = '00000000-0000-0000-0000-0000000c6001'$$,
  $$values (1)$$, 'and it is theirs');
select lives_ok($$insert into parish_group (id, run_by, name, kind, address, city, location, schedule_note, status)
  values ('00000000-0000-0000-0000-0000000c6002', 'organizer', 'Draft group', 'other', '1 B St', 'Faraway', 'SRID=4326;POINT(-61 51)', 'Monthly', 'retired')$$,
  'a hidden group can be saved too');
select throws_ok($$insert into parish_group (run_by, name, kind, schedule_note, status) values ('organizer', 'Nowhere', 'other', 'x', 'live')$$,
  '23514', null, 'an independent group needs an address and map pin');
select throws_ok($$insert into parish_group (run_by, parish_id, name, kind, schedule_note, address, city, location)
  values ('organizer', '00000000-0000-0000-0000-0000000cf001', 'Sneaky', 'other', 'x', '1 B St', 'Faraway', 'SRID=4326;POINT(-61 51)')$$,
  '42501', null, 'an organizer cannot attach a group to a parish directly');
select throws_ok($$insert into parish_group (parish_id, name, kind, schedule_note)
  values ('00000000-0000-0000-0000-0000000cf001', 'Parish group', 'other', 'x')$$, '42501', null, 'an organizer cannot add a parish''s group');
select lives_ok($$insert into parish_event (id, group_id, title, kind, starts_on, status)
  values ('00000000-0000-0000-0000-0000000ce001', '00000000-0000-0000-0000-0000000c6001', 'Pub night', 'social', current_date + 5, 'live')$$,
  'an organizer adds an event for their group');
select lives_ok($$insert into parish_event (id, group_id, title, kind, starts_on, address, city, location, status)
  values ('00000000-0000-0000-0000-0000000ce002', '00000000-0000-0000-0000-0000000c6001', 'Hike', 'social', current_date + 9,
          'Trailhead Rd', 'Faraway', 'SRID=4326;POINT(-61.2 51.1)', 'live')$$, 'an event can be somewhere else');
select throws_ok($$insert into parish_event (group_id, title, kind, starts_on, address) values
  ('00000000-0000-0000-0000-0000000c6001', 'Pinless', 'social', current_date + 9, 'Somewhere')$$,
  '23514', null, 'an event somewhere else needs a map pin');
select throws_ok($$update parish_group set run_by = 'parish' where id = '00000000-0000-0000-0000-0000000c6001'$$,
  '42501', null, 'an organizer cannot turn their group into a parish group');

-- 2. Others -------------------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-00000000ca02');
select results_eq($$with u as (update parish_group set name = 'Hijacked' where id = '00000000-0000-0000-0000-0000000c6001' returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'another organizer cannot change it');
select results_eq($$with u as (update parish_event set title = 'Hijacked' returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'or its events');
select throws_ok($$insert into parish_event (group_id, title, kind, starts_on) values
  ('00000000-0000-0000-0000-0000000c6001', 'Spam', 'social', current_date + 3)$$, '42501', null, 'or add events to it');

select pg_temp.as_user('00000000-0000-0000-0000-00000000ca04');
select throws_ok($$insert into parish_group (run_by, name, kind, schedule_note, address, city, location)
  values ('organizer', 'Too early', 'other', 'x', '1 B St', 'Faraway', 'SRID=4326;POINT(-61 51)')$$,
  '42501', null, 'an organizer waiting for approval cannot add groups');

select pg_temp.as_user('00000000-0000-0000-0000-00000000ca03');
select results_eq($$with u as (update parish_group set name = 'Ours now' where id = '00000000-0000-0000-0000-0000000c6001' returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'a parish manager cannot change an independent group');

-- 3. The public -------------------------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
select results_eq($$select name from parish_group where id in ('00000000-0000-0000-0000-0000000c6001', '00000000-0000-0000-0000-0000000c6002')$$,
  $$values ('Café theology')$$, 'the public sees live independent groups, not hidden ones');
select results_eq($$select title from nearby_events(51, -61, 50) where group_id = '00000000-0000-0000-0000-0000000c6001' order by starts_on$$,
  $$values ('Pub night'), ('Hike')$$, 'their events are found nearby');
select results_eq($$select round(lat::numeric, 1), round(lng::numeric, 1) from nearby_events(51, -61, 50) where title = 'Hike'$$,
  $$values (51.1, -61.2)$$, 'at their own place when they have one');
select results_eq($$select name, parish_name from nearby_groups(51, -61, 50) where name = 'Café theology'$$,
  $$values ('Café theology'::text, null::text)$$, 'the group is found nearby, with no parish');

-- 3b. Off the Groups tab, and a group chat ----------------------------------------------------
reset role;
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000ca01');
select lives_ok($$update parish_group set in_feed = false, chat_url = 'https://chat.whatsapp.com/AbC123'
  where id = '00000000-0000-0000-0000-0000000c6001'$$, 'the organizer takes the group off the Groups tab and adds its chat');
select throws_ok($$update parish_group set chat_url = 'whatsapp group' where id = '00000000-0000-0000-0000-0000000c6001'$$,
  '23514', null, 'a group chat must be a link');
reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
select is((select count(*)::int from nearby_groups(51, -61, 50) where name = 'Café theology'), 0, 'off the Groups tab, it isn''t found nearby');
select results_eq($$select chat_url from parish_group where id = '00000000-0000-0000-0000-0000000c6001'$$,
  $$values ('https://chat.whatsapp.com/AbC123'::text)$$, 'but its page (and chat link) still opens');
reset role;
update parish_group set in_feed = true where id = '00000000-0000-0000-0000-0000000c6001';

-- 4. Connecting to a parish -------------------------------------------------------------------
reset role;
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000ca01');
select lives_ok($$select request_group_connection('00000000-0000-0000-0000-0000000c6001', '00000000-0000-0000-0000-0000000cf001', 'We meet near you.')$$,
  'the organizer asks the parish to connect');
select throws_ok($$select decide_group_connection((select id from group_parish_request where status = 'pending'), true)$$,
  '42501', null, 'the organizer cannot accept their own request');

select pg_temp.as_user('00000000-0000-0000-0000-00000000ca03');
select lives_ok($$select decide_group_connection((select id from group_parish_request where status = 'pending'), true, 'Welcome!')$$,
  'the parish accepts');
select results_eq($$select parish_id from parish_group where id = '00000000-0000-0000-0000-0000000c6001'$$,
  $$values ('00000000-0000-0000-0000-0000000cf001'::uuid)$$, 'the group now shows on the parish''s page');
select results_eq($$with u as (update parish_group set name = 'Ours now' where id = '00000000-0000-0000-0000-0000000c6001' returning 1) select count(*)::int from u$$,
  $$values (0)$$, 'connected, the parish still cannot edit it');

select pg_temp.as_user('00000000-0000-0000-0000-00000000ca01');
select lives_ok($$update parish_group set description = 'Faith, coffee and friends.' where id = '00000000-0000-0000-0000-0000000c6001'$$,
  'the organizer still can');
select lives_ok($$select disconnect_group('00000000-0000-0000-0000-0000000c6001')$$, 'and can disconnect it');

select * from finish();
rollback;
