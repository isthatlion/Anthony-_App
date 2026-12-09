-- Groups get a "Join" link (the group's own sign-up page), and events and groups can be added to
-- a phone's calendar as .ics files, like Mass times (see occurrence_ics).

alter table public.parish_group
  add column join_url text check (join_url ~* '^https?://\S+$');

comment on column public.parish_group.join_url is
  'The group''s own sign-up page (a form, a page on the parish site). Shown as "Join" in the app.';

-- `apikey` is accepted and ignored: a plain link can't send headers (see occurrence_ics).
create function public.event_ics(p_event_id uuid, apikey text default null) returns "*/*"
language plpgsql stable security invoker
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
    'UID:event-' || e.id || '@anthony',
    'DTSTAMP:' || to_char(now() at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
    case
      when e.start_local is null then 'DTSTART;VALUE=DATE:' || to_char(e.starts_on, 'YYYYMMDD')
      else 'DTSTART:' || to_char((e.starts_on + e.start_local) at time zone p.timezone at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"')
    end,
    case
      -- All day: the end date is the day after the last day.
      when e.start_local is null then 'DTEND;VALUE=DATE:' || to_char(coalesce(e.ends_on, e.starts_on) + 1, 'YYYYMMDD')
      when e.end_local is not null then
        'DTEND:' || to_char((coalesce(e.ends_on, e.starts_on) + e.end_local) at time zone p.timezone at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"')
      when e.ends_on is not null and e.ends_on <> e.starts_on then 'DTEND;VALUE=DATE:' || to_char(e.ends_on + 1, 'YYYYMMDD')
      -- A start time only: an hour, so it shows as a block.
      else 'DTEND:' || to_char((e.starts_on + e.start_local + interval '1 hour') at time zone p.timezone at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"')
    end,
    ics_fold('SUMMARY:' || ics_escape(e.title || ' · ' || p.name)),
    ics_fold('LOCATION:' || ics_escape(concat_ws(', ', e.location_name,
      coalesce(e.address, p.name || ', ' || p.address_line || ', ' || p.city)))),
    ics_fold('DESCRIPTION:' || ics_escape(concat_ws(E'\n', e.description, 'From Anthony'))),
    case when e.website is not null then ics_fold('URL:' || e.website) end,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  )
  into body
  from parish_event e
  join parish p on p.id = e.parish_id
  where e.id = p_event_id;

  if body is null then
    raise sqlstate 'PGRST' using
      message = json_build_object('code', '404', 'message', 'This event is no longer listed.')::text,
      detail = json_build_object('status', 404, 'headers', json_build_object('Content-Type', 'application/json'))::text;
  end if;

  perform set_config('response.headers', json_build_array(
    json_build_object('Content-Type', 'text/calendar; charset=utf-8'),
    json_build_object('Content-Disposition', 'inline; filename="anthony-event.ics"'),
    json_build_object('Cache-Control', 'no-store')
  )::text, true);
  return convert_to(body, 'UTF8')::"*/*";
end $$;

-- A group's meetings as a repeating calendar entry. The app works out the first meeting
-- (p_first, parish-local) from the rule, so the entry starts on a real meeting day.
create function public.group_ics(p_group_id uuid, p_first date, apikey text default null) returns "*/*"
language plpgsql stable security invoker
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
    'UID:group-' || g.id || '@anthony',
    'DTSTAMP:' || to_char(now() at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
    -- Local time with the parish's zone, so the meeting stays at 7:30 PM across clock changes.
    'DTSTART;TZID=' || p.timezone || ':' || to_char(p_first + g.start_local, 'YYYYMMDD"T"HH24MISS'),
    'DTEND;TZID=' || p.timezone || ':' || to_char(p_first + g.start_local + make_interval(mins => g.duration_min), 'YYYYMMDD"T"HH24MISS'),
    'RRULE:' || g.rrule,
    ics_fold('SUMMARY:' || ics_escape(g.name)),
    ics_fold('LOCATION:' || ics_escape(concat_ws(', ', g.location_name,
      coalesce(g.address, p.name || ', ' || p.address_line || ', ' || p.city)))),
    ics_fold('DESCRIPTION:' || ics_escape(concat_ws(E'\n', g.description,
      'Meetings can change. Please check with the group or the parish.', 'From Anthony'))),
    case when g.website is not null then ics_fold('URL:' || g.website) end,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  )
  into body
  from parish_group g
  join parish p on p.id = g.parish_id
  where g.id = p_group_id and g.rrule is not null and g.start_local is not null and p_first is not null;

  if body is null then
    raise sqlstate 'PGRST' using
      message = json_build_object('code', '404', 'message', 'This group has no regular meeting time to add.')::text,
      detail = json_build_object('status', 404, 'headers', json_build_object('Content-Type', 'application/json'))::text;
  end if;

  perform set_config('response.headers', json_build_array(
    json_build_object('Content-Type', 'text/calendar; charset=utf-8'),
    json_build_object('Content-Disposition', 'inline; filename="anthony-group.ics"'),
    json_build_object('Cache-Control', 'no-store')
  )::text, true);
  return convert_to(body, 'UTF8')::"*/*";
end $$;

grant execute on function public.event_ics(uuid, text), public.group_ics(uuid, date, text) to anon, authenticated;
