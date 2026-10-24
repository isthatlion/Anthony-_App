-- Bulletin reader, phase 2: the reader's memory of each parish, and a log of every reading.
--
-- reader_profile: the schedule lines last read from the parish's bulletin, their fingerprint,
-- the times read there, and whether that reading agreed with our times (trusted) for how many
-- weeks running. An identical block next week means nothing changed.
-- bulletin_reading: one row per bulletin read, with what was found and how it compared.

create table public.reader_profile (
  parish_id     uuid primary key references public.parish (id) on delete cascade,
  block_hash    text not null,
  block         text not null,                -- the schedule lines, normalized, one per line
  keys          text[] not null,              -- "MASS SU 09:00", "CONFESSION SA 16:00", …
  read_from     text not null check (read_from in ('schedule', 'intentions')),
  trusted       boolean not null default false,
  streak        integer not null default 0,   -- readings in a row that agreed (or repeated a trusted block)
  bulletin_id   bigint references public.bulletin (id) on delete set null,
  source_url    text,
  bulletin_date date,
  learned_at    timestamptz not null default now(),   -- when this block was first seen
  last_read_at  timestamptz not null default now()
);

create table public.bulletin_reading (
  id            bigint generated always as identity primary key,
  parish_id     uuid not null references public.parish (id) on delete cascade,
  bulletin_id   bigint references public.bulletin (id) on delete set null,
  url           text,
  bulletin_date date,
  read_at       timestamptz not null default now(),
  outcome       text not null check (outcome in ('same_as_before', 'agrees', 'differs', 'nothing_found', 'unreadable')),
  read_from     text check (read_from in ('schedule', 'intentions')),
  keys          text[] not null default '{}',
  added         text[] not null default '{}',  -- in the bulletin, not on file
  removed       text[] not null default '{}',  -- on file, not in the bulletin
  confirmed     integer not null default 0,    -- times on file marked as checked against this bulletin
  block_hash    text,
  details       jsonb                          -- each time read, with the line it came from
);
create index bulletin_reading_parish_idx on public.bulletin_reading (parish_id, read_at desc);
create index bulletin_reading_outcome_idx on public.bulletin_reading (outcome, read_at desc);

alter table public.reader_profile   enable row level security;
alter table public.bulletin_reading enable row level security;
revoke all on public.reader_profile, public.bulletin_reading from anon;
create policy reader_profile_admin   on public.reader_profile   for select to authenticated using (is_admin());
create policy bulletin_reading_admin on public.bulletin_reading for select to authenticated using (is_admin());
-- Written only by the pipeline (a server connection), never from the app or admin site.
