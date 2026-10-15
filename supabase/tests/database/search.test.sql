-- pgTAP tests for the geospatial search RPCs and row-level security.
-- Run with: npm run db:test
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(25);

-- Fixtures --------------------------------------------------------------------
-- Start from an empty catalogue (seed data included); everything rolls back at the end.
delete from parish;
-- Origin: Toronto City Hall (43.6534, -79.3841).
-- At this latitude 0.01° of longitude ≈ 805 m, 0.01° of latitude ≈ 1112 m.
insert into diocese (id, slug, name, timezone)
values ('00000000-0000-0000-0000-0000000000d1', 'test-diocese', 'Test Diocese', 'America/Toronto');

insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, languages, is_active) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000d1', 'near',     'Near (0.8 km E)',  '1 A St', 'Toronto', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.3741 43.6534)', '{en}',    true),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000d1', 'mid',      'Mid (2.2 km N)',   '2 B St', 'Toronto', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.3841 43.6734)', '{en,pl}', true),
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000d1', 'far',      'Far (~40 km)',     '3 C St', 'Oshawa',  'ON', 'America/Toronto', 'SRID=4326;POINT(-78.8650 43.8971)', '{en}',    true),
  ('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-0000000000d1', 'closed',   'Closed (0.1 km)',  '4 D St', 'Toronto', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.3829 43.6534)', '{en}',    false),
  ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-0000000000d1', 'quiet',    'Quiet (1.1 km N)', '5 E St', 'Toronto', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.3841 43.6634)', '{en}',    true),
  ('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-0000000000d1', 'appt',     'Appt (1.6 km E)',  '6 F St', 'Toronto', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.3641 43.6534)', '{en}',    true);

insert into service (id, parish_id, type, rrule, start_local, duration_min, language, status) values
  ('00000000-0000-0000-0000-0000000005a1', '00000000-0000-0000-0000-00000000000a', 'MASS',       'FREQ=WEEKLY;BYDAY=SU', '09:00', 60, 'en', 'live'),
  ('00000000-0000-0000-0000-0000000005b1', '00000000-0000-0000-0000-00000000000b', 'MASS',       'FREQ=WEEKLY;BYDAY=SU', '11:00', 60, 'pl', 'live'),
  ('00000000-0000-0000-0000-0000000005b2', '00000000-0000-0000-0000-00000000000b', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '15:30', 60, 'en', 'live'),
  ('00000000-0000-0000-0000-0000000005b3', '00000000-0000-0000-0000-00000000000b', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=FR', '19:00', 60, 'en', 'retired'),
  ('00000000-0000-0000-0000-0000000005c1', '00000000-0000-0000-0000-00000000000c', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '10:00', 60, 'en', 'live'),
  ('00000000-0000-0000-0000-0000000005d1', '00000000-0000-0000-0000-00000000000d', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '10:00', 60, 'en', 'live'),
  ('00000000-0000-0000-0000-0000000005e1', '00000000-0000-0000-0000-00000000000e', 'MASS',       'FREQ=WEEKLY;BYDAY=SU', '10:00', 60, 'en', 'live');
-- A confession with no fixed time.
insert into service (parish_id, type, rrule, start_local, by_appointment, notes, language)
values ('00000000-0000-0000-0000-00000000000f', 'CONFESSION', null, null, true, 'By appointment', 'en');

-- "Now" for the tests: Sat 2026-10-31 15:45 EDT (19:45Z).
-- Occurrences as the worker would generate them.
insert into service_occurrence (parish_id, service_id, type, language, starts_at, ends_at, local_date) values
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000005b2', 'CONFESSION', 'en', '2026-10-31T19:30Z', '2026-10-31T20:30Z', '2026-10-31'), -- in progress
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000005b2', 'CONFESSION', 'en', '2026-10-24T19:30Z', '2026-10-24T20:30Z', '2026-10-24'), -- past
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000005b2', 'CONFESSION', 'en', '2026-11-07T20:30Z', '2026-11-07T21:30Z', '2026-11-07'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000005b3', 'CONFESSION', 'en', '2026-10-31T23:00Z', '2026-11-01T00:00Z', '2026-10-31'), -- retired service
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000005b1', 'MASS',       'pl', '2026-11-01T16:00Z', '2026-11-01T17:00Z', '2026-11-01'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000005a1', 'MASS',       'en', '2026-11-01T14:00Z', '2026-11-01T15:00Z', '2026-11-01'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000005a1', 'MASS',       'en', '2026-12-27T14:00Z', '2026-12-27T15:00Z', '2026-12-27'), -- beyond 14 days
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000005c1', 'CONFESSION', 'en', '2026-11-07T15:00Z', '2026-11-07T16:00Z', '2026-11-07'),
  ('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-0000000005d1', 'CONFESSION', 'en', '2026-10-31T21:00Z', '2026-10-31T22:00Z', '2026-10-31');
