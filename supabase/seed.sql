-- Hand-entered pilot data: 10 parishes in the Archdiocese of Toronto.
--
-- Every row comes from the parish's own website or bulletin (never an aggregator).
-- last_verified_at = the date of the newest primary source that states the time:
--   * bulletin PDFs  -> the bulletin's Sunday date
--   * web pages with no date -> the date we read them (2026-10-15), confidence 0.80
-- Times we could only find in an older source keep that older date and a lower
-- confidence, so the app shows them as "not recently verified".
-- Coordinates: OpenStreetMap Nominatim, 2026-10-15.
--
-- After `supabase db reset`, run `npm run occurrences` (db:reset does both).

insert into diocese (slug, name, timezone, directory_url)
values ('toronto', 'Archdiocese of Toronto', 'America/Toronto', 'https://www.archtoronto.org')
on conflict (slug) do update set directory_url = excluded.directory_url;

-- Helpers (session-local; vanish after seeding) -------------------------------
create function pg_temp.parish(
  p_slug text, p_name text, p_addr text, p_city text, p_postal text,
  p_lat double precision, p_lng double precision, p_phone text, p_web text,
  p_langs text[], p_source text, p_verified date, p_notes text default null
) returns void language sql as $$
  insert into parish (diocese_id, slug, name, address_line, city, province, postal_code, location,
                      phone, website, timezone, languages, source_url, last_verified_at, notes)
  values ((select id from diocese where slug = 'toronto'), p_slug, p_name, p_addr, p_city, 'ON', p_postal,
          extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
          p_phone, p_web, 'America/Toronto', p_langs, p_source, p_verified, p_notes);
$$;

create function pg_temp.svc(
  p_parish text, p_type service_type, p_rrule text, p_start time, p_dur integer, p_lang text,
  p_source text, p_verified date, p_conf numeric, p_snippet text,
  p_notes text default null, p_vigil boolean default false, p_appt boolean default false
) returns void language sql as $$
  insert into service (parish_id, type, rrule, start_local, duration_min, language, notes, is_vigil,
                       by_appointment, source_url, source_snippet, last_verified_at, confidence)
  values ((select id from parish where slug = p_parish), p_type, p_rrule, p_start, p_dur, p_lang, p_notes,
          p_vigil, p_appt, p_source, p_snippet, p_verified, p_conf);
$$;

-- 1. St. Michael's Cathedral Basilica ------------------------------------------
select pg_temp.parish('st-michaels-cathedral', 'St. Michael''s Cathedral Basilica', '65 Bond Street', 'Toronto', 'M5B 1X5',
  43.6549882, -79.3770910, '416-364-0234', 'https://stmichaelscathedral.archtoronto.org',
  '{en}', 'https://stmichaelscathedral.archtoronto.org/en/contact-us/parish-information/', '2026-10-15');
