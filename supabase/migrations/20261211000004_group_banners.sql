-- Groups can upload a banner: a wide picture across the top of their page in the app.
-- Stored like logos, in the group's folder in the group-logos bucket, under the same rules
-- (only the group's editors can add, replace or delete it). Shown on the group page only.

alter table public.parish_group
  add column banner_path text check (banner_path is null or (banner_path like id::text || '/%' and length(banner_path) <= 200));

comment on column public.parish_group.banner_path is 'The group''s banner in the group-logos bucket (<group id>/<file>), 3:1, shown across the top of its page. Null: none.';
