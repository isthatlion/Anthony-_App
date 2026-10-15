-- nearby_parishes: when filtering by type/language, optionally keep parishes that don't
-- publish matching times, so the app can show them with "Call to confirm".
--
-- match_status:
--   scheduled   — has upcoming occurrences that match
--   unscheduled — has a matching live service with no fixed time (e.g. "before Mass",
--                 "by appointment"); match_notes carries the text
--   unlisted    — no matching service published at all
-- Without filters the same rules apply to services of any type.

-- Parish-local wall-clock times, written by the worker, so clients never need tz conversion.
alter table public.service_occurrence
  add column local_start time,
  add column local_end   time;

drop function public.nearby_parishes(double precision, double precision, double precision,
  public.service_type[], text[], integer, timestamptz);

create function public.nearby_parishes(
  p_lat              double precision,
  p_lng              double precision,
  p_radius_km        double precision      default 25,
  p_types            public.service_type[] default null,
  p_languages        text[]                default null,
  p_limit            integer               default 50,
  p_now              timestamptz           default now(),
  p_include_unlisted boolean               default false
)
returns table (
  id               uuid,
  slug             text,
  name             text,
  address_line     text,
  city             text,
  postal_code      text,
  lat              double precision,
  lng              double precision,
  distance_m       double precision,
  phone            text,
  website          text,
  languages        text[],
  notes            text,
  last_verified_at timestamptz,
  match_status     text,
  match_notes      text,
  next_type        public.service_type,
  next_starts_at   timestamptz,
  next_ends_at     timestamptz,
  next_language    text,
  next_note        text,
  next_local_date  date,
  next_local_start time,
  next_local_end   time
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (
    select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g
  ),
  candidates as (
    select
      p.*, st_distance(p.location, o.g) as dist, p.location <-> o.g as knn,
      n.type as n_type, n.starts_at as n_starts, n.ends_at as n_ends, n.language as n_lang, n.note as n_note,
      n.local_date as n_ldate, n.local_start as n_lstart, n.local_end as n_lend,
      m.has_service, m.untimed_notes
    from parish p
    cross join origin o
    left join lateral (
      select so.type, so.starts_at, so.ends_at, so.language, so.note, so.local_date, so.local_start, so.local_end
      from service_occurrence so
      left join service s on s.id = so.service_id
      where so.parish_id = p.id
        and so.ends_at > p_now
        and (so.service_id is null or s.status = 'live')
        and (p_types is null or so.type = any (p_types))
        and (p_languages is null or so.language = any (p_languages))
      order by so.starts_at
      limit 1
    ) n on true
    left join lateral (
      select
        count(*) > 0 as has_service,
        string_agg(s.notes, '; ' order by s.notes) filter (where s.rrule is null) as untimed_notes
      from service s
      where s.parish_id = p.id
        and s.status = 'live'
        and (p_types is null or s.type = any (p_types))
        and (p_languages is null or s.language = any (p_languages))
    ) m on true
    where p.is_active
      and st_dwithin(p.location, o.g, least(p_radius_km, 200) * 1000)
  )
  select
    c.id, c.slug, c.name, c.address_line, c.city, c.postal_code, c.lat, c.lng, c.dist,
    c.phone, c.website, c.languages, c.notes, c.last_verified_at,
    case when c.n_starts is not null then 'scheduled'
         when c.has_service then 'unscheduled'
         else 'unlisted' end,
    c.untimed_notes,
    c.n_type, c.n_starts, c.n_ends, c.n_lang, c.n_note, c.n_ldate, c.n_lstart, c.n_lend
  from candidates c
  where p_include_unlisted
     or (p_types is null and p_languages is null)
     or c.has_service
     or c.n_starts is not null  -- e.g. only a one-off ADDED occurrence
  order by c.knn
  limit least(greatest(p_limit, 1), 200);
$$;

grant execute on function public.nearby_parishes to anon, authenticated;

-- upcoming_services: add local wall-clock fields and the parish phone (for "Call").
drop function public.upcoming_services(double precision, double precision, double precision,
  public.service_type[], text[], integer, timestamptz, interval);

create function public.upcoming_services(
  p_lat         double precision,
  p_lng         double precision,
  p_radius_km   double precision        default 15,
  p_types       public.service_type[]   default null,
  p_languages   text[]                  default null,
  p_limit       integer                 default 30,
  p_now         timestamptz             default now(),
  p_horizon     interval                default '14 days'
)
returns table (
  occurrence_id    bigint,
  service_id       uuid,
  parish_id        uuid,
  parish_slug      text,
  parish_name      text,
  address_line     text,
  city             text,
  phone            text,
  lat              double precision,
  lng              double precision,
  distance_m       double precision,
  type             public.service_type,
  language         text,
  starts_at        timestamptz,
  ends_at          timestamptz,
  local_date       date,
  local_start      time,
  local_end        time,
  in_progress      boolean,
  note             text,
  service_notes    text,
  source_url       text,
  last_verified_at timestamptz,
  confidence       numeric
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (
    select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g
  )
  select
    so.id, so.service_id, p.id, p.slug, p.name, p.address_line, p.city, p.phone, p.lat, p.lng,
    st_distance(p.location, o.g) as distance_m,
    so.type, so.language, so.starts_at, so.ends_at, so.local_date, so.local_start, so.local_end,
    so.starts_at <= p_now as in_progress,
    so.note, s.notes,
    coalesce(s.source_url, p.source_url),
    coalesce(s.last_verified_at, p.last_verified_at),
    s.confidence
  from service_occurrence so
  join parish p on p.id = so.parish_id
  left join service s on s.id = so.service_id
  cross join origin o
  where so.ends_at > p_now
    and so.starts_at < p_now + least(p_horizon, interval '60 days')
    and (so.service_id is null or s.status = 'live')
    and (p_types is null or so.type = any (p_types))
    and (p_languages is null or so.language = any (p_languages))
    and p.is_active
    and st_dwithin(p.location, o.g, least(p_radius_km, 200) * 1000)
  order by so.starts_at, distance_m
  limit least(greatest(p_limit, 1), 200);
$$;

grant execute on function public.upcoming_services to anon, authenticated;
