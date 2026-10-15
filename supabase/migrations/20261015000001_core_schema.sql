-- Core schema: dioceses, parishes, recurring services, exceptions, and the
-- materialised occurrence table that the app queries.

create extension if not exists postgis with schema extensions;

create type public.service_type as enum ('MASS', 'CONFESSION', 'ADORATION', 'ROSARY', 'OTHER');
create type public.exception_kind as enum ('CANCELLED', 'REPLACED', 'ADDED');
-- live: shown in the app. pending: awaiting review (ingestion). retired: kept for history.
create type public.record_status as enum ('live', 'pending', 'retired');

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
create table public.diocese (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name          text not null,
  timezone      text not null,
  directory_url text,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
create table public.parish (
  id               uuid primary key default gen_random_uuid(),
  diocese_id       uuid not null references public.diocese (id),
  slug             text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name             text not null,
  address_line     text not null,
  city             text not null,
  province         text not null,
  postal_code      text,
  country          text not null default 'CA',
  location         extensions.geography(point, 4326) not null,
  lat              double precision generated always as (extensions.st_y(location::extensions.geometry)) stored,
  lng              double precision generated always as (extensions.st_x(location::extensions.geometry)) stored,
  phone            text,
  website          text,
  email            text,
  timezone         text not null,
  languages        text[] not null default '{}',  -- BCP-47 codes, e.g. {en,pl}
  notes            text,
  is_active        boolean not null default true,
  source_url       text,
  last_verified_at timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index parish_location_gix on public.parish using gist (location);
create index parish_diocese_idx on public.parish (diocese_id);
create trigger parish_touch before update on public.parish
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
create table public.service (
  id               uuid primary key default gen_random_uuid(),
  parish_id        uuid not null references public.parish (id) on delete cascade,
  type             public.service_type not null,
  -- RRULE body in parish-local time, without DTSTART (e.g. 'FREQ=WEEKLY;BYDAY=SA').
  -- NULL = no fixed time ("by appointment"); shown on the parish page, never in "Up next".
  rrule            text,
  start_local      time,
  duration_min     integer not null default 60 check (duration_min between 1 and 1440),
  language         text,
  notes            text,
  is_vigil         boolean not null default false,
  by_appointment   boolean not null default false,
  valid_from       date,
  valid_until      date,
  source_url       text,
  source_snippet   text,
  last_verified_at timestamptz,
  confidence       numeric(3, 2) check (confidence between 0 and 1),
  status           public.record_status not null default 'live',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint service_has_time check (rrule is null or start_local is not null),
  constraint service_has_schedule check (rrule is not null or by_appointment or notes is not null),
  constraint service_valid_range check (valid_until is null or valid_from is null or valid_until >= valid_from)
);
create index service_parish_idx on public.service (parish_id) where status = 'live';
create trigger service_touch before update on public.service
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
create table public.schedule_exception (
  id           uuid primary key default gen_random_uuid(),
  parish_id    uuid not null references public.parish (id) on delete cascade,
  service_id   uuid references public.service (id) on delete cascade,  -- NULL = whole parish
  kind         public.exception_kind not null,
  start_date   date not null,
  end_date     date not null,
  start_local  time,
  duration_min integer check (duration_min between 1 and 1440),
  service_type public.service_type,
  language     text,
  reason       text,
  source_url   text,
  created_at   timestamptz not null default now(),
  constraint exception_range check (end_date >= start_date),
  constraint exception_replaced check (kind <> 'REPLACED' or (service_id is not null and start_local is not null)),
  constraint exception_added check (kind <> 'ADDED' or (start_local is not null and (service_id is not null or service_type is not null)))
);
create index schedule_exception_parish_idx on public.schedule_exception (parish_id, end_date);

-- ---------------------------------------------------------------------------
-- Generated by the worker (`npm run occurrences`) from service + schedule_exception
-- for a rolling window. Never edited by hand.
create table public.service_occurrence (
  id           bigint generated always as identity primary key,
  parish_id    uuid not null references public.parish (id) on delete cascade,
  service_id   uuid references public.service (id) on delete cascade,
  exception_id uuid references public.schedule_exception (id) on delete cascade,
  type         public.service_type not null,
  language     text,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  local_date   date not null,
  note         text,
  generated_at timestamptz not null default now(),
  constraint occurrence_range check (ends_at > starts_at)
);
create index service_occurrence_type_time_idx on public.service_occurrence (type, ends_at);
create index service_occurrence_parish_time_idx on public.service_occurrence (parish_id, ends_at);

-- ---------------------------------------------------------------------------
-- User-submitted fixes (Phase 4 adds the submit RPC and moderation UI).
create type public.report_status as enum ('new', 'accepted', 'rejected', 'duplicate');

create table public.correction_report (
  id             uuid primary key default gen_random_uuid(),
  parish_id      uuid not null references public.parish (id) on delete cascade,
  service_id     uuid references public.service (id) on delete set null,
  message        text not null check (length(message) between 1 and 2000),
  proposed       jsonb,
  contact_email  text check (contact_email is null or contact_email ~ '^[^@\s]+@[^@\s]+$'),
  status         public.report_status not null default 'new',
  moderator_note text,
  created_at     timestamptz not null default now(),
  reviewed_at    timestamptz
);
create index correction_report_status_idx on public.correction_report (status, created_at);

-- ---------------------------------------------------------------------------
-- Row-level security: the public app may only read live data.
alter table public.diocese            enable row level security;
alter table public.parish             enable row level security;
alter table public.service            enable row level security;
alter table public.schedule_exception enable row level security;
alter table public.service_occurrence enable row level security;
alter table public.correction_report  enable row level security;

create policy diocese_read on public.diocese for select to anon, authenticated using (true);
create policy parish_read on public.parish for select to anon, authenticated using (is_active);
create policy service_read on public.service for select to anon, authenticated using (status = 'live');
create policy exception_read on public.schedule_exception for select to anon, authenticated using (true);
create policy occurrence_read on public.service_occurrence for select to anon, authenticated using (true);
-- correction_report: no public policies; reports arrive via a SECURITY DEFINER RPC in Phase 4.
