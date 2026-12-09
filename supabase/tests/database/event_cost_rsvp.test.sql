-- pgTAP: an event's cost, RSVP and details.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000ed001', 'er-test', 'ER Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, is_active) values
  ('00000000-0000-0000-0000-0000000ef001', '00000000-0000-0000-0000-0000000ed001', 'er-st', 'St. RSVP', '1 A St', 'Town', 'ON', 'America/Toronto', 'SRID=4326;POINT(-62 52)', true);
insert into parish_event (id, parish_id, title, kind, starts_on, status) values
  ('00000000-0000-0000-0000-0000000ee001', '00000000-0000-0000-0000-0000000ef001', 'Picnic', 'social', '2030-06-20', 'live');

select lives_ok($$update parish_event set cost = 'donation', cost_note = 'For the food bank', rsvp_url = 'https://example.org/rsvp',
  rsvp_by = '2030-06-15', details = 'Bring a chair.' where id = '00000000-0000-0000-0000-0000000ee001'$$, 'cost, RSVP and details save');
select lives_ok($$update parish_event set rsvp_url = 'office@example.org' where id = '00000000-0000-0000-0000-0000000ee001'$$,
  'an RSVP can be an email address');
select throws_ok($$update parish_event set rsvp_url = 'call the office' where id = '00000000-0000-0000-0000-0000000ee001'$$,
  '23514', null, 'an RSVP must be a web or email address');
select throws_ok($$update parish_event set cost = 'price', cost_note = null where id = '00000000-0000-0000-0000-0000000ee001'$$,
  '23514', null, 'a price needs an amount');
select throws_ok($$update parish_event set rsvp_url = null where id = '00000000-0000-0000-0000-0000000ee001'$$,
  '23514', null, 'an RSVP date needs somewhere to RSVP');
select lives_ok($$update parish_event set cost = 'free', cost_note = null where id = '00000000-0000-0000-0000-0000000ee001'$$,
  'free needs no note');

set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
select results_eq($$select cost::text, rsvp_url, details from parish_event where id = '00000000-0000-0000-0000-0000000ee001'$$,
  $$values ('free'::text, 'office@example.org'::text, 'Bring a chair.'::text)$$, 'the public can read them');

select * from finish();
rollback;
