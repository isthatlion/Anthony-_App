-- Bulletin reader, phase 3: reviewing readings, and publishing confident ones.
--
-- A reading whose times differ from ours is either published by the weekly run (when it passes
-- every safety rule) or opened for review. An admin checks it on the verification page, next to
-- the bulletin pages it came from, and approves (the times go live) or dismisses it (our times
-- stay; the same schedule won't be raised again).

alter table public.bulletin_reading
  add column review       text not null default 'none'
    check (review in ('none', 'open', 'approved', 'dismissed', 'auto_published', 'superseded')),
  add column reviewed_by  uuid references public.account (id) on delete set null,
  add column reviewed_at  timestamptz,
  add column review_note  text,
  add column auto_reason  text;   -- why it was (or wasn't) published automatically
create index bulletin_reading_review_idx on public.bulletin_reading (review, read_at desc) where review = 'open';

-- A schedule an admin looked at and kept our times for: the same lines next week stay quiet.
alter table public.reader_profile add column dismissed_hash text;

-- Pictures of the bulletin pages a reading came from (only the pages with the schedule), with
-- where each schedule line sits on them; kept while the reading waits for review. Admins only.
create table public.reading_page (
  reading_id bigint not null references public.bulletin_reading (id) on delete cascade,
  page       integer not null,              -- page number in the original bulletin
  width      integer not null,
  height     integer not null,
  image      bytea not null,                -- JPEG
  lines      jsonb not null,                -- line number -> [left, top, right, bottom] in pixels
  created_at timestamptz not null default now(),
  primary key (reading_id, page)
);
alter table public.reading_page enable row level security;
revoke all on public.reading_page from anon;
create policy reading_page_admin on public.reading_page for select to authenticated using (is_admin());

-- Admin: record the decision on a reading. The times themselves are changed by the admin site
-- through the usual (audited) edits before this is called.
create function public.admin_review_reading(p_reading_id bigint, p_decision text, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r bulletin_reading;
begin
  if not is_admin() then
    raise exception 'Only admins can review bulletin readings.' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'dismissed') then
    raise exception 'Unknown decision %', p_decision using errcode = '22023';
  end if;
  select * into r from bulletin_reading where id = p_reading_id for update;
  if not found or r.review <> 'open' then
    raise exception 'This reading has already been reviewed.' using errcode = '22023';
  end if;
  update bulletin_reading set review = p_decision, reviewed_by = my_account_id(), reviewed_at = now(),
         review_note = nullif(btrim(p_note), '')
   where id = r.id;
  if p_decision = 'approved' then
    -- A person confirmed this reading: the reader has earned trust here.
    update reader_profile set trusted = true, streak = greatest(streak, 1), dismissed_hash = null
     where parish_id = r.parish_id and block_hash = r.block_hash;
  else
    update reader_profile set dismissed_hash = r.block_hash where parish_id = r.parish_id;
  end if;
  -- The pictures are no longer needed once decided.
  delete from reading_page where reading_id = r.id;
end $$;
revoke execute on function public.admin_review_reading(bigint, text, text) from public, anon;
grant execute on function public.admin_review_reading(bigint, text, text) to authenticated;

-- For the admin menu badge.
create function public.admin_open_readings() returns integer
language sql stable security definer set search_path = public as $$
  select case when not is_admin() then 0 else (select count(*) from bulletin_reading where review = 'open')::int end;
$$;
revoke execute on function public.admin_open_readings() from public, anon;
grant execute on function public.admin_open_readings() to authenticated;

-- Review decisions are audited (readings themselves are a log already).
create trigger audit after update on public.bulletin_reading for each row execute function public.audit_row();
