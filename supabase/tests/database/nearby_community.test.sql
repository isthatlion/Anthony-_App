-- pgTAP: finding groups and events near someone (the app's Groups and Events tabs).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(9);

-- Far from any real parish, so only these rows are found.
insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000cd001', 'nc-test', 'NC Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location, is_active) values
  ('00000000-0000-0000-0000-0000000cf001', '00000000-0000-0000-0000-0000000cd001', 'nc-near',   'St. Near',   '1 A St', 'Nowhere', 'QC', 'America/Toronto', 'SRID=4326;POINT(-60.000 50.000)', true),
  ('00000000-0000-0000-0000-0000000cf002', '00000000-0000-0000-0000-0000000cd001', 'nc-far',    'St. Far',    '2 B St', 'Nowhere', 'QC', 'America/Toronto', 'SRID=4326;POINT(-60.000 50.300)', true),
  ('00000000-0000-0000-0000-0000000cf003', '00000000-0000-0000-0000-0000000cd001', 'nc-closed', 'St. Closed', '3 C St', 'Nowhere', 'QC', 'America/Toronto', 'SRID=4326;POINT(-60.001 50.000)', false);

insert into parish_group (id, parish_id, name, kind, rrule, start_local, schedule_note, status) values
  ('00000000-0000-0000-0000-0000000c6001', '00000000-0000-0000-0000-0000000cf001', 'Near men',     'mens',         'FREQ=WEEKLY;BYDAY=TU', '19:00', null, 'live'),
  ('00000000-0000-0000-0000-0000000c6002', '00000000-0000-0000-0000-0000000cf002', 'Far youth',    'youth',        null, null, 'Fridays', 'live'),
  ('00000000-0000-0000-0000-0000000c6003', '00000000-0000-0000-0000-0000000cf001', 'Hidden choir', 'music',        null, null, 'Sundays', 'retired'),
  ('00000000-0000-0000-0000-0000000c6004', '00000000-0000-0000-0000-0000000cf003', 'Closed group', 'prayer',       null, null, 'Fridays', 'live');

-- Times are judged against a fixed "now": 2030-06-12 15:00 in Toronto (19:00 UTC), a Wednesday.
insert into parish_event (id, parish_id, group_id, title, kind, starts_on, start_local, ends_on, end_local, status) values
  ('00000000-0000-0000-0000-0000000ce001', '00000000-0000-0000-0000-0000000cf001', '00000000-0000-0000-0000-0000000c6001', 'Breakfast', 'social', '2030-06-15', '09:00', null, '12:00', 'live'),
  ('00000000-0000-0000-0000-0000000ce002', '00000000-0000-0000-0000-0000000cf001', null, 'Lunch today',   'social', '2030-06-12', '12:00', null, '13:00', 'live'),
  ('00000000-0000-0000-0000-0000000ce003', '00000000-0000-0000-0000-0000000cf001', null, 'Evening today', 'prayer', '2030-06-12', '19:00', null, null,    'live'),
  ('00000000-0000-0000-0000-0000000ce004', '00000000-0000-0000-0000-0000000cf001', null, 'Retreat',       'prayer', '2030-06-10', null, '2030-06-13', null, 'live'),
  ('00000000-0000-0000-0000-0000000ce005', '00000000-0000-0000-0000-0000000cf001', null, 'Next month',    'social', '2030-07-20', null, null, null,        'live'),
  ('00000000-0000-0000-0000-0000000ce006', '00000000-0000-0000-0000-0000000cf001', null, 'Draft',         'social', '2030-06-20', null, null, null,        'pending');

set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);

select results_eq($$select name from nearby_groups(50.0, -60.0, 5)$$,
  $$values ('Near men')$$, 'groups within the radius only, live, of active parishes');
select results_eq($$select name from nearby_groups(50.0, -60.0, 50)$$,
  $$values ('Near men'), ('Far youth')$$, 'a wider radius finds more, nearest first');
select results_eq($$select name from nearby_groups(50.0, -60.0, 50, array['youth']::activity_kind[])$$,
  $$values ('Far youth')$$, 'filter by kind');
select results_eq($$select parish_slug, round(distance_m)::int from nearby_groups(50.0, -60.0, 5)$$,
  $$values ('nc-near'::text, 0)$$, 'says which parish and how far');

select results_eq($$select title from nearby_events(50.0, -60.0, 5, null, null, null, 60, '2030-06-12 19:00+00')$$,
  $$values ('Retreat'), ('Evening today'), ('Breakfast'), ('Next month')$$,
  'events not over yet, soonest first: over-today and unpublished ones left out, ongoing kept');
select results_eq($$select title from nearby_events(50.0, -60.0, 5, null, '2030-06-14', '2030-06-16', 60, '2030-06-12 19:00+00')$$,
  $$values ('Breakfast')$$, 'a date window ("this weekend")');
select results_eq($$select title from nearby_events(50.0, -60.0, 5, null, '2030-06-13', '2030-06-13', 60, '2030-06-12 19:00+00')$$,
  $$values ('Retreat')$$, 'a multi-day event counts on each of its days');
select results_eq($$select title from nearby_events(50.0, -60.0, 5, array['social']::activity_kind[], null, null, 60, '2030-06-12 19:00+00')$$,
  $$values ('Breakfast'), ('Next month')$$, 'filter events by kind');
select results_eq($$select group_name from nearby_events(50.0, -60.0, 5, null, '2030-06-15', '2030-06-15', 60, '2030-06-12 19:00+00')$$,
  $$values ('Near men'::text)$$, 'names the hosting group');

select * from finish();
rollback;