select pg_temp.svc('st-michaels-cathedral', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', '07:30', 30, 'en', 'https://stmichaelscathedral.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Monday … Saturday: 7:30 AM (English)');
select pg_temp.svc('st-michaels-cathedral', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', '12:10', 30, 'en', 'https://stmichaelscathedral.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Monday … Saturday: 12:10 PM (English)');
select pg_temp.svc('st-michaels-cathedral', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',    '17:30', 30, 'en', 'https://stmichaelscathedral.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Monday … Friday: 5:30 PM (English)');
select pg_temp.svc('st-michaels-cathedral', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '17:00', 60, 'en', 'https://stmichaelscathedral.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Saturday Vigil: 5:00 PM (English)', null, true);
select pg_temp.svc('st-michaels-cathedral', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '08:00', 60, 'en', 'https://stmichaelscathedral.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: 8:00 AM (English)');
select pg_temp.svc('st-michaels-cathedral', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '10:00', 60, 'en', 'https://stmichaelscathedral.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: 10:00 AM (English)');
select pg_temp.svc('st-michaels-cathedral', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '12:00', 60, 'en', 'https://stmichaelscathedral.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: 12:00 PM (English)');
select pg_temp.svc('st-michaels-cathedral', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '17:00', 60, 'en', 'https://stmichaelscathedral.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: 5:00 PM (English)');
select pg_temp.svc('st-michaels-cathedral', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '21:00', 60, 'en', 'https://stmichaelscathedral.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: 9:00 PM (English)');
-- Confession / Rosary / Exposition only found in a May 2025 bulletin (current site shows them as an image).
select pg_temp.svc('st-michaels-cathedral', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '11:30', 30, 'en', 'https://stmichaelscathedral.archtoronto.org/siteassets/bulletins/2025_05_25.pdf', '2025-05-25', 0.60, 'Monday to Friday: 11:30 AM – 12:00 Noon');
select pg_temp.svc('st-michaels-cathedral', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '15:00', 105, 'en', 'https://stmichaelscathedral.archtoronto.org/siteassets/bulletins/2025_05_25.pdf', '2025-05-25', 0.60, 'Saturday: 3:00 – 4:45 PM');
select pg_temp.svc('st-michaels-cathedral', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SU', '09:15', 30, 'en', 'https://stmichaelscathedral.archtoronto.org/siteassets/bulletins/2025_05_25.pdf', '2025-05-25', 0.60, 'Sunday: 9:15 – 9:45 AM');
select pg_temp.svc('st-michaels-cathedral', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SU', '11:15', 30, 'en', 'https://stmichaelscathedral.archtoronto.org/siteassets/bulletins/2025_05_25.pdf', '2025-05-25', 0.60, 'Sunday: 11:15 – 11:45 AM');
select pg_temp.svc('st-michaels-cathedral', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SU', '16:15', 30, 'en', 'https://stmichaelscathedral.archtoronto.org/siteassets/bulletins/2025_05_25.pdf', '2025-05-25', 0.60, 'Sunday: 4:15 – 4:45 PM');
select pg_temp.svc('st-michaels-cathedral', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SU', '20:15', 30, 'en', 'https://stmichaelscathedral.archtoronto.org/siteassets/bulletins/2025_05_25.pdf', '2025-05-25', 0.60, 'Sunday: 8:15 – 8:45 PM');
select pg_temp.svc('st-michaels-cathedral', 'ROSARY', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', '11:45', 20, 'en', 'https://stmichaelscathedral.archtoronto.org/siteassets/bulletins/2025_05_25.pdf', '2025-05-25', 0.60, 'Rosary: Monday to Saturday: 11:45 AM');
select pg_temp.svc('st-michaels-cathedral', 'ADORATION', null, null, 60, 'en', 'https://stmichaelscathedral.archtoronto.org/siteassets/bulletins/2025_05_25.pdf', '2025-05-25', 0.60, 'Exposition of the Blessed Sacrament: Monday to Friday: Following the 12:10 PM Mass',
  'Monday to Friday, following the 12:10 PM Mass');
insert into schedule_exception (parish_id, service_id, kind, start_date, end_date, start_local, reason, source_url)
select p.id, s.id, 'REPLACED', '2026-10-27', '2026-10-27', '17:00', 'The 5:30 PM Mass begins at 5:00 PM',
       'https://stmichaelscathedral.archtoronto.org/siteassets/bulletins/2026_10_11.pdf'
from parish p join service s on s.parish_id = p.id
where p.slug = 'st-michaels-cathedral' and s.type = 'MASS' and s.start_local = '17:30';

-- 2. St. Basil's Church ---------------------------------------------------------
select pg_temp.parish('st-basils', 'St. Basil''s Church', '50 St. Joseph Street', 'Toronto', 'M5S 1J4',
  43.6663721, -79.3890420, null, 'https://stbasiltoronto.org', '{en}', 'https://stbasiltoronto.org', '2026-10-15');
select pg_temp.svc('st-basils', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '17:00', 60, 'en', 'https://stbasiltoronto.org', '2026-10-15', 0.80, 'Saturday: 5 p.m.', null, true);
select pg_temp.svc('st-basils', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '09:00', 60, 'en', 'https://stbasiltoronto.org', '2026-10-15', 0.80, 'Sunday: 9 a.m.');
select pg_temp.svc('st-basils', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '10:30', 60, 'en', 'https://stbasiltoronto.org', '2026-10-15', 0.80, 'Sunday: … 10:30 a.m.', 'Coffee hour follows');
select pg_temp.svc('st-basils', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '12:00', 60, 'en', 'https://stbasiltoronto.org', '2026-10-15', 0.80, 'Sunday: … 12 p.m.');
select pg_temp.svc('st-basils', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '16:30', 60, 'en', 'https://stbasiltoronto.org', '2026-10-15', 0.80, 'Sunday: … 4:30 p.m.');
select pg_temp.svc('st-basils', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,FR', '07:30', 30, 'en', 'https://stbasiltoronto.org', '2026-10-15', 0.80, '7:30 a.m. (Monday & Friday)');
select pg_temp.svc('st-basils', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '12:10', 30, 'en', 'https://stbasiltoronto.org', '2026-10-15', 0.80, '12:10 p.m. (Monday to Friday)',
  'Public holidays: one Mass at 9:00 a.m. instead');
select pg_temp.svc('st-basils', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '11:30', 30, 'en', 'https://stbasiltoronto.org', '2026-10-15', 0.80, 'Monday-Friday 11:30 a.m.-Noon (except public holidays)',
  'Except public holidays');
select pg_temp.svc('st-basils', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '16:30', 30, 'en', 'https://stbasiltoronto.org', '2026-10-15', 0.80, 'Saturday 4:30-5:00 p.m. and by appointment',
  'Also by appointment');

-- 3. Our Lady of Lourdes ----------------------------------------------------------
select pg_temp.parish('our-lady-of-lourdes', 'Our Lady of Lourdes', '520 Sherbourne Street', 'Toronto', null,
  43.6683967, -79.3757192, '416-924-6257', 'https://lourdes.to', '{en,ta}', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30',
  'Jesuit parish. Mailing address: 41 Earl St., Toronto M4Y 1M4.');
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '17:15', 60, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Saturday 5:15pm (Sunday Anticipatory Mass)', null, true);
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '08:00', 60, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Sunday Mass: … 8:00am');
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '09:45', 60, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Sunday Mass: … 9:45am');
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '11:30', 60, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Sunday Mass: … 11:30am', 'Livestreamed');
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '13:30', 60, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Sunday Mass: … 1:30pm');
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '17:00', 60, 'ta', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Sunday Mass: … 5:00pm (Tamil/English)', 'Tamil/English');
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '19:00', 60, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Sunday Mass: … & 7:00pm');
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,WE,FR', '12:10', 30, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Monday, Wednesday & Friday: 12:10pm & 5:15pm');
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,WE,FR', '17:15', 30, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Monday, Wednesday & Friday: 12:10pm & 5:15pm',
  'First Fridays: Mass of the Sacred Heart of Jesus');
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=TU,TH,SA', '08:00', 30, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Tuesday, Thursday & Saturday: 8am & 12:10pm');
select pg_temp.svc('our-lady-of-lourdes', 'MASS', 'FREQ=WEEKLY;BYDAY=TU,TH,SA', '12:10', 30, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Tuesday, Thursday & Saturday: 8am & 12:10pm');
select pg_temp.svc('our-lady-of-lourdes', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '11:00', 60, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Saturdays: 11:00am - 12:00 noon & 4:00pm - 5:00pm');
select pg_temp.svc('our-lady-of-lourdes', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '16:00', 60, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Saturdays: 11:00am - 12:00 noon & 4:00pm - 5:00pm',
  'Other times by appointment');
select pg_temp.svc('our-lady-of-lourdes', 'ADORATION', 'FREQ=MONTHLY;BYDAY=1FR', '08:30', 510, 'en', 'https://lourdes.to/wp-content/uploads/2026/09/August-30-2026.pdf', '2026-08-30', 0.90, 'Every First Friday: Exposition of the Blessed Sacrament 8:30am to 5:00pm',
  'First Fridays');

-- 4. St. Stanislaus Kostka (Polish) ---------------------------------------------
select pg_temp.parish('st-stanislaus-kostka', 'St. Stanislaus Kostka', '12 Denison Avenue', 'Toronto', 'M5T 2M4',
  43.6484719, -79.4011831, '416-504-4643', 'https://ststanislauskostkato.archtoronto.org', '{pl,en}', 'https://ststanislauskostkato.archtoronto.org/en/contact-us/parish-information/', '2026-10-15',
  'Confession times are not published online; call the parish office.');
select pg_temp.svc('st-stanislaus-kostka', 'MASS', 'FREQ=WEEKLY;BYDAY=TU,TH', '09:00', 30, 'en', 'https://ststanislauskostkato.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Tuesday 9:00 AM (English) … Thursday 9:00 AM (English)');
select pg_temp.svc('st-stanislaus-kostka', 'MASS', 'FREQ=WEEKLY;BYDAY=WE', '10:00', 30, 'pl', 'https://ststanislauskostkato.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Wednesday 10:00 AM (Polish)');
select pg_temp.svc('st-stanislaus-kostka', 'MASS', 'FREQ=WEEKLY;BYDAY=FR', '17:00', 30, 'pl', 'https://ststanislauskostkato.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Friday 5:00 PM (Polish)');
select pg_temp.svc('st-stanislaus-kostka', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '17:30', 60, 'pl', 'https://ststanislauskostkato.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Saturday Vigil 5:30 PM (Polish)', null, true);
select pg_temp.svc('st-stanislaus-kostka', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '10:00', 60, 'pl', 'https://ststanislauskostkato.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday 10:00 AM (Polish)');
select pg_temp.svc('st-stanislaus-kostka', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '11:30', 60, 'en', 'https://ststanislauskostkato.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday … 11:30 AM (English)');

-- 5. St. Paul's Basilica ----------------------------------------------------------
select pg_temp.parish('st-pauls-basilica', 'St. Paul''s Basilica', '83 Power Street', 'Toronto', 'M5A 3A8',
  43.6556109, -79.3629375, '416-364-7588', 'https://stpaulsbasilica.archtoronto.org', '{en}', 'https://stpaulsbasilica.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11',
  'First Catholic parish in Toronto (1822). No Mass on Mondays. Confession times are not published online.');
select pg_temp.svc('st-pauls-basilica', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '16:30', 60, 'en', 'https://stpaulsbasilica.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Saturday: 4:30 pm', null, true);
select pg_temp.svc('st-pauls-basilica', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '08:30', 60, 'en', 'https://stpaulsbasilica.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Sunday: 8:30 am & 11:00 am');
select pg_temp.svc('st-pauls-basilica', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '11:00', 60, 'en', 'https://stpaulsbasilica.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Sunday: 8:30 am & 11:00 am');
select pg_temp.svc('st-pauls-basilica', 'MASS', 'FREQ=WEEKLY;BYDAY=TU', '19:00', 30, 'en', 'https://stpaulsbasilica.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Tuesday: 7:00 pm');
select pg_temp.svc('st-pauls-basilica', 'MASS', 'FREQ=WEEKLY;BYDAY=WE,TH,FR', '08:30', 30, 'en', 'https://stpaulsbasilica.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Wednesday to Friday: 8:30 am');

-- 6. St. Patrick's Church (Shrine of Our Mother of Perpetual Help) -------------------
select pg_temp.parish('st-patricks', 'St. Patrick''s Church', '131 McCaul Street', 'Toronto', 'M5T 1W3',
  43.6548423, -79.3910674, '416-598-3269', 'https://www.stpatrickstoronto.ca', '{en}', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11',
  'Shrine of Our Mother of Perpetual Help, served by the Redemptorists.');
select pg_temp.svc('st-patricks', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '17:00', 60, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Saturday: 5:00 pm (Vigil)', null, true);
select pg_temp.svc('st-patricks', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '08:30', 60, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Sunday: 8:30 am');
select pg_temp.svc('st-patricks', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '11:00', 60, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Sunday: … 11:00 am');
select pg_temp.svc('st-patricks', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '17:00', 60, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Sunday: … 5:00 pm');
select pg_temp.svc('st-patricks', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,TH,FR', '12:10', 30, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Mon, Tues, Thurs, Fri: 12:10 pm');
select pg_temp.svc('st-patricks', 'MASS', 'FREQ=WEEKLY;BYDAY=WE', '09:30', 45, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Wednesday: 9:30 am, 12:00 pm, 2:30 pm, 5:05 pm & 7:00 pm', 'With devotions to Our Mother of Perpetual Help');
select pg_temp.svc('st-patricks', 'MASS', 'FREQ=WEEKLY;BYDAY=WE', '12:00', 45, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Wednesday: 9:30 am, 12:00 pm, 2:30 pm, 5:05 pm & 7:00 pm', 'With devotions to Our Mother of Perpetual Help');
select pg_temp.svc('st-patricks', 'MASS', 'FREQ=WEEKLY;BYDAY=WE', '14:30', 45, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Wednesday: 9:30 am, 12:00 pm, 2:30 pm, 5:05 pm & 7:00 pm', 'With devotions to Our Mother of Perpetual Help');
select pg_temp.svc('st-patricks', 'MASS', 'FREQ=WEEKLY;BYDAY=WE', '17:05', 45, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Wednesday: 9:30 am, 12:00 pm, 2:30 pm, 5:05 pm & 7:00 pm', 'With devotions to Our Mother of Perpetual Help');
select pg_temp.svc('st-patricks', 'MASS', 'FREQ=WEEKLY;BYDAY=WE', '19:00', 45, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Wednesday: 9:30 am, 12:00 pm, 2:30 pm, 5:05 pm & 7:00 pm', 'With devotions to Our Mother of Perpetual Help');
select pg_temp.svc('st-patricks', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '16:00', 45, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Saturday 4:00 pm - 4:45 pm');
select pg_temp.svc('st-patricks', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=WE', '11:00', 45, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Wednesday 11:00 am - 11:45 am');
select pg_temp.svc('st-patricks', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=WE', '16:00', 45, 'en', 'https://stpatricksto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Wednesday … 4:00 pm - 4:45 pm');

-- 7. Holy Name Parish -------------------------------------------------------------
select pg_temp.parish('holy-name', 'Holy Name Parish', '71 Gough Avenue', 'Toronto', 'M4K 3N9',
  43.6791161, -79.3459610, '416-466-8281', 'https://holynameto.archtoronto.org', '{en}', 'https://holynameto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11',
  'Gough and Danforth, at Pape subway station.');
select pg_temp.svc('holy-name', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '17:00', 60, 'en', 'https://holynameto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Saturday: 5:00 pm', null, true);
select pg_temp.svc('holy-name', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '10:00', 60, 'en', 'https://holynameto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Sunday: 10:00 am (children''s program only at 10 am Mass)', 'Children''s program');
select pg_temp.svc('holy-name', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '12:00', 60, 'en', 'https://holynameto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, '12:00 pm (African Catholic Community)', 'African Catholic Community');
select pg_temp.svc('holy-name', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '12:05', 25, 'en', 'https://holynameto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Weekday: Monday-Friday at 12:05 pm in the church');
select pg_temp.svc('holy-name', 'ADORATION', 'FREQ=WEEKLY;BYDAY=FR', '12:30', 60, 'en', 'https://holynameto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Eucharistic Adoration: every Friday 12:30 pm - 1:30 pm in the church');
select pg_temp.svc('holy-name', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=FR', '12:45', 30, 'en', 'https://holynameto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Sacrament of Reconciliation: Fridays: 12:45 pm-1:15 pm');
select pg_temp.svc('holy-name', 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '16:00', 45, 'en', 'https://holynameto.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Saturdays: 4:00 to 4:45 pm and on request', 'Also on request');

-- 8. St. Mary's Parish (Adelaide & Bathurst) ----------------------------------------
select pg_temp.parish('st-marys-bathurst', 'St. Mary''s Parish', '588 Adelaide Street West', 'Toronto', 'M6J 3P8',
  43.6449000, -79.4039100, '416-703-2326', 'https://stmarysbathurst.archtoronto.org', '{pt,en}', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11',
  'Adelaide & Bathurst.');
select pg_temp.svc('st-marys-bathurst', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '17:00', 60, 'en', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Saturday 5:00 pm English', null, true);
select pg_temp.svc('st-marys-bathurst', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '08:30', 60, 'pt', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Sunday 8:30 am Portuguese');
select pg_temp.svc('st-marys-bathurst', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '10:00', 60, 'pt', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, '10:00 am Portuguese');
select pg_temp.svc('st-marys-bathurst', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '11:30', 60, 'en', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, '11:30 am English');
select pg_temp.svc('st-marys-bathurst', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '13:00', 60, 'en', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, '1:00 pm English');
select pg_temp.svc('st-marys-bathurst', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '09:00', 30, 'pt', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Monday to Friday 9:00 am Portuguese');
select pg_temp.svc('st-marys-bathurst', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '18:00', 30, 'en', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Monday to Friday … 6:00 pm English');
select pg_temp.svc('st-marys-bathurst', 'ADORATION', 'FREQ=WEEKLY;BYDAY=WE', '17:00', 30, 'en', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'Wednesday 5:00 pm Exposition of the Blessed Sacrament',
  'Followed by the Novena to Our Lady of Perpetual Help at 5:30 pm');
select pg_temp.svc('st-marys-bathurst', 'ADORATION', 'FREQ=MONTHLY;BYDAY=1FR', '08:00', 60, 'pt', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'First Friday 8:00 am Holy Hour Portuguese', 'First Friday Holy Hour');
select pg_temp.svc('st-marys-bathurst', 'ADORATION', 'FREQ=MONTHLY;BYDAY=1FR', '17:00', 60, 'en', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'First Friday … 5:00 pm Holy Hour English', 'First Friday Holy Hour');
select pg_temp.svc('st-marys-bathurst', 'CONFESSION', null, null, 30, null, 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf', '2026-10-11', 0.90, 'SACRAMENT OF RECONCILIATION Monday to Friday before Mass.',
  'Monday to Friday, before Mass');
insert into schedule_exception (parish_id, kind, start_date, end_date, start_local, duration_min, service_type, language, reason, source_url)
select id, 'ADDED', '2026-10-24', '2026-10-24', '18:00', 45, 'ROSARY', 'en', 'Family Healing Rosary, after the 5:00 pm Mass', 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/2026_10_11.pdf'
from parish where slug = 'st-marys-bathurst';

-- 9. St. Andrew Kim (Korean) ------------------------------------------------------
select pg_temp.parish('st-andrew-kim', 'St. Andrew Kim Parish', '849 Don Mills Road', 'North York', 'M3C 1W1',
  43.7235810, -79.3386375, '416-447-4078', 'https://standrewkim.archtoronto.org', '{ko,en}', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', '2026-10-15',
  'Korean parish; English Masses on Sundays at 12:00 PM and 1:30 PM. Confession times are not published online.');
select pg_temp.svc('st-andrew-kim', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', '11:00', 30, 'ko', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Monday … Saturday: 11:00 AM (Korean)');
select pg_temp.svc('st-andrew-kim', 'MASS', 'FREQ=WEEKLY;BYDAY=WE,FR', '19:00', 45, 'ko', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Wednesday … 7:00 PM (Korean); Friday … 7:00 PM (Korean)');
select pg_temp.svc('st-andrew-kim', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '17:00', 60, 'ko', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Saturday Vigil: 5:00 PM (Korean)', null, true);
select pg_temp.svc('st-andrew-kim', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '08:00', 60, 'ko', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: 8:00 AM (Korean)');
select pg_temp.svc('st-andrew-kim', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '10:00', 60, 'ko', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: … 10:00 AM (Korean)');
select pg_temp.svc('st-andrew-kim', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '12:00', 60, 'en', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: 12:00 PM (English)');
select pg_temp.svc('st-andrew-kim', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '13:30', 60, 'en', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: … 1:30 PM (English)');
select pg_temp.svc('st-andrew-kim', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '15:00', 60, 'ko', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: … 3:00 PM (Korean)');
select pg_temp.svc('st-andrew-kim', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '18:00', 60, 'ko', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', '2026-10-15', 0.80, 'Sunday: … 6:00 PM (Korean)');

-- 10. Blessed Trinity Parish ------------------------------------------------------
select pg_temp.parish('blessed-trinity', 'Blessed Trinity Parish', '3220 Bayview Avenue', 'North York', 'M2M 3R7',
  43.7873509, -79.3932885, '416-226-0262', 'https://blessedtrinityto.archtoronto.org', '{en}', 'https://blessedtrinityto.archtoronto.org/en/contact-us/parish-information', '2026-10-15',
  'Confession schedule is published only as an image on the parish site; call to confirm.');
select pg_temp.svc('blessed-trinity', 'MASS', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA', '08:00', 30, 'en', 'https://blessedtrinityto.archtoronto.org/en/contact-us/parish-information', '2026-10-15', 0.80, 'Monday to Saturday: 8:00 AM');
select pg_temp.svc('blessed-trinity', 'MASS', 'FREQ=WEEKLY;BYDAY=SA', '16:30', 60, 'en', 'https://blessedtrinityto.archtoronto.org/en/contact-us/parish-information', '2026-10-15', 0.80, 'Saturday Vigil: 4:30 PM', null, true);
select pg_temp.svc('blessed-trinity', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '08:00', 60, 'en', 'https://blessedtrinityto.archtoronto.org/en/contact-us/parish-information', '2026-10-15', 0.80, 'Sunday: 8:00 AM');
select pg_temp.svc('blessed-trinity', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '09:30', 60, 'en', 'https://blessedtrinityto.archtoronto.org/en/contact-us/parish-information', '2026-10-15', 0.80, 'Sunday: … 9:30 AM');
select pg_temp.svc('blessed-trinity', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '11:15', 60, 'en', 'https://blessedtrinityto.archtoronto.org/en/contact-us/parish-information', '2026-10-15', 0.80, 'Sunday: … 11:15 AM');
select pg_temp.svc('blessed-trinity', 'MASS', 'FREQ=WEEKLY;BYDAY=SU', '19:00', 60, 'en', 'https://blessedtrinityto.archtoronto.org/en/contact-us/parish-information', '2026-10-15', 0.80, 'Sunday: … 7:00 PM');

-- v2 metadata for the hand-verified parishes ----------------------------------------
-- Link each to its Archdiocese of Toronto directory entry (supabase/seeds/directory.sql then
-- adds region/zone/email without touching the verified details above).
update parish p set directory_ref = v.ref, location_verified = true
from (values
  ('st-michaels-cathedral', 'archtoronto:00100000006'), ('st-basils', 'archtoronto:04500000006'),
  ('our-lady-of-lourdes', 'archtoronto:02400000006'), ('st-stanislaus-kostka', 'archtoronto:10100000006'),
  ('st-pauls-basilica', 'archtoronto:09300000006'), ('st-patricks', 'archtoronto:29000000006'),
  ('holy-name', 'archtoronto:01400000006'), ('st-marys-bathurst', 'archtoronto:08400000006'),
  ('st-andrew-kim', 'archtoronto:28400000006'), ('blessed-trinity', 'archtoronto:00500000006')
) as v(slug, ref)
where p.slug = v.slug;

-- St. Mary's: the bulletin's address is the parish office; the church is at Bathurst & Adelaide.
update parish set address_line = '130 Bathurst Street', postal_code = 'M5V 2R2',
  location = extensions.st_setsrid(extensions.st_makepoint(-79.4034071017, 43.645209831), 4326)::extensions.geography,
  notes = 'Adelaide & Bathurst. Parish office: 588 Adelaide St. W.'
where slug = 'st-marys-bathurst';

-- Provenance: bulletins (PDFs) vs parish web pages. The bulletin's date is its Sunday.
update service set
  source_type = case when source_url like '%.pdf' then 'bulletin'::source_type else 'website'::source_type end,
  source_date = case when source_url like '%.pdf' then last_verified_at::date end;
update schedule_exception set source_type = 'bulletin', source_date = '2026-10-11', last_verified_at = '2026-10-11';

-- Each parish's main source, confirmed by opening it.
insert into parish_source (parish_id, kind, url, url_pattern, label, is_primary, confirmed, last_checked_at)
select p.id, v.kind::source_kind, v.url, v.pattern, v.label, true, true, '2026-10-15'
from parish p join (values
  ('st-michaels-cathedral', 'bulletin_pdf', null, 'https://stmichaelscathedral.archtoronto.org/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf', 'Weekly bulletin'),
  ('st-pauls-basilica', 'bulletin_pdf', null, 'https://stpaulsbasilica.archtoronto.org/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf', 'Weekly bulletin'),
  ('st-patricks', 'bulletin_pdf', null, 'https://stpatricksto.archtoronto.org/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf', 'Weekly bulletin'),
  ('holy-name', 'bulletin_pdf', null, 'https://holynameto.archtoronto.org/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf', 'Weekly bulletin'),
  ('st-marys-bathurst', 'bulletin_pdf', null, 'https://stmarysbathurst.archtoronto.org/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf', 'Weekly bulletin'),
  ('our-lady-of-lourdes', 'bulletin_listing', 'https://lourdes.to', null, 'Bulletins on the parish website'),
  ('st-basils', 'website_schedule', 'https://stbasiltoronto.org', null, 'Schedule on the parish home page'),
  ('st-stanislaus-kostka', 'website_schedule', 'https://ststanislauskostkato.archtoronto.org/en/contact-us/parish-information/', null, 'Parish information page'),
  ('st-andrew-kim', 'website_schedule', 'https://standrewkim.archtoronto.org/en/contact-us/parish-information/', null, 'Parish information page'),
  ('blessed-trinity', 'website_schedule', 'https://blessedtrinityto.archtoronto.org/en/contact-us/parish-information', null, 'Parish information page')
) as v(slug, kind, url, pattern, label) on p.slug = v.slug;

-- Record the checks behind the seed data.
insert into verification (parish_id, verified_at, source_type, source_url, source_date, outcome, notes)
select id, coalesce(last_verified_at, '2026-10-15'),
  case when source_url like '%.pdf' then 'bulletin'::source_type else 'website'::source_type end,
  source_url, case when source_url like '%.pdf' then last_verified_at::date end, 'updated', 'Initial hand entry'
from parish where directory_ref is not null;
