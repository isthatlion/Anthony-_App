-- Weekly source pipeline, phase 1: source health, the bulletins we find, per-parish source
-- profiles, and a log of each run. (Reading bulletins with an LLM comes in phase 2.)

-- Sources: how each was found, how sure we are, and the result of the latest health check --------
alter table public.parish_source
  add column platform          text,          -- e.g. 'archtoronto' (see workers/ingest/src/pipeline/adapters)
  add column found_by          text,          -- 'directory' | 'pattern' | 'adapter' | 'search' | 'admin'
  add column confidence        numeric(3,2) check (confidence between 0 and 1),
  add column health            text not null default 'unchecked'
    check (health in ('unchecked', 'ok', 'fixed', 'broken', 'moved', 'not_parish', 'stale')),
  add column http_status       integer,
  add column final_url         text,          -- where the link ends up after redirects
  add column health_note       text,          -- plain-language reason when not ok
  add column health_checked_at timestamptz;

comment on column public.parish_source.health is
  'ok/fixed: passed the latest check (fixed = we updated a simple redirect). broken/moved/not_parish/stale: needs attention; never shown in the app.';

-- Every bulletin we fetch --------------------------------------------------------------------
create table public.bulletin (
  id             bigint generated always as identity primary key,
  parish_id      uuid not null references public.parish (id) on delete cascade,
  source_id      uuid references public.parish_source (id) on delete set null,
  url            text not null,
  sunday         date not null,            -- the Sunday we were looking for
  bulletin_date  date,                     -- the date printed in the bulletin itself
  date_confirmed boolean not null default false,
  content_hash   text not null,            -- sha256 of the file: same hash = nothing new
  format         text not null check (format in ('pdf', 'pdf_scanned', 'html')),
  bytes          integer,
  pages          integer,
  text_chars     integer,
  etag           text,
  last_modified  timestamptz,              -- from the server: tells us which day the parish posts
  fetched_at     timestamptz not null default now(),
  unique (parish_id, content_hash)
);
create index bulletin_latest_idx on public.bulletin (parish_id, bulletin_date desc nulls last, fetched_at desc);

-- What we've learned about where each parish publishes ----------------------------------------
create table public.source_profile (
  parish_id          uuid primary key references public.parish (id) on delete cascade,
  platform           text,
  bulletin_format    text,
  usual_post_dow     smallint check (usual_post_dow between 0 and 6),  -- 0 = Sunday
  last_bulletin_id   bigint references public.bulletin (id) on delete set null,
  last_bulletin_date date,
  weeks_without_new  integer not null default 0,
  needs_rediscovery  boolean not null default false,
  rediscovery_reason text,
  updated_at         timestamptz not null default now()
);

-- Runs and what happened to each parish ---------------------------------------------------------
create table public.pipeline_run (
  id          bigint generated always as identity primary key,
  kind        text not null default 'weekly',
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  status      text not null default 'running' check (status in ('running', 'done', 'failed')),
  totals      jsonb not null default '{}',
  report      text                                   -- the weekly summary, as Markdown
);

create table public.pipeline_event (
  id         bigint generated always as identity primary key,
  run_id     bigint not null references public.pipeline_run (id) on delete cascade,
  parish_id  uuid references public.parish (id) on delete cascade,
  step       text not null,                          -- 'link' | 'bulletin' | 'profile'
  outcome    text not null check (outcome in ('ok', 'new', 'unchanged', 'fixed', 'attention', 'failed', 'skipped')),
  message    text,
  detail     jsonb,
  created_at timestamptz not null default now()
);
create index pipeline_event_run_idx on public.pipeline_event (run_id, outcome);

insert into public.app_setting (key, value, notes) values
  ('rediscover_after_weeks', '2', 'Look for a new bulletin source if none newer has appeared for this many weeks.')
on conflict (key) do nothing;

-- Access: bulletins and healthy links are public (they are the parish's own public documents);
-- profiles and run logs are for admins.
alter table public.bulletin       enable row level security;
alter table public.source_profile enable row level security;
alter table public.pipeline_run   enable row level security;
alter table public.pipeline_event enable row level security;
create policy bulletin_read   on public.bulletin       for select to anon, authenticated using (true);
create policy bulletin_admin  on public.bulletin       for all to authenticated using (is_admin()) with check (is_admin());
create policy profile_admin   on public.source_profile for all to authenticated using (is_admin()) with check (is_admin());
create policy run_admin       on public.pipeline_run   for all to authenticated using (is_admin()) with check (is_admin());
create policy event_admin     on public.pipeline_event for all to authenticated using (is_admin()) with check (is_admin());

-- What the app's Sources section shows: only links that passed the latest health check, plus the
-- newest bulletin whose date we confirmed from its contents.
create view public.parish_public_sources with (security_invoker = true) as
  select ps.parish_id, ps.kind::text as kind, coalesce(ps.final_url, ps.url) as url, ps.label,
         null::date as bulletin_date, ps.health_checked_at as checked_at
  from public.parish_source ps
  where ps.url is not null
    and ps.health in ('ok', 'fixed')
    and ps.kind in ('website', 'website_schedule', 'bulletin_listing')
  union all
  select latest.parish_id, 'bulletin', latest.url, null, latest.bulletin_date, latest.fetched_at
  from (
    select distinct on (b.parish_id) b.parish_id, b.url, b.bulletin_date, b.fetched_at
    from public.bulletin b
    where b.date_confirmed
    order by b.parish_id, b.bulletin_date desc nulls last, b.fetched_at desc
  ) latest;

grant select on public.parish_public_sources to anon, authenticated;
