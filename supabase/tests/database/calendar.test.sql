-- pgTAP: "Add to calendar" .ics output (RFC 5545 basics).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

delete from parish;
insert into diocese (id, slug, name, timezone) values ('00000000-0000-0000-0000-0000000000c9', 'cal', 'Cal', 'America/Toronto');
insert into parish (id, diocese_id, slug, name, address_line, city, province, postal_code, phone, website, timezone, location)
values ('00000000-0000-0000-0000-000000000c91', '00000000-0000-0000-0000-0000000000c9', 'cal', 'St. Mary; Star of the Sea, Toronto',
        '1 Long Street Name That Goes On For Quite A While', 'Toronto', 'ON', 'M5V 2R2', '416-555-0100', 'https://example.test', 'America/Toronto',
        'SRID=4326;POINT(-79.38 43.65)');
insert into service_occurrence (id, parish_id, type, starts_at, ends_at, local_date, local_start, local_end, note)
overriding system value
values (900001, '00000000-0000-0000-0000-000000000c91', 'CONFESSION', '2026-11-07T20:30Z', '2026-11-07T21:15Z', '2026-11-07', '15:30', '16:15', 'Also by appointment');

set local role anon;
create temporary table ics as select convert_from(occurrence_ics(900001)::bytea, 'UTF8') as body;

select ok((select body like E'BEGIN:VCALENDAR\r\n%END:VCALENDAR\r\n' from ics), 'wrapped in VCALENDAR with CRLF line endings');
select ok((select body like E'%\r\nDTSTART:20261107T203000Z\r\nDTEND:20261107T211500Z\r\n%' from ics), 'start and end in UTC (after the DST change)');
-- strpos, not LIKE: in LIKE patterns a backslash is itself an escape character.
select ok((select strpos(body, 'SUMMARY:Confession · St. Mary\; Star of the Sea\, Toronto') > 0 from ics), 'semicolons and commas are escaped');
select ok((select strpos(body, 'DESCRIPTION:Also by appointment\n') > 0 from ics), 'the service note is in the description');
select is(
  (select count(*)::int from ics, regexp_split_to_table(body, E'\r\n') as line where octet_length(line) > 75),
  0, 'no line is longer than 75 octets');
select ok((select body like E'%\r\n %' from ics), 'long lines are folded with CRLF + space');
select throws_ok($$select occurrence_ics(123456789)$$, 'PGRST', null, 'a missing occurrence is an error, not an empty file');

select * from finish();
rollback;
