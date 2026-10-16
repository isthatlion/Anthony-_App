# Anthony (formerly Parish Finder) v2: "the schedule app you don't have to double-check"

Status: **proposal, awaiting approval.** No code written for v2 yet.

## Decisions (2026-10-15)
- **Data entry stays manual.** No crawler, no AI extraction, no API key. D1 becomes a fast
  manual verification workflow (section 5); automation can be added later on the same data model.
- **Region:** Archdiocese of Toronto **plus Eastern Catholic parishes in the same area**
  (e.g. the Ukrainian Catholic Eparchy of Toronto), for Divine Liturgy times.
- **Staleness:** a parish shows as **Unverified after 4 weeks** without a check. Under 2 weeks
  shows "Verified this week" or "Verified last week".
- **Accounts:** none yet. Push notifications, widgets and bulletin-by-email are **deferred**
  until there's an Apple/Google developer account and a domain.

## 1. Where the codebase is today

**Stack.** npm workspaces monorepo:
- `apps/mobile`: Expo SDK 58 / React Native 0.88, Expo Router, runs in Expo Go
- `apps/admin`: Vite + React admin site
- `packages/shared`: TypeScript recurrence engine (rrule + Luxon), display helpers, offline postal/place lookup, schedule-form helpers
- `workers/ingest`: nightly occurrence generator
- `supabase/`: Postgres 17 + PostGIS, running locally in Docker

**Data model.**

| Table | Purpose |
|---|---|
| `diocese` | name, IANA timezone |
| `parish` | address, PostGIS point, timezone, languages, phone/website, `is_active`, `last_verified_at` |
| `service` | type (MASS/CONFESSION/ADORATION/ROSARY/OTHER), RRULE in parish-local time, `start_local`, `duration_min`, language, notes, vigil/by-appointment, `valid_from/until`, `source_url`, `source_snippet`, `last_verified_at`, `confidence`, `status` (live/pending/retired) |
| `schedule_exception` | CANCELLED / REPLACED / ADDED, for one service or the whole parish, over a date range, with a reason |
| `service_occurrence` | materialised upcoming instances (rolling 60 days), UTC and parish-local times |
| `correction_report` | table only; no UI yet |
| `app_admin` | who may edit |

**Queries (RPCs).**
- `nearby_parishes`: distance-sorted, with match status: scheduled / unscheduled / unlisted
- `upcoming_services`: soonest first, configurable horizon, in-progress flag
- `replace_parish_occurrences`: admin-only
- `admin_parish_overview` view

**Screens.**
- Mobile:
  - Location picker: GPS, or a typed address / postal code / neighbourhood (offline lookup)
  - Nearby: service and language filters, Parishes vs Up next, list vs map, a one-tap "Next confession"
  - Parish page: weekly schedule, upcoming changes, staleness warnings, sources
  - Saved (favourites)
  - About
- Admin:
  - Parish list, sorted by what needs re-checking
  - Parish editor: address lookup, map pin, times via checkboxes, schedule changes, preview
  - Dioceses

**How data gets in today.** Manual only: 10 hand-researched Toronto parishes in `seed.sql`, plus the admin site.

**Tests.**
- 62 unit tests: recurrence, DST in both directions, exceptions, display, places, schedule form
- 2 worker tests, including a database integration test
- 35 pgTAP tests: geo queries, filters, row-level security, admin rights

**Not built yet.**
- Correction-report UI
- Crawler and extraction
- Push notifications, widgets, add-to-calendar
- Rites and forms
- Liturgical calendar
- Hosting

## 2. Gap analysis, by differentiator

### D1. Freshness pipeline (biggest change)

New tables:
- `parish_source`: parish, kind (`website_schedule`, `bulletin_pdf`, `bulletin_listing`, `diocesan_directory`, `email_intake`), url or URL pattern (Archdiocese of Toronto bulletins follow `…/siteassets/bulletins/YYYY_MM_DD.pdf`), crawl status, `last_fetched_at`, `last_changed_at`, ETag / Last-Modified, `content_hash`, robots result.
- `source_document`: each fetched snapshot (hash, HTTP status, MIME type, extracted text, stored file).
- `extraction_run` / `extracted_item`: model, prompt version, raw JSON, validation errors, and per item: confidence and verbatim snippet.
- `proposed_change`: parish, kind (NEW / REMOVED / MODIFIED / EXCEPTION), before/after JSON, confidence, decision (`auto_published` / `pending` / `approved` / `rejected`), reviewer, reason.

