-- v2 data model: where each parish's times come from, how and when they were verified,
-- rites and forms, occasions, seasons that replace the regular schedule, and settings.
-- Data entry stays manual; these tables make the manual checking routine fast and visible.

-- Enums ----------------------------------------------------------------------
create type public.source_type as enum
  ('bulletin', 'website', 'parish_dashboard', 'user_report', 'manual', 'diocesan_directory');
create type public.rite as enum
  ('ROMAN', 'BYZANTINE', 'MARONITE', 'CHALDEAN', 'SYRO_MALABAR', 'SYRO_MALANKARA', 'ARMENIAN', 'COPTIC', 'OTHER');
-- Only meaningful for the Roman rite: Ordinary Form or Traditional Latin Mass.
create type public.liturgical_form as enum ('ORDINARY', 'EXTRAORDINARY');
create type public.occasion as enum
  ('HOLY_WEEK', 'TRIDUUM', 'EASTER', 'CHRISTMAS', 'HOLY_DAY', 'ASH_WEDNESDAY', 'SUMMER', 'OTHER');
create type public.parish_kind as enum ('parish', 'mission', 'community', 'chaplaincy', 'shrine');
create type public.source_kind as enum
  ('bulletin_pdf', 'bulletin_listing', 'website_schedule', 'website', 'diocesan_directory', 'social');

-- Dioceses and eparchies -------------------------------------------------------
alter table public.diocese
  add column kind text not null default 'diocese'
    check (kind in ('archdiocese', 'diocese', 'eparchy', 'archeparchy', 'exarchate', 'ordinariate')),
  add column rite public.rite not null default 'ROMAN';

-- Parishes -----------------------------------------------------------------------
alter table public.parish
  add column directory_ref     text unique,          -- e.g. 'archtoronto:00100000006'
  add column kind              public.parish_kind not null default 'parish',
  add column rite              public.rite not null default 'ROMAN',
  add column region            text,
  add column zone              text,
  add column location_verified boolean not null default false,
  -- The diocesan directory's own list of Mass times, kept as a reference for whoever
  -- enters times by hand. Never shown in the app and never treated as verified.
  add column directory_masstimes text;

-- Services: provenance, rite/form, season ---------------------------------------
create table public.schedule_season (
  id               uuid primary key default gen_random_uuid(),
  parish_id        uuid not null references public.parish (id) on delete cascade,
  name             text not null,                       -- "Summer schedule", "Holy Week"
  occasion         public.occasion,
  start_date       date not null,
  end_date         date not null,
  -- When true, regular services (no season) of the replaced types don't happen during the season.
  replaces_regular boolean not null default true,
  replaced_types   public.service_type[],               -- null = all types
  notes            text,
  source_url       text,
  source_type      public.source_type not null default 'manual',
  source_date      date,
  last_verified_at timestamptz,
  created_at       timestamptz not null default now(),
  constraint season_range check (end_date >= start_date)
);
create index schedule_season_parish_idx on public.schedule_season (parish_id, end_date);

alter table public.service
  add column source_type public.source_type not null default 'manual',
  add column source_date date,
  add column rite        public.rite,                    -- null = the parish's rite
  add column form        public.liturgical_form,
  add column season_id   uuid references public.schedule_season (id) on delete cascade,
  add constraint service_form_roman check (form is null or rite is null or rite = 'ROMAN');

alter table public.schedule_exception
  add column source_type      public.source_type not null default 'manual',
  add column source_date      date,
  add column last_verified_at timestamptz,
  add column occasion         public.occasion;

