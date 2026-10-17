-- Times linked to a Mass: "Monday to Friday, following the 12:10 PM Mass", "30 minutes before
-- each Mass". A linked service points at its Mass; its clock time is worked out here and kept
-- in step when the Mass changes, so the occurrence generator and every query work unchanged.
--
-- Decided 2026-10-16: a weekday Mass is taken to last 30 minutes, a Saturday-evening vigil or
-- Sunday Mass 60. "After" with no stated end: adoration 60 min, confession 30, Rosary 20.
-- "Before" with no stated lead: 30 minutes, ending when Mass begins.

alter table public.service
  add column anchor_service_id uuid references public.service(id) on delete set null,
  add column anchor_relation   text check (anchor_relation in ('before', 'after')),
  -- "before": minutes before Mass (default 30). "after": extra gap after Mass ends (default 0).
  add column anchor_offset_min integer check (anchor_offset_min between 0 and 600),
  -- A stated end, e.g. "adoration after Mass until 4 pm".
  add column end_local         time,
  add constraint service_anchor_pair check ((anchor_service_id is null) = (anchor_relation is null));

create index service_anchor_idx on public.service (anchor_service_id) where anchor_service_id is not null;

comment on column public.service.anchor_service_id is
  'The Mass this time follows or precedes. start_local and duration_min are then computed (see link_to_mass).';

-- How long the anchor Mass is taken to last, given the days the linked time happens on.
create function public.assumed_mass_minutes(p_mass public.service, p_rrule text)
returns integer language sql immutable as $$
  select case
    when p_mass.is_vigil then 60
    when coalesce(p_rrule, p_mass.rrule) ~ 'BYDAY=[^;]*SU' then 60
    when coalesce(p_rrule, p_mass.rrule) ~ 'BYDAY=[^;]*SA' and p_mass.start_local >= time '15:00' then 60
    else 30
  end;
$$;

create function public.link_to_mass() returns trigger
language plpgsql as $$
declare
  m public.service;
  start_t time;
  minutes integer;
begin
  if new.anchor_service_id is null then
    return new;
  end if;
  select * into m from public.service where id = new.anchor_service_id;
  if m.id is null or m.start_local is null then
    return new;  -- Mass gone or untimed: keep the last worked-out time.
  end if;
  if m.parish_id <> new.parish_id then
    raise exception 'A time can only be linked to a Mass at the same parish' using errcode = '22023';
  end if;
  if m.anchor_service_id is not null then
    raise exception 'A time can''t be linked to another linked time' using errcode = '22023';
  end if;

  new.rrule := coalesce(new.rrule, m.rrule);
  if new.anchor_relation = 'after' then
    start_t := m.start_local + make_interval(mins => assumed_mass_minutes(m, new.rrule) + coalesce(new.anchor_offset_min, 0));
    minutes := case new.type when 'ADORATION' then 60 when 'ROSARY' then 20 else 30 end;
  else
    start_t := m.start_local - make_interval(mins => coalesce(new.anchor_offset_min, 30));
    minutes := coalesce(new.anchor_offset_min, 30);
  end if;
  if new.end_local is not null and new.end_local > start_t then
    minutes := (extract(epoch from new.end_local - start_t) / 60)::integer;
  end if;
  new.start_local := start_t;
  new.duration_min := greatest(minutes, 5);
  return new;
end $$;

create trigger service_link_to_mass before insert or update on public.service
  for each row execute function public.link_to_mass();

-- When a Mass moves, re-work-out the times linked to it.
create function public.relink_after_mass_change() returns trigger
language plpgsql as $$
begin
  update public.service set updated_at = now() where anchor_service_id = new.id;
  return null;
end $$;

create trigger service_relink after update of start_local, rrule, is_vigil on public.service
  for each row when (pg_trigger_depth() < 2) execute function public.relink_after_mass_change();

-- Return which Mass a time is linked to, so the app can say "after the 12:10 PM Mass".
drop function public.upcoming_services(double precision, double precision, double precision, public.service_type[], text[], integer, timestamptz, interval, public.rite[], public.liturgical_form[]);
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
  confidence         numeric,
  linked_relation    text,
  linked_mass_start  time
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
    s.confidence,
    s.anchor_relation,
    a.start_local
  from service_occurrence so
  join parish p on p.id = so.parish_id
  left join service s on s.id = so.service_id
  left join service a on a.id = s.anchor_service_id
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

drop function public.day_schedule(double precision, double precision, date, date, double precision, public.service_type[], integer);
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
  verification_state text,
  linked_relation    text,
  linked_mass_start  time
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
      coalesce(e.last_verified_at, s.last_verified_at, n.last_verified_at) as verified,
      s.anchor_relation as linked_relation, a.start_local as linked_mass_start
    from service_occurrence so
    join near n on n.id = so.parish_id
    left join service s on s.id = so.service_id
    left join service a on a.id = s.anchor_service_id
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
      coalesce(e.last_verified_at, n.last_verified_at), null::text, null::time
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
      coalesce(e.last_verified_at, n.last_verified_at), null::text, null::time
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
    r.source_url, r.source_type, r.source_date, r.verified, verification_state(r.verified),
    r.linked_relation, r.linked_mass_start
  from rows r
  order by r.local_date, r.local_start nulls first, r.dist
  limit least(greatest(p_limit, 1), 500);
$$;

grant execute on function public.upcoming_services to anon, authenticated;
grant execute on function public.day_schedule to anon, authenticated;
