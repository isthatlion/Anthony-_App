-- Bulletin reader: remember the times a person checked, and read parish web pages too.
--
-- 1. Once an admin has checked a reading (published it, or kept our times), the same times in a
--    later bulletin need no new check, even when the wording or layout around them changes.
--    (Until now only a word-for-word identical schedule stayed quiet.)
-- 2. The reader keeps a separate memory for each source: the weekly bulletin and the parish's
--    "Mass times" web page.

alter table public.reader_profile
  add column source text not null default 'bulletin' check (source in ('bulletin', 'website')),
  add column reviewed_keys     text[],          -- the times as they were when a person checked them
  add column reviewed_decision text check (reviewed_decision in ('approved', 'dismissed')),
  add column reviewed_at       timestamptz;
alter table public.reader_profile drop constraint reader_profile_pkey;
alter table public.reader_profile add primary key (parish_id, source);
-- Earlier dismissals carry over as checked times.
update public.reader_profile set reviewed_keys = keys, reviewed_decision = 'dismissed', reviewed_at = now()
 where dismissed_hash is not null and dismissed_hash = block_hash;
alter table public.reader_profile drop column dismissed_hash;

alter table public.bulletin_reading
  add column source text not null default 'bulletin' check (source in ('bulletin', 'website'));
comment on table public.bulletin_reading is 'Every schedule reading: of a weekly bulletin, or of a parish''s Mass times web page.';

create or replace function public.admin_review_reading(p_reading_id bigint, p_decision text, p_note text default null)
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
  -- The same times later need no new check. Approving also means the reader got this parish right.
  update reader_profile
     set reviewed_keys = r.keys, reviewed_decision = p_decision, reviewed_at = now(),
         trusted = case when p_decision = 'approved' then true else trusted end,
         streak = case when p_decision = 'approved' then greatest(streak, 1) else streak end
   where parish_id = r.parish_id and source = r.source;
  -- The pictures are no longer needed once decided.
  delete from reading_page where reading_id = r.id;
end $$;
