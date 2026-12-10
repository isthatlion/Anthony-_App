-- Groups can upload their own logo, shown in place of their type's standard symbol.
--
-- group-logos bucket: public to read (the app shows logos to everyone, signed in or not). Files sit
--   in a folder named after the group (<group id>/<file>), and only someone who can edit that group
--   (its organizers, its parish's managers, admins) may add, replace or delete them. The admin site
--   crops and shrinks images before upload; the bucket also caps size and type.
-- parish_group.logo_path: the current logo's path in the bucket, or null for the standard symbol.
-- nearby_groups returns logo_path too.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-logos', 'group-logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- The group a logo file belongs to (its folder), or null if the folder is not a group id.
create function public.group_logo_owner(p_name text) returns uuid
language plpgsql immutable
as $$
begin
  return (storage.foldername(p_name))[1]::uuid;
exception when others then
  return null;
end;
$$;

-- Anyone can fetch a logo by its public address (the bucket is public); listing and the
-- delete/replace calls also need this read rule for the group's editors.
create policy "group_logos_select" on storage.objects for select to authenticated
  using (bucket_id = 'group-logos' and public.can_edit_group(public.group_logo_owner(name)));

create policy "group_logos_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'group-logos' and public.can_edit_group(public.group_logo_owner(name)));

create policy "group_logos_update" on storage.objects for update to authenticated
  using (bucket_id = 'group-logos' and public.can_edit_group(public.group_logo_owner(name)))
  with check (bucket_id = 'group-logos' and public.can_edit_group(public.group_logo_owner(name)));

create policy "group_logos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'group-logos' and public.can_edit_group(public.group_logo_owner(name)));

alter table public.parish_group
  add column logo_path text check (logo_path is null or (logo_path like id::text || '/%' and length(logo_path) <= 200));

comment on column public.parish_group.logo_path is 'The group''s own logo in the group-logos bucket (<group id>/<file>), shown instead of its type''s symbol. Null: the symbol.';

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
  kinds            public.activity_kind[],
  logo_path        text
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g)
  select g.id, g.name, g.kind, g.run_by, g.description, g.rrule, g.start_local, g.duration_min, g.schedule_note, g.language,
         g.location_name, g.address, g.city, g.contact_name, g.contact_email, g.contact_phone, g.website, g.last_verified_at,
         p.id, p.slug, p.name, p.address_line, p.city,
         coalesce(g.lat, p.lat), coalesce(g.lng, p.lng), st_distance(coalesce(g.location, p.location), o.g),
         g.kinds, g.logo_path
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
