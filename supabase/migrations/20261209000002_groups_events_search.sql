-- Finding groups and events near someone, for the app's Groups and Events tabs. Both run as the
-- caller, so the read policies decide what's visible (live entries of active parishes).

create function public.nearby_groups(
  p_lat       double precision,
  p_lng       double precision,
  p_radius_km double precision        default 25,
  p_kinds     public.activity_kind[]  default null,
  p_limit     integer                 default 60
)
returns table (
  id               uuid,
  name             text,
  kind             public.activity_kind,
  description      text,
  rrule            text,
  start_local      time,
  duration_min     integer,
  schedule_note    text,
  language         text,
  location_name    text,
  address          text,
  contact_name     text,
  contact_email    text,
  contact_phone    text,
  website          text,
  last_verified_at timestamptz,
  parish_id        uuid,
  parish_slug      text,
  parish_name      text,
  parish_address   text,
  parish_city      text,
  lat              double precision,
  lng              double precision,
  distance_m       double precision
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g)
  select g.id, g.name, g.kind, g.description, g.rrule, g.start_local, g.duration_min, g.schedule_note, g.language,
         g.location_name, g.address, g.contact_name, g.contact_email, g.contact_phone, g.website, g.last_verified_at,
         p.id, p.slug, p.name, p.address_line, p.city, p.lat, p.lng, st_distance(p.location, o.g)
  from parish_group g
  join parish p on p.id = g.parish_id
  cross join origin o
  where st_dwithin(p.location, o.g, p_radius_km * 1000)
    and (p_kinds is null or g.kind = any (p_kinds))
  order by st_distance(p.location, o.g), g.name
  limit least(greatest(p_limit, 1), 200);
$$;

-- Events that aren't over yet, in each parish's own time zone, soonest first. p_from/p_to
-- (parish-local dates) keep events that overlap the window, e.g. "this weekend".
create function public.nearby_events(
  p_lat       double precision,
  p_lng       double precision,
  p_radius_km double precision        default 25,
  p_kinds     public.activity_kind[]  default null,
  p_from      date                    default null,
  p_to        date                    default null,
  p_limit     integer                 default 60,
  p_now       timestamptz             default now()
)
returns table (
  id             uuid,
  title          text,
  kind           public.activity_kind,
  description    text,
  starts_on      date,
  start_local    time,
  ends_on        date,
  end_local      time,
  language       text,
  location_name  text,
  address        text,
  contact_name   text,
  contact_email  text,
  contact_phone  text,
  website        text,
  group_id       uuid,
  group_name     text,
  parish_id      uuid,
  parish_slug    text,
  parish_name    text,
  parish_address text,
  parish_city    text,
  lat            double precision,
  lng            double precision,
  distance_m     double precision
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g)
  select e.id, e.title, e.kind, e.description, e.starts_on, e.start_local, e.ends_on, e.end_local, e.language,
         e.location_name, e.address, e.contact_name, e.contact_email, e.contact_phone, e.website,
         e.group_id, grp.name, p.id, p.slug, p.name, p.address_line, p.city, p.lat, p.lng, st_distance(p.location, o.g)
  from parish_event e
  join parish p on p.id = e.parish_id
  cross join origin o
  cross join lateral (select (p_now at time zone p.timezone) as local_now) l
  left join parish_group grp on grp.id = e.group_id
  where st_dwithin(p.location, o.g, p_radius_km * 1000)
    and (p_kinds is null or e.kind = any (p_kinds))
    -- Not over: its last day hasn't passed, and on that day its end time (if any) hasn't either.
    and coalesce(e.ends_on, e.starts_on) >= l.local_now::date
    and not (coalesce(e.ends_on, e.starts_on) = l.local_now::date and e.end_local is not null and e.end_local <= l.local_now::time)
    and (p_from is null or coalesce(e.ends_on, e.starts_on) >= p_from)
    and (p_to is null or e.starts_on <= p_to)
  order by e.starts_on, e.start_local nulls first, st_distance(p.location, o.g)
  limit least(greatest(p_limit, 1), 200);
$$;

grant execute on function public.nearby_groups, public.nearby_events to anon, authenticated;
