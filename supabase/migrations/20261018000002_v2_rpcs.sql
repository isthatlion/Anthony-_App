-- Search RPCs v2: rite/form filters, "times not entered yet" status, and provenance /
-- verification fields for trust badges.

drop function public.nearby_parishes(double precision, double precision, double precision,
  public.service_type[], text[], integer, timestamptz, boolean);
drop function public.upcoming_services(double precision, double precision, double precision,
  public.service_type[], text[], integer, timestamptz, interval);

-- match_status:
--   scheduled   — upcoming occurrences match the filters
--   unscheduled — a matching live service exists but has no fixed time ("by appointment")
--   unlisted    — the parish has times entered, but none match (e.g. no confession published)
--   not_entered — no times entered for this parish yet (says nothing about the parish itself)
create function public.nearby_parishes(
  p_lat              double precision,
  p_lng              double precision,
  p_radius_km        double precision        default 25,
  p_types            public.service_type[]   default null,
  p_languages        text[]                  default null,
  p_limit            integer                 default 50,
  p_now              timestamptz             default now(),
  p_include_unlisted boolean                 default false,
  p_rites            public.rite[]           default null,
  p_forms            public.liturgical_form[] default null
)
returns table (
  id                 uuid,
  slug               text,
  name               text,
  kind               public.parish_kind,
  rite               public.rite,
  address_line       text,
  city               text,
  postal_code        text,
  lat                double precision,
  lng                double precision,
  distance_m         double precision,
  phone              text,
  website            text,
  languages          text[],
  notes              text,
  last_verified_at   timestamptz,
  verification_state text,
  match_status       text,
  match_notes        text,
  next_type          public.service_type,
  next_starts_at     timestamptz,
  next_ends_at       timestamptz,
  next_language      text,
  next_note          text,
  next_local_date    date,
  next_local_start   time,
  next_local_end     time,
  next_rite          public.rite,
  next_form          public.liturgical_form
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
      n.local_date as n_ldate, n.local_start as n_lstart, n.local_end as n_lend, n.eff_rite as n_rite, n.form as n_form,
      m.has_service, m.untimed_notes, a.any_service
    from parish p
    cross join origin o
    left join lateral (
      select so.type, so.starts_at, so.ends_at, so.language, so.note, so.local_date, so.local_start, so.local_end,
             coalesce(s.rite, p.rite) as eff_rite, s.form
      from service_occurrence so
      left join service s on s.id = so.service_id
      where so.parish_id = p.id
        and so.ends_at > p_now
        and (so.service_id is null or s.status = 'live')
        and (p_types is null or so.type = any (p_types))
        and (p_languages is null or so.language = any (p_languages))
        and (p_rites is null or coalesce(s.rite, p.rite) = any (p_rites))
        and (p_forms is null or s.form = any (p_forms))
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
        and (p_rites is null or coalesce(s.rite, p.rite) = any (p_rites))
        and (p_forms is null or s.form = any (p_forms))
    ) m on true
    left join lateral (
      select exists (select 1 from service s where s.parish_id = p.id and s.status = 'live') as any_service
    ) a on true
    where p.is_active
      and st_dwithin(p.location, o.g, least(p_radius_km, 200) * 1000)
  )
  select
    c.id, c.slug, c.name, c.kind, c.rite, c.address_line, c.city, c.postal_code, c.lat, c.lng, c.dist,
    c.phone, c.website, c.languages, c.notes, c.last_verified_at, verification_state(c.last_verified_at, p_now),
    case when c.n_starts is not null then 'scheduled'
         when c.has_service then 'unscheduled'
         when not c.any_service then 'not_entered'
         else 'unlisted' end,
    c.untimed_notes,
    c.n_type, c.n_starts, c.n_ends, c.n_lang, c.n_note, c.n_ldate, c.n_lstart, c.n_lend, c.n_rite, c.n_form
  from candidates c
  where p_include_unlisted
     or (p_types is null and p_languages is null and p_rites is null and p_forms is null)
     or c.has_service
     or c.n_starts is not null
  order by c.knn
  limit least(greatest(p_limit, 1), 200);
$$;

create function public.upcoming_services(
  p_lat         double precision,
  p_lng         double precision,
  p_radius_km   double precision          default 15,
  p_types       public.service_type[]     default null,
  p_languages   text[]                    default null,
  p_limit       integer                   default 30,
  p_now         timestamptz               default now(),
  p_horizon     interval                  default '14 days',
  p_rites       public.rite[]             default null,
  p_forms       public.liturgical_form[]  default null
)
returns table (
  occurrence_id      bigint,
  service_id         uuid,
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
  starts_at          timestamptz,
  ends_at            timestamptz,
  local_date         date,
  local_start        time,
  local_end          time,
  in_progress        boolean,
  note               text,
  service_notes      text,
  source_url         text,
  source_type        public.source_type,
  source_date        date,
  last_verified_at   timestamptz,
  verification_state text,
  confidence         numeric
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (
    select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g
  )
  select
    so.id, so.service_id, p.id, p.slug, p.name, p.address_line, p.city, p.phone, p.website, p.lat, p.lng,
    st_distance(p.location, o.g) as distance_m,
    so.type, coalesce(s.rite, p.rite), s.form, so.language, so.starts_at, so.ends_at,
    so.local_date, so.local_start, so.local_end,
    so.starts_at <= p_now as in_progress,
    so.note, s.notes,
    coalesce(e.source_url, s.source_url, p.source_url),
    coalesce(e.source_type, s.source_type),
    coalesce(e.source_date, s.source_date),
    coalesce(e.last_verified_at, s.last_verified_at, p.last_verified_at),
    verification_state(coalesce(e.last_verified_at, s.last_verified_at, p.last_verified_at), p_now),
    s.confidence
  from service_occurrence so
  join parish p on p.id = so.parish_id
  left join service s on s.id = so.service_id
  left join schedule_exception e on e.id = so.exception_id
  cross join origin o
  where so.ends_at > p_now
    and so.starts_at < p_now + least(p_horizon, interval '60 days')
    and (so.service_id is null or s.status = 'live')
    and (p_types is null or so.type = any (p_types))
    and (p_languages is null or so.language = any (p_languages))
    and (p_rites is null or coalesce(s.rite, p.rite) = any (p_rites))
    and (p_forms is null or s.form = any (p_forms))
    and p.is_active
    and st_dwithin(p.location, o.g, least(p_radius_km, 200) * 1000)
  order by so.starts_at, distance_m
  limit least(greatest(p_limit, 1), 200);
$$;

grant execute on function public.nearby_parishes to anon, authenticated;
grant execute on function public.upcoming_services to anon, authenticated;
