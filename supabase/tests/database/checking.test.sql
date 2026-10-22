-- pgTAP: user corrections, recording checks, and the check queue.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(19);

delete from parish;

insert into auth.users (id, email, aud, role)
values ('00000000-0000-0000-0000-0000000000a7', 'checker@example.test', 'authenticated', 'authenticated');
insert into account (user_id, email, role, status) values ('00000000-0000-0000-0000-0000000000a7', 'admin-a7@example.test', 'admin', 'active');

insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000000c1', 'chk', 'Chk', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, last_verified_at) values
  ('00000000-0000-0000-0000-000000000c01', '00000000-0000-0000-0000-0000000000c1', 'checked', 'Checked', '1 A', 'T', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.38 43.65)', now() - interval '2 days'),
  ('00000000-0000-0000-0000-000000000c02', '00000000-0000-0000-0000-0000000000c1', 'weekly', 'Weekly due', '2 B', 'T', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.38 43.66)', now() - interval '10 days'),
  ('00000000-0000-0000-0000-000000000c03', '00000000-0000-0000-0000-0000000000c1', 'stale', 'Stale', '3 C', 'T', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.38 43.67)', now() - interval '60 days'),
  ('00000000-0000-0000-0000-000000000c04', '00000000-0000-0000-0000-0000000000c1', 'empty', 'Empty', '4 D', 'T', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.38 43.68)', null);
insert into service (id, parish_id, type, rrule, start_local, source_type, last_verified_at) values
  ('00000000-0000-0000-0000-000000000d01', '00000000-0000-0000-0000-000000000c01', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '09:00', 'website', now() - interval '2 days'),
  ('00000000-0000-0000-0000-000000000d02', '00000000-0000-0000-0000-000000000c02', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '09:00', 'website', now() - interval '10 days'),
  ('00000000-0000-0000-0000-000000000d03', '00000000-0000-0000-0000-000000000c03', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '15:00', 'website', now() - interval '60 days');
insert into parish_source (id, parish_id, kind, url_pattern, confirmed)
values ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000c03', 'bulletin_pdf', 'https://x.test/{YYYY}_{MM}_{DD}.pdf', false);

-- Corrections from the public app ------------------------------------------------------
set local role anon;
select isnt(submit_correction('00000000-0000-0000-0000-000000000c01', 'wrong_time', 'Saturday confession is now 3 pm', '00000000-0000-0000-0000-000000000d01'), null,
  'report: anyone can submit');
select throws_ok($$select submit_correction('00000000-0000-0000-0000-000000000c01', 'other', '  ')$$, '22023', null,
  'report: an empty message is rejected');
select isnt(submit_correction('00000000-0000-0000-0000-000000000c02', 'wrong_time', 'Wrong time', '00000000-0000-0000-0000-000000000d01'), null,
  'report: accepted even when it names a time from another parish');
select is((select count(*)::int from correction_report), 0, 'report: the public cannot read reports');
reset role;
select is((select service_id from correction_report where parish_id = '00000000-0000-0000-0000-000000000c02'), null,
  'report: a service from another parish is dropped, not trusted');
insert into correction_report (parish_id, message) select '00000000-0000-0000-0000-000000000c04', 'x' || g from generate_series(1, 10) g;
set local role anon;
select throws_ok($$select submit_correction('00000000-0000-0000-0000-000000000c04', 'other', 'One more')$$, 'P0001', null,
  'report: at most 10 open reports per parish per day');
reset role;
delete from correction_report where parish_id = '00000000-0000-0000-0000-000000000c04';

-- Check queue ------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a7","role":"authenticated","aal":"aal2"}';
select is(
  array(select slug || ':' || priority from check_queue order by priority, slug),
  array['checked:1', 'weekly:1', 'stale:2', 'empty:4'],
  'queue: reports first, then unverified, weekly due, and not entered');

-- Recording checks ---------------------------------------------------------------------
select throws_ok(
  $$select record_check('00000000-0000-0000-0000-000000000c03', 'unchanged', 'bulletin')$$, '42501', null,
  'check: non-admins cannot record checks') from (select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ff","role":"authenticated"}', true)) x;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a7","role":"authenticated","aal":"aal2"}', true);

select isnt(record_check('00000000-0000-0000-0000-000000000c03', 'unreachable', 'bulletin', null, null, 'PDF 404', '00000000-0000-0000-0000-000000000b01'), null,
  'check: an unreachable source is logged');
select ok((select last_verified_at < now() - interval '30 days' from parish where slug = 'stale'),
  'check: unreachable does not count as verified');
select is((select confirmed from parish_source where id = '00000000-0000-0000-0000-000000000b01'), false,
  'check: an unreachable source is not marked confirmed');

select isnt(record_check('00000000-0000-0000-0000-000000000c03', 'unchanged', 'bulletin', 'https://x.test/2026_10_18.pdf', '2026-10-18', null, '00000000-0000-0000-0000-000000000b01'), null,
  'check: an unchanged bulletin check is logged');
select is((select verification_state(last_verified_at) from parish where slug = 'stale'), 'fresh',
  'check: the parish becomes fresh');
select is(
  (select source_type::text || ' ' || source_date::text || ' ' || source_url from service where id = '00000000-0000-0000-0000-000000000d03'),
  'bulletin 2026-10-18 https://x.test/2026_10_18.pdf', 'check: its times now cite this week''s bulletin');
select ok((select last_verified_at > now() - interval '1 minute' from service where id = '00000000-0000-0000-0000-000000000d03'),
  'check: its times are verified now');
select is((select confirmed from parish_source where id = '00000000-0000-0000-0000-000000000b01'), true,
  'check: the source is marked as working');
select is((select verified_by from verification order by id desc limit 1), '00000000-0000-0000-0000-0000000000a7'::uuid,
  'check: records who checked');

reset role;
insert into correction_report (parish_id, message, contact_email, status, reviewed_at) values
  ('00000000-0000-0000-0000-000000000c01', 'old', 'old@example.test', 'accepted', now() - interval '100 days'),
  ('00000000-0000-0000-0000-000000000c01', 'recent', 'recent@example.test', 'accepted', now() - interval '10 days'),
  ('00000000-0000-0000-0000-000000000c01', 'open', 'open@example.test', 'new', null);
select is(purge_old_report_emails(), 1, 'retention: only emails on reports resolved over 90 days ago are removed');
select is(array(select contact_email from correction_report where contact_email like '%@example.test' order by 1),
  array['open@example.test', 'recent@example.test'], 'retention: open and recent reports keep their email');

select * from finish();
rollback;
