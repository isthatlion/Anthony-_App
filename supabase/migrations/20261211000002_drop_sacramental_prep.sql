-- "Sacrament preparation" is no longer a group or event type.
--
-- Postgres can't remove a value from an enum, so activity_kind keeps 'sacramental_prep', but nothing
-- may use it: groups and events that did move to 'other' (a group that has other types just drops it;
-- the kinds trigger removes the repeat), and checks stop it coming back.

update public.parish_group
  set kinds = array_replace(kinds, 'sacramental_prep'::public.activity_kind, 'other'::public.activity_kind)
  where 'sacramental_prep' = any (kinds);

update public.parish_group
  set kinds = array_remove(kinds, 'other'::public.activity_kind)
  where 'other' = any (kinds) and cardinality(kinds) > 1;

update public.parish_event set kind = 'other' where kind = 'sacramental_prep';

alter table public.parish_group
  add constraint group_kinds_no_sacramental_prep check (not ('sacramental_prep' = any (kinds)));

alter table public.parish_event
  add constraint event_kind_no_sacramental_prep check (kind <> 'sacramental_prep');
