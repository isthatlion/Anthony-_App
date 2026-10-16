-- "Add to calendar": one occurrence as an iCalendar (.ics) file, served straight from the API.
-- Opening the URL on an iPhone shows Safari's "Add to Calendar"; no app permission needed.
--   GET /rest/v1/rpc/occurrence_ics?p_occurrence_id=123&apikey=<anon key>

-- A "*/*" media-type handler: PostgREST serves the function's bytes whatever the client's Accept
-- header says (browsers send */*), and the function sets the real Content-Type itself.
create domain "*/*" as bytea;

-- RFC 5545 TEXT escaping.
create function public.ics_escape(t text) returns text
language sql immutable as $$
  select replace(replace(replace(replace(coalesce(t, ''), '\', '\\'), ';', '\;'), ',', '\,'), E'\n', '\n');
$$;

-- RFC 5545 line folding: lines over 75 octets continue on the next line after a space.
-- (Folds by characters at 60, which keeps multi-byte text under the octet limit.)
create function public.ics_fold(line text) returns text
language sql immutable as $$
  select string_agg(substr(line, i, 60), E'\r\n ' order by i)
  from generate_series(1, greatest(length(line), 1), 60) as i;
$$;

-- `apikey` is accepted and ignored: a plain link (opened in Safari) can't send headers, so the
-- public anon key travels in the query string, and PostgREST passes query parameters as arguments.
create function public.occurrence_ics(p_occurrence_id bigint, apikey text default null) returns "*/*"
language plpgsql stable security definer
set search_path = public
as $$
declare
  body text;
begin
  select concat_ws(E'\r\n',
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Parish Finder//EN',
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
        'From Parish Finder'))),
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
    json_build_object('Content-Disposition', 'inline; filename="parish-finder.ics"'),
    json_build_object('Cache-Control', 'no-store')
  )::text, true);
  return convert_to(body, 'UTF8')::"*/*";
end $$;

grant execute on function public.occurrence_ics(bigint, text) to anon, authenticated;
