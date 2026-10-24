-- pgTAP: the reader's memory and readings are admin-only, and nobody writes them from outside.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(15);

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
insert into bulletin_reading (id, parish_id, outcome, keys, added, block_hash, review) overriding system value values
  (900001, '00000000-0000-0000-0000-0000000f3001', 'differs', '{"MASS SU 10:00"}', '{"MASS SU 10:00"}', 'h2', 'open'),
  (900002, '00000000-0000-0000-0000-0000000f3001', 'differs', '{"MASS SU 11:00"}', '{"MASS SU 11:00"}', 'h3', 'open');
insert into reading_page (reading_id, page, width, height, image, lines) values (900001, 1, 10, 10, '\xff', '{}');
update reader_profile set block_hash = 'h2', trusted = false where parish_id = '00000000-0000-0000-0000-0000000f3001';

create function pg_temp.as_user(p_user text, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;

set local role anon;
select throws_ok($$select * from reader_profile$$, '42501', null, 'anon cannot read the reader''s memory');
select throws_ok($$select * from bulletin_reading$$, '42501', null, 'anon cannot read readings');
reset role;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000dd02', 'aal1');
select is((select count(*)::int from reader_profile where parish_id = '00000000-0000-0000-0000-0000000f3001'), 0, 'a parish manager sees no reader memory');
select pg_temp.as_user('00000000-0000-0000-0000-00000000dd01', 'aal2');
select is((select count(*)::int from bulletin_reading where parish_id = '00000000-0000-0000-0000-0000000f3001' and outcome = 'agrees'), 1, 'admin sees readings');
select throws_ok($$insert into bulletin_reading (parish_id, outcome) values ('00000000-0000-0000-0000-0000000f3001', 'agrees')$$,
  '42501', null, 'even an admin cannot write readings from the app');
select results_eq($$with u as (update reader_profile set trusted = false where parish_id = '00000000-0000-0000-0000-0000000f3001' returning 1) select count(*)::int from u$$, $$values (0)$$,
  'nor change the memory (no row is changeable)');


-- Reviewing a reading
select pg_temp.as_user('00000000-0000-0000-0000-00000000dd02', 'aal1');
select throws_ok($$select admin_review_reading(900001, 'approved')$$, '42501', null, 'a parish manager cannot review readings');
select is((select count(*)::int from reading_page where reading_id = 900001), 0, 'nor see the bulletin pictures');
select pg_temp.as_user('00000000-0000-0000-0000-00000000dd01', 'aal2');
select is((select count(*)::int from reading_page where reading_id = 900001), 1, 'an admin sees the bulletin pictures');
select lives_ok($$select admin_review_reading(900001, 'approved', 'Called the office')$$, 'admin approves a reading');
select is((select trusted from reader_profile where parish_id = '00000000-0000-0000-0000-0000000f3001'), true, 'approving makes the reader trusted at this parish');
select is((select count(*)::int from reading_page where reading_id = 900001), 0, 'the pictures are dropped once decided');
select throws_ok($$select admin_review_reading(900001, 'dismissed')$$, '22023', null, 'a reading is decided once');
select lives_ok($$select admin_review_reading(900002, 'dismissed', 'Our times are right')$$, 'admin keeps our times');
select is((select reviewed_keys from reader_profile where parish_id = '00000000-0000-0000-0000-0000000f3001'), '{"MASS SU 11:00"}'::text[], 'the checked times are remembered so the same times stay quiet');

select * from finish();
rollback;