-- One-off confession from an ADDED exception (no service_id).
insert into schedule_exception (id, parish_id, kind, start_date, end_date, start_local, duration_min, service_type, reason)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', 'ADDED', '2026-11-02', '2026-11-02', '19:00', 60, 'CONFESSION', 'All Souls');
insert into service_occurrence (parish_id, exception_id, type, language, starts_at, ends_at, local_date, note)
values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000e1', 'CONFESSION', 'en', '2026-11-03T00:00Z', '2026-11-03T01:00Z', '2026-11-02', 'All Souls');

-- Run everything below as the public app would.
set local role anon;

-- nearby_parishes ---------------------------------------------------------------
select is(
  array(select slug from nearby_parishes(43.6534, -79.3841, 25)),
  array['near', 'quiet', 'appt', 'mid'],
  'nearby: sorted by distance, far parish outside radius, inactive parish hidden');

select is(
  array(select slug from nearby_parishes(43.6534, -79.3841, 100)),
  array['near', 'quiet', 'appt', 'mid', 'far'],
  'nearby: larger radius includes the far parish');

select ok(
  (select distance_m between 790 and 820 from nearby_parishes(43.6534, -79.3841) where slug = 'near'),
  'nearby: distance is geodesic metres (~805 m for 0.01° lon here)');

select ok(
  (select distance_m between 2200 and 2250 from nearby_parishes(43.6534, -79.3841) where slug = 'mid'),
  'nearby: north-south distance (~2224 m for 0.02° lat)');

select is(
  array(select slug from nearby_parishes(43.6534, -79.3841, 25, array['CONFESSION']::service_type[], null, 50, '2026-10-31T19:45Z')),
  array['near', 'appt', 'mid'],
  'nearby: type filter keeps parishes offering that service (incl. untimed and one-off only)');

select is(
  array(select slug || ':' || match_status
        from nearby_parishes(43.6534, -79.3841, 25, array['CONFESSION']::service_type[], null, 50, '2026-10-31T19:45Z', true)),
  array['near:scheduled', 'quiet:unlisted', 'appt:unscheduled', 'mid:scheduled'],
  'nearby: include_unlisted keeps every parish, labelled by match status');

select is(
  (select match_notes from nearby_parishes(43.6534, -79.3841, 25, array['CONFESSION']::service_type[], null, 50, '2026-10-31T19:45Z', true) where slug = 'appt'),
  'By appointment',
  'nearby: untimed service notes are returned');

select is(
  (select match_status from nearby_parishes(43.6534, -79.3841, 25, null, null, 50, '2026-10-31T19:45Z') where slug = 'quiet'),
  'unscheduled',
  'nearby: without filters, a parish with services but no upcoming occurrences is unscheduled');

select is(
  (select next_starts_at from nearby_parishes(43.6534, -79.3841, 25, array['CONFESSION']::service_type[], null, 50, '2026-10-31T19:45Z') where slug = 'mid'),
  '2026-10-31T19:30Z'::timestamptz,
  'nearby: next occurrence includes the one in progress');

