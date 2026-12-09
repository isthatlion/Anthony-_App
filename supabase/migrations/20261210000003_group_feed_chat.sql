-- Groups: choose whether to appear in the app's Groups tab, and link a group chat.
--
-- in_feed: false keeps a group out of the Groups tab (nearby search) while it stays live: its own
--   page still opens from a shared link, from its events, and from a parish it's connected to.
--   (Hiding it completely is still status = 'retired'.)
-- chat_url: an invitation link to the group's chat (WhatsApp, Telegram, Signal, Discord…). Any
--   approval to join happens in the chat app itself.

alter table public.parish_group
  add column in_feed  boolean not null default true,
  add column chat_url text check (chat_url ~* '^https?://\S+$');

comment on column public.parish_group.in_feed is 'Shown in the app''s Groups tab (nearby search). False: only reachable by link, its events, or its parish''s page.';
comment on column public.parish_group.chat_url is 'Invitation link to the group''s chat (WhatsApp, Telegram, …). Joining may need approval in the chat app.';

create or replace function public.nearby_groups(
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
  distance_m       double precision
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with origin as (select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g)
  select g.id, g.name, g.kind, g.run_by, g.description, g.rrule, g.start_local, g.duration_min, g.schedule_note, g.language,
         g.location_name, g.address, g.city, g.contact_name, g.contact_email, g.contact_phone, g.website, g.last_verified_at,
         p.id, p.slug, p.name, p.address_line, p.city,
         coalesce(g.lat, p.lat), coalesce(g.lng, p.lng), st_distance(coalesce(g.location, p.location), o.g)
  from parish_group g
  left join parish p on p.id = g.parish_id
  cross join origin o
  where g.in_feed
    and coalesce(g.location, p.location) is not null
    and st_dwithin(coalesce(g.location, p.location), o.g, p_radius_km * 1000)
    and (p_kinds is null or g.kind = any (p_kinds))
  order by st_distance(coalesce(g.location, p.location), o.g), g.name
  limit least(greatest(p_limit, 1), 200);
$$;

