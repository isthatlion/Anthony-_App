-- pgTAP: day_schedule for holy days — specials, cancellations, seasons, and planned times
-- beyond the occurrence window.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(8);

delete from parish;

insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000000f1', 'hd', 'HD', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location) values
  ('00000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-0000000000f1', 'a', 'A', '1', 'T', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.38 43.65)'),
  ('00000000-0000-0000-0000-000000000f02', '00000000-0000-0000-0000-0000000000f1', 'b', 'B', '2', 'T', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.38 43.66)');
insert into schedule_season (id, parish_id, name, occasion, start_date, end_date)
values ('00000000-0000-0000-0000-0000000005e1', '00000000-0000-0000-0000-000000000f02', 'Christmas schedule', 'CHRISTMAS', '2026-12-24', '2026-12-25');
insert into service (id, parish_id, type, rrule, start_local, season_id) values
  ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-000000000f01', 'MASS', 'FREQ=WEEKLY;BYDAY=TH', '09:00', null),
  ('00000000-0000-0000-0000-000000000e02', '00000000-0000-0000-0000-000000000f01', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '15:00', null),
  ('00000000-0000-0000-0000-000000000e03', '00000000-0000-0000-0000-000000000f02', 'MASS', 'FREQ=DAILY', '22:00', '00000000-0000-0000-0000-0000000005e1');
insert into schedule_exception (id, parish_id, service_id, kind, start_date, end_date, start_local, duration_min, service_type, reason, occasion) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000f01', null, 'ADDED', '2026-12-24', '2026-12-24', '16:00', 60, 'MASS', 'Christmas Eve family Mass', 'CHRISTMAS'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-000000000e02', 'CANCELLED', '2026-12-26', '2026-12-26', null, null, null, 'No confessions on Boxing Day', 'CHRISTMAS'),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-000000000f01', null, 'ADDED', '2027-03-26', '2027-03-26', '10:00', 120, 'CONFESSION', 'Good Friday confessions', 'TRIDUUM');
-- Occurrences as the worker would generate them for Dec 24 (the regular Thursday Mass, the
-- one-off, and the Christmas-season Mass at B).
insert into service_occurrence (parish_id, service_id, exception_id, type, starts_at, ends_at, local_date, local_start, local_end, note) values
  ('00000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-000000000e01', null, 'MASS', '2026-12-24T14:00Z', '2026-12-24T15:00Z', '2026-12-24', '09:00', '10:00', null),
  ('00000000-0000-0000-0000-000000000f01', null, '00000000-0000-0000-0000-0000000000d1', 'MASS', '2026-12-24T21:00Z', '2026-12-24T22:00Z', '2026-12-24', '16:00', '17:00', 'Christmas Eve family Mass'),
  ('00000000-0000-0000-0000-000000000f02', '00000000-0000-0000-0000-000000000e03', null, 'MASS', '2026-12-25T03:00Z', '2026-12-25T04:00Z', '2026-12-24', '22:00', '23:00', null),
  ('00000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-000000000e01', null, 'MASS', '2027-01-01T14:00Z', '2027-01-01T15:00Z', '2027-01-01', '09:00', '10:00', null);

set local role anon;

select is(
  array(select parish_slug || ' ' || local_start::text || ' ' || is_special::text
        from day_schedule(43.65, -79.38, '2026-12-24', '2026-12-24')),
  array['a 09:00:00 false', 'a 16:00:00 true', 'b 22:00:00 true'],
  'Christmas Eve: regular and special times, in time order');
select is(
  (select reason from day_schedule(43.65, -79.38, '2026-12-24', '2026-12-24') where local_start = '22:00'),
  'Christmas schedule', 'seasonal services carry the season''s name');
select is(
  (select occasion::text from day_schedule(43.65, -79.38, '2026-12-24', '2026-12-24') where local_start = '16:00'),
  'CHRISTMAS', 'one-off services carry their occasion');
select is(
  array(select row_kind || ':' || reason from day_schedule(43.65, -79.38, '2026-12-26', '2026-12-26')),
  array['cancelled:No confessions on Boxing Day'], 'cancellations are listed for the day');
select is(
  (select type::text from day_schedule(43.65, -79.38, '2026-12-26', '2026-12-26')),
  'CONFESSION', 'a cancellation names what is cancelled');
select is(
  array(select row_kind || ' ' || local_start::text || '-' || local_end::text || ' ' || reason
        from day_schedule(43.65, -79.38, '2027-03-21', '2027-03-27', 25, array['CONFESSION']::service_type[])),
  array['planned 10:00:00-12:00:00 Good Friday confessions'],
  'Holy Week beyond the occurrence window: planned special times are shown');
select is(
  (select count(*)::int from day_schedule(43.65, -79.38, '2026-12-24', '2026-12-24', 25, array['CONFESSION']::service_type[])),
  0, 'type filter applies');
select is(
  (select count(*)::int from day_schedule(10, 10, '2026-12-24', '2026-12-24')), 0, 'nothing far away');

select * from finish();
rollback;
