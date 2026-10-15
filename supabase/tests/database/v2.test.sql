-- pgTAP: v2 model — verification state, verification log, rites/forms, "not entered" status,
-- provenance fields, and access rules for the new tables.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(20);

delete from parish;  -- isolate from seed data; rolled back at the end

-- verification_state thresholds (fresh ≤ 14 days, ok ≤ 28, then stale) ---------------
select is(verification_state(null), 'never', 'state: never verified');
select is(verification_state('2026-10-10', '2026-10-17'), 'fresh', 'state: 7 days is fresh');
select is(verification_state('2026-09-26', '2026-10-17'), 'ok', 'state: 21 days is ok');
select is(verification_state('2026-09-01', '2026-10-17'), 'stale', 'state: 46 days is stale');
update app_setting set value = '60' where key = 'stale_after_days';
select is(verification_state('2026-09-01', '2026-10-17'), 'ok', 'state: threshold comes from app_setting');
update app_setting set value = '28' where key = 'stale_after_days';

-- Fixtures -------------------------------------------------------------------------
insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000000e1', 'v2-test', 'V2 Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, rite, last_verified_at) values
  ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-0000000000e1', 'roman', 'Roman', '1 A St', 'Toronto', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.3741 43.6534)', 'ROMAN', '2026-10-11'),
  ('00000000-0000-0000-0000-000000000e02', '00000000-0000-0000-0000-0000000000e1', 'byz', 'Byzantine', '2 B St', 'Toronto', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.3841 43.6634)', 'BYZANTINE', null),
  ('00000000-0000-0000-0000-000000000e03', '00000000-0000-0000-0000-0000000000e1', 'empty', 'No times yet', '3 C St', 'Toronto', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.3641 43.6534)', 'ROMAN', null);

insert into service (id, parish_id, type, rrule, start_local, duration_min, language, form, source_type, source_date, source_url, last_verified_at) values
  ('00000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-000000000e01', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '09:00', 60, 'en', 'ORDINARY', 'bulletin', '2026-10-11', 'https://x.test/b.pdf', '2026-10-11'),
  ('00000000-0000-0000-0000-000000000f02', '00000000-0000-0000-0000-000000000e01', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '12:30', 60, 'la', 'EXTRAORDINARY', 'website', null, 'https://x.test/', '2026-08-01'),
  ('00000000-0000-0000-0000-000000000f03', '00000000-0000-0000-0000-000000000e02', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '10:00', 90, 'uk', null, 'bulletin', '2026-10-11', null, '2026-10-11');

insert into schedule_exception (id, parish_id, kind, start_date, end_date, start_local, duration_min, service_type, reason, source_type, source_date, source_url, last_verified_at, occasion)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000e01', 'ADDED', '2026-11-02', '2026-11-02', '19:00', 60, 'MASS', 'All Souls', 'bulletin', '2026-10-25', 'https://x.test/c.pdf', '2026-10-25', 'HOLY_DAY');

insert into service_occurrence (parish_id, service_id, exception_id, type, language, starts_at, ends_at, local_date, local_start, local_end) values
  ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-000000000f01', null, 'MASS', 'en', '2026-10-18T13:00Z', '2026-10-18T14:00Z', '2026-10-18', '09:00', '10:00'),
  ('00000000-0000-0000-0000-000000000e01', '00000000-0000-0000-0000-000000000f02', null, 'MASS', 'la', '2026-10-18T16:30Z', '2026-10-18T17:30Z', '2026-10-18', '12:30', '13:30'),
  ('00000000-0000-0000-0000-000000000e02', '00000000-0000-0000-0000-000000000f03', null, 'MASS', 'uk', '2026-10-18T14:00Z', '2026-10-18T15:30Z', '2026-10-18', '10:00', '11:30'),
  ('00000000-0000-0000-0000-000000000e01', null, '00000000-0000-0000-0000-0000000000a1', 'MASS', 'en', '2026-11-03T00:00Z', '2026-11-03T01:00Z', '2026-11-02', '19:00', '20:00');

