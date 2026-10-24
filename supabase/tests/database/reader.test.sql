-- pgTAP: the reader's memory and readings are admin-only, and nobody writes them from outside.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000dd01', 'admin@rd.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000dd02', 'manager@rd.test', 'authenticated', 'authenticated');
insert into account (user_id, email, role, status) values
  ('00000000-0000-0000-0000-00000000dd01', 'admin@rd.test', 'admin', 'active'),
  ('00000000-0000-0000-0000-00000000dd02', 'manager@rd.test', 'parish_manager', 'active');
insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000d0004', 'rd-test', 'Reader Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location) values
  ('00000000-0000-0000-0000-0000000f3001', '00000000-0000-0000-0000-0000000d0004', 'rd-parish', 'St. Reader', '1 A St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.4 43.6)');
insert into reader_profile (parish_id, block_hash, block, keys, read_from, trusted)
  values ('00000000-0000-0000-0000-0000000f3001', 'h', 'sunday 9:00 am', '{"MASS SU 09:00"}', 'schedule', true);
insert into bulletin_reading (parish_id, outcome, keys) values ('00000000-0000-0000-0000-0000000f3001', 'agrees', '{"MASS SU 09:00"}');

create function pg_temp.as_user(p_user text, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;

set local role anon;
select throws_ok($$select * from reader_profile$$, '42501', null, 'anon cannot read the reader''s memory');
select throws_ok($$select * from bulletin_reading$$, '42501', null, 'anon cannot read readings');
reset role;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000dd02', 'aal1');
select is((select count(*)::int from reader_profile), 0, 'a parish manager sees no reader memory');
select pg_temp.as_user('00000000-0000-0000-0000-00000000dd01', 'aal2');
select is((select count(*)::int from bulletin_reading where parish_id = '00000000-0000-0000-0000-0000000f3001'), 1, 'admin sees readings');
select throws_ok($$insert into bulletin_reading (parish_id, outcome) values ('00000000-0000-0000-0000-0000000f3001', 'agrees')$$,
  '42501', null, 'even an admin cannot write readings from the app');
select results_eq($$with u as (update reader_profile set trusted = false returning 1) select count(*)::int from u$$, $$values (0)$$,
  'nor change the memory (no row is changeable)');

select * from finish();
rollback;
