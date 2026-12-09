-- pgTAP: groups' Join link, and events and groups as calendar (.ics) files.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(8);

insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000dd001', 'cc-test', 'CC Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, is_active) values
  ('00000000-0000-0000-0000-0000000df001', '00000000-0000-0000-0000-0000000dd001', 'cc-st', 'St. Cal', '1 A St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-61 51)', true);
insert into parish_group (id, parish_id, name, kind, rrule, start_local, duration_min, schedule_note, join_url, status) values
  ('00000000-0000-0000-0000-0000000d6001', '00000000-0000-0000-0000-0000000df001', 'Knights', 'mens', 'FREQ=MONTHLY;BYDAY=2TU', '19:30', 90, null, 'https://example.org/join', 'live'),
  ('00000000-0000-0000-0000-0000000d6002', '00000000-0000-0000-0000-0000000df001', 'Hidden', 'mens', 'FREQ=WEEKLY;BYDAY=MO', '19:30', 60, null, null, 'retired'),
  ('00000000-0000-0000-0000-0000000d6003', '00000000-0000-0000-0000-0000000df001', 'As announced', 'prayer', null, null, 90, 'See bulletin', null, 'live');
insert into parish_event (id, parish_id, title, kind, starts_on, start_local, ends_on, end_local, status) values
  ('00000000-0000-0000-0000-0000000de001', '00000000-0000-0000-0000-0000000df001', 'Breakfast', 'social', '2030-01-15', '09:00', null, '12:00', 'live'),
  ('00000000-0000-0000-0000-0000000de002', '00000000-0000-0000-0000-0000000df001', 'Retreat', 'prayer', '2030-01-17', null, '2030-01-19', null, 'live');

select throws_ok($$update parish_group set join_url = 'example.org/join' where id = '00000000-0000-0000-0000-0000000d6001'$$,
  '23514', null, 'a Join link must be a full web address');

set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

select matches(convert_from(event_ics('00000000-0000-0000-0000-0000000de001')::bytea, 'UTF8'),
  'DTSTART:20300115T140000Z\r\nDTEND:20300115T170000Z', 'a timed event, converted from Toronto time');
select matches(convert_from(event_ics('00000000-0000-0000-0000-0000000de002')::bytea, 'UTF8'),
  'DTSTART;VALUE=DATE:20300117\r\nDTEND;VALUE=DATE:20300120', 'an all-day retreat ends the day after its last day');
select matches(convert_from(group_ics('00000000-0000-0000-0000-0000000d6001', '2030-01-08')::bytea, 'UTF8'),
  'DTSTART;TZID=America/Toronto:20300108T193000\r\nDTEND;TZID=America/Toronto:20300108T210000\r\nRRULE:FREQ=MONTHLY;BYDAY=2TU',
  'a group repeats from its first meeting, in the parish''s time zone');
select throws_ok($$select group_ics('00000000-0000-0000-0000-0000000d6002', '2030-01-07')$$,
  'PGRST', null, 'a hidden group can''t be added');
select throws_ok($$select group_ics('00000000-0000-0000-0000-0000000d6003', '2030-01-07')$$,
  'PGRST', null, 'a group with no regular days can''t be added');
select throws_ok($$select event_ics('00000000-0000-0000-0000-0000000de999')$$,
  'PGRST', null, 'an unknown event is "no longer listed"');
select is((select join_url from parish_group where id = '00000000-0000-0000-0000-0000000d6001'),
  'https://example.org/join', 'the public can read the Join link');

select * from finish();
rollback;
