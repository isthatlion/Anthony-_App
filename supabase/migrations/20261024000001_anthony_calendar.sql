-- Rename to Anthony in calendar events ("From Anthony", PRODID, file name).
-- The event UID keeps its original "@parishfinder" suffix on purpose: changing it would make
-- calendars treat events people already added as different events and show duplicates.
-- These few words live in SQL because the .ics is built by the database, not the app; keep
-- them in step with `calendar` in packages/shared/src/strings.ts.

create or replace function public.occurrence_ics(p_occurrence_id bigint, apikey text default null) returns "*/*"
language plpgsql stable security definer
set search_path = public
as $$
declare
  body text;
begin
  select concat_ws(E'\r\n',
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Anthony//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:occurrence-' || so.id || '-' || to_char(so.starts_at at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"') || '@parishfinder',
    'DTSTAMP:' || to_char(now() at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
    'DTSTART:' || to_char(so.starts_at at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
    'DTEND:' || to_char(so.ends_at at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
    ics_fold('SUMMARY:' || ics_escape(
      case so.type when 'MASS' then 'Mass' when 'CONFESSION' then 'Confession' when 'ADORATION' then 'Adoration'
                   when 'ROSARY' then 'Rosary' else 'Service' end || ' · ' || p.name)),
    ics_fold('LOCATION:' || ics_escape(p.name || ', ' || p.address_line || ', ' || p.city || coalesce(' ' || p.postal_code, ''))),
    ics_fold('DESCRIPTION:' || ics_escape(
      concat_ws(E'\n',
        coalesce(so.note, s.notes),
        'Times can change for holidays. Please check the parish bulletin or call' || coalesce(' ' || p.phone, '') || '.',
        'From Anthony'))),
    case when p.website is not null then ics_fold('URL:' || p.website) end,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  )
  into body
  from service_occurrence so
  join parish p on p.id = so.parish_id and p.is_active
  left join service s on s.id = so.service_id
  where so.id = p_occurrence_id;

  if body is null then
    raise sqlstate 'PGRST' using
      message = json_build_object('code', '404', 'message', 'This time is no longer listed.')::text,
      detail = json_build_object('status', 404, 'headers', json_build_object('Content-Type', 'application/json'))::text;
  end if;

  perform set_config('response.headers', json_build_array(
    json_build_object('Content-Type', 'text/calendar; charset=utf-8'),
    json_build_object('Content-Disposition', 'inline; filename="anthony.ics"'),
    json_build_object('Cache-Control', 'no-store')
  )::text, true);
  return convert_to(body, 'UTF8')::"*/*";
end $$;