select is(
  (select next_starts_at from nearby_parishes(43.6534, -79.3841, 25, array['CONFESSION']::service_type[], null, 50, '2026-10-31T20:31Z') where slug = 'mid'),
  '2026-11-07T20:30Z'::timestamptz,
  'nearby: after it ends, next is the following week (retired Friday service skipped)');

select is(
  array(select slug from nearby_parishes(43.6534, -79.3841, 25, null, array['pl'])),
  array['mid'],
  'nearby: language filter');

select is(
  (select count(*)::int from nearby_parishes(43.6534, -79.3841, 25, null, null, 1)),
  1,
  'nearby: limit respected');

select is(
  (select count(*)::int from nearby_parishes(10, 10, 25)),
  0,
  'nearby: nothing near an empty location');

-- upcoming_services -------------------------------------------------------------
select is(
  array(select to_char(starts_at at time zone 'UTC', 'MM-DD HH24:MI') || ' ' || parish_slug
        from upcoming_services(43.6534, -79.3841, 25, array['CONFESSION']::service_type[], null, 30, '2026-10-31T19:45Z')),
  array['10-31 19:30 mid', '11-03 00:00 near', '11-07 20:30 mid'],
  'upcoming: soonest first; past, retired, inactive-parish and out-of-radius excluded; exception one-offs included');

select is(
  (select in_progress from upcoming_services(43.6534, -79.3841, 25, array['CONFESSION']::service_type[], null, 30, '2026-10-31T19:45Z') limit 1),
  true,
  'upcoming: in-progress flag set');

select is(
  (select note from upcoming_services(43.6534, -79.3841, 25, array['CONFESSION']::service_type[], null, 30, '2026-10-31T19:45Z') where parish_slug = 'near'),
  'All Souls',
  'upcoming: exception note carried through');

select is(
  array(select parish_slug from upcoming_services(43.6534, -79.3841, 100, array['CONFESSION']::service_type[], null, 30, '2026-10-31T19:45Z')),
  array['mid', 'near', 'far', 'mid'],
  'upcoming: wider radius interleaves parishes by start time');

select is(
  (select count(*)::int from upcoming_services(43.6534, -79.3841, 25, array['MASS']::service_type[], null, 30, '2026-10-31T19:45Z')),
  2,
  'upcoming: 14-day horizon excludes the late-December Mass');

select is(
  (select count(*)::int from upcoming_services(43.6534, -79.3841, 25, array['MASS']::service_type[], null, 30, '2026-10-31T19:45Z', '60 days')),
  3,
  'upcoming: horizon is configurable');

select is(
  array(select parish_slug from upcoming_services(43.6534, -79.3841, 25, array['MASS']::service_type[], null, 30, '2026-11-01T13:00Z')),
  array['near', 'mid'],
  'upcoming: ties and order by start time across parishes');

select is(
  (select language from upcoming_services(43.6534, -79.3841, 25, null, array['pl'], 30, '2026-10-31T19:45Z') limit 1),
  'pl',
  'upcoming: language filter');

-- Row-level security ------------------------------------------------------------
select is((select count(*)::int from parish), 5, 'rls: anon sees only active parishes');
select is((select count(*)::int from service where status <> 'live'), 0, 'rls: anon cannot see non-live services');
select is((select count(*)::int from correction_report), 0, 'rls: anon cannot read correction reports');
select throws_ok(
  $$insert into parish (diocese_id, slug, name, address_line, city, province, timezone, location)
    values ('00000000-0000-0000-0000-0000000000d1', 'x', 'x', 'x', 'x', 'ON', 'America/Toronto', 'SRID=4326;POINT(0 0)')$$,
  '42501', null,
  'rls: anon cannot insert parishes');

select * from finish();
rollback;
