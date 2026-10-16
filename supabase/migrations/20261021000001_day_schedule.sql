-- day_schedule: what's happening near a point on given dates (e.g. Christmas Eve, Holy Week),
-- including what's special that day and what's cancelled. Powers the Holy Days view.
--
-- row_kind:
--   service   — an actual occurrence (regular or special); exceptions already applied
--   planned   — a special time entered for a date beyond the 60-day occurrence window
--   cancelled — a cancellation on these dates (one service, or the whole parish)
create function public.day_schedule(
  p_lat       double precision,
  p_lng       double precision,
  p_from      date,
  p_to        date,
  p_radius_km double precision        default 25,
  p_types     public.service_type[]   default null,
  p_limit     integer                 default 200
)
returns table (
  row_kind           text,
  occurrence_id      bigint,
  parish_id          uuid,
  parish_slug        text,
  parish_name        text,
  address_line       text,
  city               text,
  phone              text,
  website            text,
  lat                double precision,
  lng                double precision,
  distance_m         double precision,
  type               public.service_type,
  rite               public.rite,
  form               public.liturgical_form,
  language           text,
  local_date         date,
  local_start        time,
  local_end          time,
  starts_at          timestamptz,
  ends_at            timestamptz,
  is_special         boolean,
  special_kind       public.exception_kind,
  reason             text,
  occasion           public.occasion,
  source_url         text,
  source_type        public.source_type,
  source_date        date,
  last_verified_at   timestamptz,
  verification_state text
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (
    select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g
  ),
  near as (
    select p.*, st_distance(p.location, o.g) as dist
    from parish p cross join origin o
    where p.is_active and st_dwithin(p.location, o.g, least(p_radius_km, 200) * 1000)
  ),
  -- Occurrences exist for yesterday through ~60 days ahead (see workers/ingest).
  materialized_until as (
    select coalesce(max(local_date), current_date) as d from service_occurrence
  ),
  rows as (
    select
      'service'::text as row_kind, so.id as occurrence_id, n.id as parish_id, n.slug, n.name, n.address_line, n.city,
      n.phone, n.website, n.lat, n.lng, n.dist,
      so.type, coalesce(s.rite, n.rite) as rite, s.form, so.language, so.local_date, so.local_start, so.local_end,
      so.starts_at, so.ends_at,
      (so.exception_id is not null or ss.occasion is not null) as is_special,
      e.kind as special_kind,
      coalesce(e.reason, so.note, ss.name) as reason,
      coalesce(e.occasion, ss.occasion) as occasion,
      coalesce(e.source_url, s.source_url, n.source_url) as source_url,
      coalesce(e.source_type, s.source_type) as source_type,
      coalesce(e.source_date, s.source_date) as source_date,
      coalesce(e.last_verified_at, s.last_verified_at, n.last_verified_at) as verified
    from service_occurrence so
    join near n on n.id = so.parish_id
    left join service s on s.id = so.service_id
    left join schedule_season ss on ss.id = s.season_id
    left join schedule_exception e on e.id = so.exception_id
    where so.local_date between p_from and p_to
      and (so.service_id is null or s.status = 'live')
      and (p_types is null or so.type = any (p_types))

    union all

    -- Special times entered for dates the occurrence table doesn't reach yet.
    select
      'planned', null, n.id, n.slug, n.name, n.address_line, n.city, n.phone, n.website, n.lat, n.lng, n.dist,
      coalesce(e.service_type, s.type), coalesce(s.rite, n.rite), s.form, coalesce(e.language, s.language),
      greatest(e.start_date, p_from), e.start_local,
      (e.start_local + make_interval(mins => coalesce(e.duration_min, s.duration_min, 60)))::time,
      null, null, true, e.kind, e.reason, e.occasion,
      coalesce(e.source_url, n.source_url), e.source_type, e.source_date,
      coalesce(e.last_verified_at, n.last_verified_at)
    from schedule_exception e
    join near n on n.id = e.parish_id
    left join service s on s.id = e.service_id
    cross join materialized_until mu
    where e.kind in ('ADDED', 'REPLACED')
      and e.start_date <= p_to and e.end_date >= p_from
      and greatest(e.start_date, p_from) > mu.d
      and (p_types is null or coalesce(e.service_type, s.type) = any (p_types))

    union all

    select
      'cancelled', null, n.id, n.slug, n.name, n.address_line, n.city, n.phone, n.website, n.lat, n.lng, n.dist,
      s.type, coalesce(s.rite, n.rite), s.form, s.language,
      greatest(e.start_date, p_from), s.start_local, null, null, null, true, e.kind,
      e.reason, e.occasion, coalesce(e.source_url, n.source_url), e.source_type, e.source_date,
      coalesce(e.last_verified_at, n.last_verified_at)
    from schedule_exception e
    join near n on n.id = e.parish_id
    left join service s on s.id = e.service_id
    where e.kind = 'CANCELLED'
      and e.start_date <= p_to and e.end_date >= p_from
      and (p_types is null or s.type is null or s.type = any (p_types))
  )
  select
    r.row_kind, r.occurrence_id, r.parish_id, r.slug, r.name, r.address_line, r.city, r.phone, r.website,
    r.lat, r.lng, r.dist, r.type, r.rite, r.form, r.language, r.local_date, r.local_start, r.local_end,
    r.starts_at, r.ends_at, r.is_special, r.special_kind, r.reason, r.occasion,
    r.source_url, r.source_type, r.source_date, r.verified, verification_state(r.verified)
  from rows r
  order by r.local_date, r.local_start nulls first, r.dist
  limit least(greatest(p_limit, 1), 500);
$$;

grant execute on function public.day_schedule to anon, authenticated;
