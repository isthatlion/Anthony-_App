-- Read-only search functions called by the app via PostgREST RPC.
-- Coordinates arrive as parameters and are never written anywhere.

-- Parishes near a point, nearest first, each with its next matching occurrence.
-- With p_types / p_languages set, only parishes that offer a matching live service are returned.
create or replace function public.nearby_parishes(
  p_lat         double precision,
  p_lng         double precision,
  p_radius_km   double precision        default 25,
  p_types       public.service_type[]   default null,
  p_languages   text[]                  default null,
  p_limit       integer                 default 50,
  p_now         timestamptz             default now()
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
  last_verified_at timestamptz,
  next_type        public.service_type,
  next_starts_at   timestamptz,
  next_ends_at     timestamptz,
  next_language    text,
  next_note        text
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (
    select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g
  )
  select
    p.id, p.slug, p.name, p.address_line, p.city, p.postal_code, p.lat, p.lng,
    st_distance(p.location, o.g) as distance_m,
    p.phone, p.website, p.languages, p.last_verified_at,
    n.type, n.starts_at, n.ends_at, n.language, n.note
  from parish p
  cross join origin o
  left join lateral (
    select so.type, so.starts_at, so.ends_at, so.language, so.note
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
  where p.is_active
    and st_dwithin(p.location, o.g, least(p_radius_km, 200) * 1000)
    and (
      (p_types is null and p_languages is null)
      or exists (
        select 1 from service s
        where s.parish_id = p.id
          and s.status = 'live'
          and (p_types is null or s.type = any (p_types))
          and (p_languages is null or s.language = any (p_languages))
      )
    )
  order by p.location <-> o.g
  limit least(greatest(p_limit, 1), 200);
$$;

-- "What's next near me?": upcoming (or in-progress) occurrences within a radius,
-- soonest first, ties broken by distance.
create or replace function public.upcoming_services(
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
  lat              double precision,
  lng              double precision,
  distance_m       double precision,
  type             public.service_type,
  language         text,
  starts_at        timestamptz,
  ends_at          timestamptz,
  in_progress      boolean,
  note             text,
  service_notes    text,
  source_url       text,
  last_verified_at timestamptz
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (
    select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g
  )
  select
    so.id, so.service_id, p.id, p.slug, p.name, p.address_line, p.city, p.lat, p.lng,
    st_distance(p.location, o.g) as distance_m,
    so.type, so.language, so.starts_at, so.ends_at,
    so.starts_at <= p_now as in_progress,
    so.note, s.notes,
    coalesce(s.source_url, p.source_url),
    coalesce(s.last_verified_at, p.last_verified_at)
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

grant execute on function public.nearby_parishes  to anon, authenticated;
grant execute on function public.upcoming_services to anon, authenticated;