New columns:
- `service` and `schedule_exception` gain `source_type` (`bulletin | website | parish_dashboard | user_report | manual`) and `source_date` (for example, the bulletin's Sunday). Exceptions don't currently carry verification fields.

Pipeline steps:
- **Fetcher:** honours robots.txt, sends a crawler User-Agent with a contact address, waits at least 5 s between requests to the same host, uses conditional GETs, and skips unchanged content by hash.
- **Text extraction:** pdf.js for PDFs. Some schedules exist only as images (the Cathedral and Blessed Trinity post theirs that way), so the model also gets the page image.
- **Extractor:** an LLM with a strict JSON schema, then validated (zod) against the same rules as `validateRrule` / `checkServiceForm`. Malformed output is rejected and logged.
- **Change detector:** compares the extraction with the live schedule.
- **Auto-publish rules:**
  - An unchanged schedule only refreshes `last_verified_at` (most weeks).
  - A one-off exception with confidence ≥ 0.9 publishes automatically.
  - Everything else goes to the review queue.
- **Admin additions:** a review queue (side-by-side source snippet, before and after) and a coverage report.
- **Staleness:** replace the fixed 90 days with a configurable N weeks. Unverified parishes are shown as "Unverified", never silently.

### D2. Question-first home

- The current Nearby screen becomes four large buttons: Next Mass, Next Confession, Adoration now/soon, Rosary.
- Each opens a results list with time windows (Now, Next 2 h, Today, This week) and a Soonest / Nearest sort.
- `upcoming_services` already supports the horizon and in-progress flag. It needs to return `source_type` and `source_date` for trust badges, such as "Verified from this week's bulletin" or "Last verified 3 weeks ago", with the source link.
- The parish list and map stay available as a secondary view.

### D3. Exceptions and seasons

Exceptions already exist and are DST-tested. To add:
- An `occasion` tag on exceptions (HOLY_WEEK, TRIDUUM, EASTER, CHRISTMAS, HOLY_DAY, SUMMER, OTHER).
- A `schedule_season` table (for example, "Summer schedule, Jul 1 – Sep 1, replaces the regular schedule"), with services linked to it, so the expander suppresses regular times during the season.
- A liturgical calendar module: the Easter date calculation, Ash Wednesday, Holy Week, Pentecost, Christmas, Jan 1, and the region's holy days of obligation. As far as I know, Canada has only two besides Sundays: Christmas and Mary, Mother of God (Jan 1). I'll confirm this against the Canadian bishops' own source before relying on it.
- A "Holy Days & Holy Week" screen.
- Extraction prompts that look for these, with tests.

### D4. Retention

- **Add to calendar:** expo-calendar works in Expo Go.
- **Push notifications and home-screen widgets:** both need **development builds** (EAS) rather than Expo Go, and therefore an Apple Developer account and a Google Play developer account. Push needs a server-side `device` table (push token + favourite parish IDs only; no location, no account), triggered when a published change touches a favourited parish.
- **Offline cache** of favourites and the last search already exists.

### D5. Parish-side updating

- A `parish_member` table (user, parish, role).
- The dashboard is the existing admin site, limited to that parish by row-level security.
- **Staff verification:** a magic link sent to the parish's official email address as listed by the diocese (for example, `stpaulsbasilica@archtoronto.org`).
- **Priority:** `parish_dashboard` beats bulletin, which beats website, which beats `user_report`. The crawler never overwrites dashboard-entered times; it only proposes changes for review.
- **Bulletin by email:** an inbound-email provider webhook stores the attachment as a `source_document`, and the same pipeline runs. Needs a domain.
- **User corrections:** the previously planned Phase 4. They go into the review queue and trigger a re-crawl of that parish.

### D6. Depth

- `rite` (Roman, Byzantine, Maronite, Chaldean, Syro-Malabar, Armenian, …) and `form` (Ordinary, Extraordinary/TLM) on `service`, plus app filters.
- Seed **all ~226 parishes** of the archdiocese (name, address, phone, website) from the archdiocesan directory as "unverified", then let the pipeline fill in times.
- A coverage report: total parishes, with a source found, verified in the last 7 / 30 days, and average confidence.

## 3. Proposed phases (each ends runnable, then I wait for your go-ahead)

| # | Phase | Ends with |
|---|---|---|
| 1 | **Data model v2.** Sources, documents, extraction runs, proposed changes, `source_type` / `source_date`, rite/form, occasions/seasons, staleness setting. Migrations and tests. Seed all ~226 archdiocesan parishes as unverified. | All migrations and tests green; the admin list shows 226 parishes with coverage gaps |
| 2 | **Hosting.** Hosted Supabase plus a scheduled job runner, needed so the weekly crawl runs without your Mac. | The app and admin site work against the cloud; the nightly job runs |
| 3 | **Freshness pipeline**, shadow mode first. Discover sources, fetch politely, extract, validate, detect changes. Everything goes to the review queue for about 2 weeks so we can measure accuracy against the hand-verified 10, then auto-publish is switched on. Review queue and coverage report in admin. | A weekly run over the pilot; a precision/recall report on the 10 verified parishes |
| 4 | **Question-first home** with time windows, sort, "Happening now" and trust badges | Four-button home in Expo Go |
| 5 | **Exceptions, seasons and holy days** in queries and UI, with liturgical-calendar and DST tests | A "Holy Days & Holy Week" screen |
| 6 | **Retention:** add to calendar (Expo Go), then push alerts and widgets (development builds) | Calendar export on your phone; push and widget on a dev build |
| 7 | **Parish dashboard, bulletin-by-email, user corrections** | Parish staff edit and win over the crawl; an emailed bulletin gets processed |

Why hosting moves up: a weekly crawler that only runs while your Mac is on can't deliver "you don't have to double-check".

## 4. Risks and things to settle early

- **Permission to crawl.** archtoronto.org has no robots.txt (by the standard, that means crawling is allowed) and I couldn't find published terms of use. Even so, I recommend writing to the archdiocese's communications office before turning the crawler on. They may say yes, or even offer a structured feed, and the goodwill helps with D5.
- **Image-only schedules** need the model's vision input. This costs more per page than plain text, but it's still small at around 226 parishes a week. I'll calculate the real cost from current pricing before anything runs.
- **LLM mistakes** are why phase 3 starts in shadow mode, and why every published item keeps its verbatim snippet and source link.
- **Expo Go limits.** Push and widgets need dev builds and developer accounts. Everything else stays testable in Expo Go.

## 5. Revised phases (manual data entry, no developer accounts yet)

Sections 2–3 above describe the automated version. This is the plan that matches the decisions.

| # | Phase | Ends with |
|---|---|---|
| 1 | **Data model v2.** `parish_source` (where to check each parish: bulletin link or URL pattern, schedule page, directory entry), `source_type` / `source_date` on services and exceptions, `rite` / `form` on services, `occasion` on exceptions, `schedule_season`, a staleness setting (4 weeks). Migrations and tests. **One-time parish list:** all ~226 archdiocesan parishes plus area Eastern Catholic parishes (name, address, phone, website, bulletin link) from the official directories, loaded as *Unverified, times not yet entered*. | Tests green; the admin list shows every parish and the coverage gaps |
| 2 | **Manual freshness workflow in admin.** A "This week's checks" queue ordered by staleness: one click opens the bulletin, then *Nothing changed: mark verified*, or edit. Records `source_type = bulletin` and the bulletin date. Coverage report (total, with times, verified in 7 / 30 days, by rite and language). User **corrections** from the app ("Report a wrong time") land in the same queue. | A weekly checking routine you can do in a few minutes per parish |
| 3 | **Question-first home.** Next Mass / Next Confession / Adoration now-soon / Rosary buttons, time windows (Now, 2 h, Today, Week), Soonest / Nearest sort, "Happening now", trust badges with source link ("Verified from the Oct 11 bulletin", "Unverified: last checked 5 weeks ago"). Rite / form and language filters. | New home screen in Expo Go |
| 4 | **Exceptions, seasons, holy days.** Seasons that replace the regular schedule, occasion tags, liturgical calendar (Easter calculation, Holy Week, Christmas, Canadian holy days of obligation) with tests across DST; a "Holy Days & Holy Week" screen; admin shortcuts for entering Holy Week and Christmas schedules. | Holy Week view showing real entered data |
| 5 | **Keep-installed features that work in Expo Go.** Add to calendar for any service; offline favourites and last search (exists; extended); an in-app "What changed" note on favourited parishes since your last visit (a stand-in for push alerts). | Calendar export on your phone |
| 6 | **Hosting + parish dashboard.** Hosted Supabase (free tier, no domain needed), the admin site deployed, the nightly job scheduled. Parish staff accounts limited to their own parish, verified by a magic link to the parish's official email. Their edits take priority. | Parish staff can sign in and update their own times |
| Later | Push alerts and widgets (need Apple/Google developer accounts); bulletin-by-email (needs a domain); optional automated crawling and extraction. | |
