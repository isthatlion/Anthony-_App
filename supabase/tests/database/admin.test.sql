-- pgTAP: admin write access and occurrence replacement.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(10);

insert into auth.users (id, email, aud, role)
values ('00000000-0000-0000-0000-0000000000a1', 'admin@example.test', 'authenticated', 'authenticated'),
       ('00000000-0000-0000-0000-0000000000b2', 'someone@example.test', 'authenticated', 'authenticated');
insert into account (user_id, email, role, status) values ('00000000-0000-0000-0000-0000000000a1', 'admin-a1@example.test', 'admin', 'active');

insert into diocese (id, slug, name, timezone)
values ('00000000-0000-0000-0000-0000000000d9', 'admin-test', 'Admin Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, is_active)
values ('00000000-0000-0000-0000-000000000901', '00000000-0000-0000-0000-0000000000d9', 'hidden', 'Hidden', '1 A St', 'Town', 'ON',
        'America/Toronto', 'SRID=4326;POINT(-80 44)', false);

-- A signed-in user who is NOT an admin ------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}';

select is(is_admin(), false, 'non-admin: is_admin() is false');
select is((select count(*)::int from parish where slug = 'hidden'), 0, 'non-admin: cannot see inactive parishes');
select throws_ok(
  $$insert into diocese (slug, name, timezone) values ('x', 'X', 'America/Toronto')$$,
  '42501', null, 'non-admin: cannot add a diocese');
select throws_ok(
  $$select replace_parish_occurrences('00000000-0000-0000-0000-000000000901', '[]')$$,
  '42501', 'not allowed for this parish', 'non-admin: cannot replace occurrences');

-- An admin --------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","aal":"aal2"}';

select is(is_admin(), true, 'admin: is_admin() is true');
select is((select count(*)::int from parish where slug = 'hidden'), 1, 'admin: sees inactive parishes');
select lives_ok(
  $$insert into service (parish_id, type, rrule, start_local, duration_min, language, status)
    values ('00000000-0000-0000-0000-000000000901', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '10:00', 60, 'en', 'pending')$$,
  'admin: can add a service (even a pending one)');
select is(
  replace_parish_occurrences('00000000-0000-0000-0000-000000000901', $$[
    {"type":"MASS","language":"en","starts_at":"2026-11-01T15:00:00Z","ends_at":"2026-11-01T16:00:00Z",
     "local_date":"2026-11-01","local_start":"10:00","local_end":"11:00","note":null},
    {"type":"MASS","language":"en","starts_at":"2026-11-08T15:00:00Z","ends_at":"2026-11-08T16:00:00Z",
     "local_date":"2026-11-08","local_start":"10:00","local_end":"11:00","note":null}
  ]$$::jsonb),
  2, 'admin: replace_parish_occurrences inserts rows');
select is(
  replace_parish_occurrences('00000000-0000-0000-0000-000000000901', '[]'::jsonb),
  0, 'admin: replacing with nothing clears them');
select is(
  (select count(*)::int from admin_parish_overview where slug = 'hidden'), 1,
  'admin: overview lists inactive parishes');

select * from finish();
rollback;