-- Where to check each parish ---------------------------------------------------------
create table public.parish_source (
  id              uuid primary key default gen_random_uuid(),
  parish_id       uuid not null references public.parish (id) on delete cascade,
  kind            public.source_kind not null,
  url             text,
  -- For bulletins published at predictable addresses, e.g.
  -- 'https://holynameto.archtoronto.org/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf' (the Sunday's date).
  url_pattern     text,
  label           text,
  is_primary      boolean not null default false,
  confirmed       boolean not null default false,       -- someone has opened it and it works
  notes           text,
  last_checked_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint parish_source_has_target check (url is not null or url_pattern is not null)
);
create index parish_source_parish_idx on public.parish_source (parish_id);
create trigger parish_source_touch before update on public.parish_source
  for each row execute function public.touch_updated_at();

-- Every check of a parish, by whom and against what -------------------------------------
create table public.verification (
  id          bigint generated always as identity primary key,
  parish_id   uuid not null references public.parish (id) on delete cascade,
  verified_at timestamptz not null default now(),
  verified_by uuid references auth.users (id) on delete set null,
  source_type public.source_type not null,
  source_url  text,
  source_date date,
  outcome     text not null check (outcome in ('unchanged', 'updated', 'unreachable')),
  notes       text
);
create index verification_parish_idx on public.verification (parish_id, verified_at desc);

-- A successful check moves the parish's last_verified_at forward.
create function public.apply_verification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.outcome <> 'unreachable' then
    update parish set last_verified_at = greatest(coalesce(last_verified_at, new.verified_at), new.verified_at)
    where id = new.parish_id;
  end if;
  return new;
end $$;
create trigger verification_apply after insert on public.verification
  for each row execute function public.apply_verification();

-- Settings ------------------------------------------------------------------------------
create table public.app_setting (
  key   text primary key,
  value jsonb not null,
  notes text
);
insert into public.app_setting (key, value, notes) values
  ('fresh_days', '14', 'Verified within this many days shows as "Verified this week/last week".'),
  ('stale_after_days', '28', 'Not verified for longer than this shows as "Unverified" (decided 2026-10-15: 4 weeks).');

create function public.setting_int(p_key text, p_default integer) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::integer from app_setting where key = p_key), p_default);
$$;

-- 'fresh' | 'ok' | 'stale' | 'never'. Single source of truth for trust badges.
create function public.verification_state(p_verified_at timestamptz, p_now timestamptz default now())
returns text language sql stable set search_path = public as $$
  select case
    when p_verified_at is null then 'never'
    when p_now - p_verified_at <= make_interval(days => setting_int('fresh_days', 14)) then 'fresh'
    when p_now - p_verified_at <= make_interval(days => setting_int('stale_after_days', 28)) then 'ok'
    else 'stale'
  end;
$$;

-- Row-level security ---------------------------------------------------------------------
alter table public.schedule_season enable row level security;
alter table public.parish_source   enable row level security;
alter table public.verification    enable row level security;
alter table public.app_setting     enable row level security;

create policy season_read   on public.schedule_season for select to anon, authenticated using (true);
create policy source_read   on public.parish_source   for select to anon, authenticated using (true);
create policy setting_read  on public.app_setting     for select to anon, authenticated using (true);
create policy season_admin  on public.schedule_season for all to authenticated using (is_admin()) with check (is_admin());
create policy source_admin  on public.parish_source   for all to authenticated using (is_admin()) with check (is_admin());
create policy verify_admin  on public.verification    for all to authenticated using (is_admin()) with check (is_admin());
create policy setting_admin on public.app_setting     for all to authenticated using (is_admin()) with check (is_admin());
-- verification: no public access (it records who checked).

-- Coverage report (admin) ----------------------------------------------------------------
create view public.coverage_report with (security_invoker = true) as
select
  d.id as diocese_id, d.name as diocese_name, d.rite as diocese_rite,
  count(p.id) filter (where p.is_active) as parishes,
  count(p.id) filter (where p.is_active and exists (select 1 from service s where s.parish_id = p.id and s.status = 'live')) as with_times,
  count(p.id) filter (where p.is_active and exists (select 1 from parish_source ps where ps.parish_id = p.id and ps.confirmed)) as with_confirmed_source,
  count(p.id) filter (where p.is_active and p.last_verified_at > now() - interval '7 days') as verified_7d,
  count(p.id) filter (where p.is_active and p.last_verified_at > now() - interval '30 days') as verified_30d,
  count(p.id) filter (where p.is_active and verification_state(p.last_verified_at) in ('stale', 'never')) as unverified,
  count(p.id) filter (where p.is_active and not p.location_verified) as pin_unchecked
from diocese d
left join parish p on p.diocese_id = d.id
group by d.id;
grant select on public.coverage_report to authenticated;
revoke all on public.coverage_report from anon;

-- Admin overview gains kind, rite and verification state.
drop view public.admin_parish_overview;
create view public.admin_parish_overview with (security_invoker = true) as
select
  p.id, p.slug, p.name, p.city, p.province, p.is_active, p.phone, p.updated_at, p.kind, p.rite,
  p.last_verified_at, verification_state(p.last_verified_at) as verification_state, p.location_verified,
  d.name as diocese_name, d.slug as diocese_slug,
  count(s.id) filter (where s.status = 'live') as live_services,
  count(s.id) filter (where s.status = 'live' and s.type = 'CONFESSION') as confession_services,
  least(min(s.last_verified_at) filter (where s.status = 'live'), p.last_verified_at) as oldest_verified_at
from parish p
join diocese d on d.id = p.diocese_id
left join service s on s.parish_id = p.id
group by p.id, d.id;
grant select on public.admin_parish_overview to authenticated;
revoke all on public.admin_parish_overview from anon;