-- The verification log moves last_verified_at forward (but not for unreachable sources) --
insert into verification (parish_id, verified_at, source_type, outcome) values ('00000000-0000-0000-0000-000000000e02', '2026-10-16', 'bulletin', 'unreachable');
select is((select last_verified_at from parish where slug = 'byz'), null, 'verification: unreachable source does not count as verified');
insert into verification (parish_id, verified_at, source_type, source_date, outcome) values ('00000000-0000-0000-0000-000000000e02', '2026-10-16', 'bulletin', '2026-10-11', 'unchanged');
select is((select last_verified_at from parish where slug = 'byz'), '2026-10-16'::timestamptz, 'verification: an unchanged check updates last_verified_at');
insert into verification (parish_id, verified_at, source_type, outcome) values ('00000000-0000-0000-0000-000000000e02', '2026-09-01', 'manual', 'unchanged');
select is((select last_verified_at from parish where slug = 'byz'), '2026-10-16'::timestamptz, 'verification: an older check never moves it backwards');

set local role anon;

-- nearby_parishes --------------------------------------------------------------------
select is(
  array(select slug || ':' || match_status from nearby_parishes(43.6534, -79.3841, 25, array['MASS']::service_type[], null, 50, '2026-10-17', true)),
  array['roman:scheduled', 'byz:scheduled', 'empty:not_entered'],
  'nearby: a parish with no times entered is "not_entered", not "unlisted"');
select is(
  array(select slug from nearby_parishes(43.6534, -79.3841, 25, null, null, 50, '2026-10-17', false, array['BYZANTINE']::rite[])),
  array['byz'], 'nearby: rite filter uses the parish rite when the service has none');
select is(
  (select next_local_start from nearby_parishes(43.6534, -79.3841, 25, null, null, 50, '2026-10-17', false, null, array['EXTRAORDINARY']::liturgical_form[])),
  '12:30'::time, 'nearby: form filter finds the Traditional Latin Mass');
select is(
  (select verification_state from nearby_parishes(43.6534, -79.3841, 25, null, null, 50, '2026-10-17') where slug = 'roman'),
  'fresh', 'nearby: verification state for the parish');

-- upcoming_services ------------------------------------------------------------------
select is(
  (select source_type::text || ' ' || source_date::text || ' ' || verification_state
   from upcoming_services(43.6534, -79.3841, 25, null, null, 30, '2026-10-17') where local_start = '09:00'),
  'bulletin 2026-10-11 fresh', 'upcoming: provenance of a bulletin-verified Mass');
select is(
  (select verification_state from upcoming_services(43.6534, -79.3841, 25, null, null, 30, '2026-10-17') where local_start = '12:30'),
  'stale', 'upcoming: a service checked long ago is stale even if its parish is fresh');
select is(
  (select source_type::text || ' ' || source_date::text from upcoming_services(43.6534, -79.3841, 25, null, null, 30, '2026-10-17', '30 days') where note is null and local_date = '2026-11-02'),
  'bulletin 2026-10-25', 'upcoming: one-off occurrences carry their exception''s provenance');
select is(
  (select rite::text from upcoming_services(43.6534, -79.3841, 25, null, null, 30, '2026-10-17') where local_start = '10:00'),
  'BYZANTINE', 'upcoming: rite falls back to the parish rite');
select is(
  (select count(*)::int from upcoming_services(43.6534, -79.3841, 25, null, array['la'], 30, '2026-10-17', '14 days', null, array['EXTRAORDINARY']::liturgical_form[])),
  1, 'upcoming: language + form filters combine');

-- Access rules for the new tables ------------------------------------------------------
select is((select count(*)::int from verification), 0, 'rls: the public cannot read the verification log');
select lives_ok($$select * from parish_source$$, 'rls: the public can read parish sources');
select throws_ok($$insert into parish_source (parish_id, kind, url) values ('00000000-0000-0000-0000-000000000e01', 'website', 'https://x.test')$$,
  '42501', null, 'rls: the public cannot add sources');

select * from finish();
rollback;
