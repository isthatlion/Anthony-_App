-- Times linked to a Mass ("following the 12:10 PM Mass") get their clock time from the Mass.
begin;
select plan(6);

insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000000d1', 'link-test', 'Link Test', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, timezone, location)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'link-test', 'Link Test Parish',
        '1 Test St', 'Toronto', 'ON', 'America/Toronto', st_setsrid(st_makepoint(-79.38, 43.65), 4326)::geography);
insert into service (id, parish_id, type, rrule, start_local, source_type) values
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-0000000000a1', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', '12:10', 'bulletin'),
  ('00000000-0000-0000-0000-00000000aa02', '00000000-0000-0000-0000-0000000000a1', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '10:00', 'bulletin');

insert into service (id, parish_id, type, rrule, anchor_service_id, anchor_relation, source_type) values
  ('00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-0000000000a1', 'ADORATION', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
   '00000000-0000-0000-0000-00000000aa01', 'after', 'bulletin');
select results_eq(
  $$select start_local, duration_min from service where id = '00000000-0000-0000-0000-00000000bb01'$$,
  $$values (time '12:40', 60)$$,
  'adoration after a weekday 12:10 Mass starts at 12:40 and lasts an hour');

insert into service (id, parish_id, type, anchor_service_id, anchor_relation, source_type) values
  ('00000000-0000-0000-0000-00000000bb02', '00000000-0000-0000-0000-0000000000a1', 'CONFESSION',
   '00000000-0000-0000-0000-00000000aa02', 'before', 'bulletin');
select results_eq(
  $$select rrule, start_local, duration_min from service where id = '00000000-0000-0000-0000-00000000bb02'$$,
  $$values ('FREQ=WEEKLY;BYDAY=SU', time '09:30', 30)$$,
  'confession before Mass takes the Mass''s days and starts 30 minutes before');

insert into service (id, parish_id, type, anchor_service_id, anchor_relation, end_local, source_type) values
  ('00000000-0000-0000-0000-00000000bb03', '00000000-0000-0000-0000-0000000000a1', 'ADORATION',
   '00000000-0000-0000-0000-00000000aa02', 'after', '12:00', 'bulletin');
select results_eq(
  $$select start_local, duration_min from service where id = '00000000-0000-0000-0000-00000000bb03'$$,
  $$values (time '11:00', 60)$$,
  'after a Sunday Mass (taken as 60 min), until a stated end');

update service set start_local = '12:15' where id = '00000000-0000-0000-0000-00000000aa01';
select results_eq(
  $$select start_local from service where id = '00000000-0000-0000-0000-00000000bb01'$$,
  $$values (time '12:45')$$,
  'moving the Mass moves the linked time');

select throws_ok(
  $$insert into service (parish_id, type, anchor_service_id, anchor_relation, source_type)
    values ('00000000-0000-0000-0000-0000000000a1', 'ROSARY', '00000000-0000-0000-0000-00000000bb01', 'after', 'bulletin')$$,
  '22023', null, 'a time can''t be linked to another linked time');

select throws_ok(
  $$insert into service (parish_id, type, anchor_service_id, source_type)
    values ('00000000-0000-0000-0000-0000000000a1', 'ROSARY', '00000000-0000-0000-0000-00000000aa01', 'bulletin')$$,
  '23514', null, 'a link needs both the Mass and before/after');

select * from finish();
rollback;
