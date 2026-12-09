-- Groups and events: parish community life beyond the liturgy (Knights of Columbus, Bible
-- studies, young adults, a retreat, a fish fry). Groups meet regularly; events have a date.
-- Parish managers keep their own parishes' entries up to date; admins can edit any.

create type public.activity_kind as enum (
  'young_adults', 'youth', 'bible_study', 'mens', 'womens', 'families', 'seniors',
  'prayer', 'sacramental_prep', 'music', 'outreach', 'social', 'other'
);

-- ---------------------------------------------------------------------------------------------
create table public.parish_group (
  id               uuid primary key default gen_random_uuid(),
  parish_id        uuid not null references public.parish (id) on delete cascade,
  name             text not null check (length(btrim(name)) between 1 and 120),
  kind             public.activity_kind not null,
  description      text check (length(description) <= 2000),
  -- When it meets, as for a service: an RRULE body in parish-local time, without DTSTART
  -- (e.g. 'FREQ=WEEKLY;BYDAY=TU', 'FREQ=MONTHLY;BYDAY=1TH'). NULL = no fixed time; then
  -- schedule_note says how it works ("Meets as announced in the bulletin").
  rrule            text,
  start_local      time,
  duration_min     integer not null default 90 check (duration_min between 1 and 1440),
  schedule_note    text check (length(schedule_note) <= 300),
  language         text,
  -- Where it meets when that isn't the church itself: "Parish hall", or another address.
  location_name    text check (length(location_name) <= 120),
  address          text check (length(address) <= 300),
  contact_name     text check (length(contact_name) <= 120),
  contact_email    text check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  contact_phone    text check (length(contact_phone) <= 40),
  website          text check (website ~* '^https?://\S+$'),
  status           public.record_status not null default 'live',
  last_verified_at timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint group_has_time check (rrule is null or start_local is not null),
  constraint group_has_schedule check (rrule is not null or schedule_note is not null)
);
create index parish_group_parish_idx on public.parish_group (parish_id) where status = 'live';
create index parish_group_kind_idx on public.parish_group (kind) where status = 'live';

-- ---------------------------------------------------------------------------------------------
-- Dates and times are parish-local, like everything else on the parish page. A missing
-- start time means "all day"; a missing end date means it ends the day it starts.
create table public.parish_event (
  id             uuid primary key default gen_random_uuid(),
  parish_id      uuid not null references public.parish (id) on delete cascade,
  group_id       uuid references public.parish_group (id) on delete set null,  -- "hosted by"
  title          text not null check (length(btrim(title)) between 1 and 120),
  kind           public.activity_kind not null,
  description    text check (length(description) <= 2000),
  starts_on      date not null,
  start_local    time,
  ends_on        date,
  end_local      time,
  language       text,
  location_name  text check (length(location_name) <= 120),
  address        text check (length(address) <= 300),
  contact_name   text check (length(contact_name) <= 120),
  contact_email  text check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  contact_phone  text check (length(contact_phone) <= 40),
  website        text check (website ~* '^https?://\S+$'),  -- details or registration
  status         public.record_status not null default 'live',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint event_range check (ends_on is null or ends_on >= starts_on),
  constraint event_end_time check (end_local is null or start_local is not null),
  constraint event_same_day_order check (
    end_local is null or coalesce(ends_on, starts_on) > starts_on or end_local > start_local)
);
create index parish_event_parish_idx on public.parish_event (parish_id, starts_on) where status = 'live';
create index parish_event_upcoming_idx on public.parish_event ((coalesce(ends_on, starts_on))) where status = 'live';

create trigger parish_group_touch before update on public.parish_group
  for each row execute function public.touch_updated_at();
create trigger parish_event_touch before update on public.parish_event
  for each row execute function public.touch_updated_at();

-- An event can only be hosted by a group of the same parish.
create function public.event_group_same_parish() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.group_id is not null
     and not exists (select 1 from parish_group g where g.id = new.group_id and g.parish_id = new.parish_id) then
    raise exception 'That group belongs to another parish.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger parish_event_group_check before insert or update on public.parish_event
  for each row execute function public.event_group_same_parish();

-- Saving a group from the dashboard counts as confirming it's still running.
create function public.stamp_group_edit() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    new.last_verified_at := now();
  end if;
  return new;
end $$;
create trigger parish_group_stamp before insert or update on public.parish_group
  for each row execute function public.stamp_group_edit();

-- Row-level security ---------------------------------------------------------------------------
alter table public.parish_group enable row level security;
alter table public.parish_event enable row level security;

-- Everyone sees live groups and events of active parishes. Events stay readable for a day after
-- they end, so "today" works in every Canadian time zone; the app hides what's already over.
create policy group_read on public.parish_group for select to anon, authenticated using (
  status = 'live' and exists (select 1 from public.parish p where p.id = parish_id and p.is_active));
create policy event_read on public.parish_event for select to anon, authenticated using (
  status = 'live' and coalesce(ends_on, starts_on) >= current_date - 1
  and exists (select 1 from public.parish p where p.id = parish_id and p.is_active));

-- Managers and admins: everything for the parishes they can edit, including hidden and past entries.
create policy group_edit on public.parish_group for all to authenticated
  using (can_edit_parish(parish_id)) with check (can_edit_parish(parish_id));
create policy event_edit on public.parish_event for all to authenticated
  using (can_edit_parish(parish_id)) with check (can_edit_parish(parish_id));

grant select on public.parish_group, public.parish_event to anon, authenticated;
grant insert, update, delete on public.parish_group, public.parish_event to authenticated;

-- Every change is in the audit log, like times.
create trigger audit after insert or update or delete on public.parish_group for each row execute function public.audit_row();
create trigger audit after insert or update or delete on public.parish_event for each row execute function public.audit_row();
