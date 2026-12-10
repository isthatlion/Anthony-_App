-- A group can have several types (e.g. Young adults + Bible study) and appears under each filter.
--
-- kinds: every type, the main one first. kind stays as the main type (= kinds[1]) so everything that
--   reads one type keeps working, including app versions already on phones. A trigger keeps the two
--   in step: a save that sets only kind (an older admin site or app) moves that type to the front.
-- nearby_groups: the type filter matches any of a group's types, and it returns kinds as well.

alter table public.parish_group
  add column kinds public.activity_kind[] not null default '{}';

update public.parish_group set kinds = array[kind];

create function public.group_kinds_sync() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.kind is distinct from old.kind and new.kinds = old.kinds then
    -- Only kind changed: it becomes the main type, the others stay.
    new.kinds := array[new.kind] || array_remove(old.kinds, new.kind);
  elsif cardinality(new.kinds) = 0 then
    new.kinds := array[new.kind];
  end if;
  -- No repeats, order kept.
  new.kinds := array(select k from unnest(new.kinds) with ordinality u(k, n) group by k order by min(n));
  new.kind := new.kinds[1];
  return new;
end;
$$;

create trigger group_kinds_sync before insert or update on public.parish_group
  for each row execute function public.group_kinds_sync();

alter table public.parish_group
  add constraint group_kinds_count check (cardinality(kinds) between 1 and 5);

create index parish_group_kinds_idx on public.parish_group using gin (kinds) where status = 'live';

comment on column public.parish_group.kinds is 'Every type of the group, main first (kind = kinds[1]). 1 to 5.';

drop function public.nearby_groups(double precision, double precision, double precision, public.activity_kind[], integer);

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
  run_by           text,
  description      text,
  rrule            text,
  start_local      time,
  duration_min     integer,
  schedule_note    text,
  language         text,
  location_name    text,
  address          text,
  city             text,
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
  distance_m       double precision,
  kinds            public.activity_kind[]
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g)
  select g.id, g.name, g.kind, g.run_by, g.description, g.rrule, g.start_local, g.duration_min, g.schedule_note, g.language,
         g.location_name, g.address, g.city, g.contact_name, g.contact_email, g.contact_phone, g.website, g.last_verified_at,
         p.id, p.slug, p.name, p.address_line, p.city,
         coalesce(g.lat, p.lat), coalesce(g.lng, p.lng), st_distance(coalesce(g.location, p.location), o.g),
         g.kinds
  from parish_group g
  left join parish p on p.id = g.parish_id
  cross join origin o
  where g.in_feed
    and coalesce(g.location, p.location) is not null
    and st_dwithin(coalesce(g.location, p.location), o.g, p_radius_km * 1000)
    and (p_kinds is null or g.kinds && p_kinds)
  order by st_distance(coalesce(g.location, p.location), o.g), g.name
  limit least(greatest(p_limit, 1), 200);
$$;

grant execute on function public.nearby_groups to anon, authenticated;
