<p align="center">
  <picture>
    <source srcset="assets/brand/anthony-lockup-horizontal-dark.svg" media="(prefers-color-scheme: dark)" />
    <img src="assets/brand/anthony-lockup-horizontal-light.svg" alt="Anthony" width="320" />
  </picture>
</p>

# Anthony

**Mass & Confession Times.** *Your next confession, found.*

Anthony finds Mass, Confession, Adoration and Rosary times at Catholic parishes near you. It is named for
St. Anthony of Padua, patron saint of finding lost things.
Pilot: **Archdiocese of Toronto**. See [PLAN.md](PLAN.md) for the architecture and roadmap.

```
apps/mobile        Expo app (Expo Router, SDK 57)
apps/admin         admin web app for entering and updating parishes and times
workers/ingest     nightly occurrence generator
packages/shared    types + recurrence expansion (used by worker, app, admin)
supabase/          migrations, seed data, database tests
```

## Setup (macOS)

Prerequisites: [Node.js LTS](https://nodejs.org), [Docker Desktop](https://www.docker.com/products/docker-desktop/)
(open it once so the engine is running). The Supabase CLI is installed as a project dependency.

```bash
npm install
npm run db:start     # first run downloads the Supabase images (a few GB)
npm run db:reset     # apply migrations + seed, then generate occurrences
npm test             # unit tests (recurrence, DST) + worker integration test
npm run db:test      # pgTAP tests (geospatial queries, row-level security)
```

### Run the app on your phone (Expo Go)

1. Install **Expo Go** from the App Store / Play Store, and put the phone on the **same Wi-Fi** as this Mac.
2. With Docker Desktop running and the database started (`npm run db:start`), run:
   ```bash
   npm run mobile
   ```
   This writes `apps/mobile/.env` with this Mac's Wi-Fi address and the local API key, then starts Expo.
3. Scan the QR code: on iPhone with the Camera app, on Android from inside Expo Go.

If macOS asks whether to allow incoming connections for `node` or Docker, choose **Allow**.
If the phone can't connect (some office or guest Wi-Fi blocks devices from seeing each other),
try a home network or a phone hotspot.

`npm run mobile:web` runs a browser preview for quick layout checks (no maps or address search).

`npm run db:start` prints the local API URL and keys. Studio (a database UI) runs at
http://127.0.0.1:54323.

### Run the admin site

```bash
npm run admin:create-user -- you@example.com   # once; you type the password in the terminal
npm run admin                                   # then open http://localhost:5180
```

The admin site is where parishes and times are added and changed by hand. See
[Entering and updating data](#entering-and-updating-data).

### Environment variables

| Variable | Used by | Default / notes |
|---|---|---|
| `DATABASE_URL` | worker | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` (local) |
| `EXPO_PUBLIC_SUPABASE_URL` | mobile app | written by `npm run mobile` (`apps/mobile/.env`) |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | mobile app | written by `npm run mobile`; public, read-only by RLS |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | admin site | written by `npm run admin` (`apps/admin/.env.local`) |

Copy `.env.example` to `.env`. `.env` is git-ignored.

## How schedules work

- A `service` is a recurring item: an **RRULE in parish-local time** (`FREQ=WEEKLY;BYDAY=SA`),
  a `start_local` time and a duration. Supported rules: DAILY/WEEKLY/MONTHLY/YEARLY, BYDAY
  (including `1FR` = First Friday, `-1SU` = last Sunday), BYMONTH, INTERVAL (needs `valid_from`).
  No DTSTART, no BYHOUR; `validateRrule()` enforces this.
- Services with no fixed time ("by appointment", "before Mass") have `rrule = null` and a `notes`
  value. They appear on the parish page but never in "Up next".
- `schedule_exception` covers changes: `CANCELLED` (one service, or the whole parish when
  `service_id` is null), `REPLACED` (new time on given dates), `ADDED` (one-offs, e.g. Good Friday
  confessions). ADDED survives a parish-wide cancellation, which is how Holy Week is modelled.
- `npm run occurrences` expands everything into `service_occurrence` for yesterday through
  120 days ahead. It runs **nightly and after any schedule edit**. The app's queries
  (`nearby_parishes`, `upcoming_services`) read only this table.
- Times are resolved through the IANA timezone database, so DST is handled correctly. Keep Node
  and the Postgres image up to date, because zone rules do change (tzdata 2026c already has
  British Columbia on permanent UTC-7).

### Trust fields

Each service stores `source_url`, a verbatim `source_snippet`, `last_verified_at` and `confidence`.
`last_verified_at` is the date of the **newest primary source that states the time**
(a bulletin's date, or the date an undated web page was read), not the date it was typed in.
The app must show this date and link to the source.

## Parish list (catalogue)

The database holds **every parish, mission and community** in the pilot area, not only those with
times entered:

| Source | Entries | File |
|---|---|---|
| Archdiocese of Toronto, *Find a Parish* directory | 226 parishes, 20 missions, 10 communities | `supabase/data/archtoronto-directory.json` |
| Ukrainian Catholic, Slovak Byzantine and Syro-Malabar eparchies' own lists | 18 | `supabase/data/eastern-catholic.json` |

`node scripts/build-directory-seed.mjs` turns these into `supabase/seeds/directory.sql`, which
`supabase db reset` loads after `seed.sql`. The list holds names, addresses, phones, websites,
official parish emails, regions/zones and map pins, plus where to check each parish
(`parish_source`). **It contains no Mass times.** The archdiocesan directory's own Mass-time text is
kept in `parish.directory_masstimes` as a reference for whoever enters times; it's never shown in
the app or treated as verified. (It can be out of date: Holy Name's directory entry says Tue–Fri,
but its Oct 11 bulletin says Mon–Fri.) Parishes without times show in the app as "We haven't added
this parish's times yet", with Call and Website buttons. Eastern Catholic communities still awaiting
an official source are listed in `docs/coverage-todo.md`.

## Verification and trust

- Each service and schedule change records `source_type` (bulletin, website, parish staff, user
  report, diocesan directory, manual), `source_date` (e.g. the bulletin's Sunday), `source_url` and
  `last_verified_at`.
- Every check of a parish goes into `verification` (who, when, against what, and the outcome:
  unchanged / updated / unreachable). Successful checks move `parish.last_verified_at` forward.
- `verification_state()` in SQL is the single rule for trust badges. It reads the settings in
  `app_setting`: **fresh** ≤ 14 days, **ok** ≤ 28 days, then **stale**, or **never**.
- `coverage_report` (admin) gives, per diocese: parishes, with times, with a confirmed source,
  verified in 7/30 days, unverified, and pins not yet checked.

## Rites, forms and seasons

- `parish.rite` and `service.rite` (null = the parish's rite): Roman, Byzantine, Maronite,
  Chaldean, Syro-Malabar, Syro-Malankara, Armenian, Coptic. `service.form` (Roman rite only):
  Ordinary Form or Traditional Latin Mass. Both RPCs accept `p_rites` / `p_forms` filters.
- `schedule_season`: a date range with its own services (e.g. a summer schedule). Services linked
  to a season occur only inside it. If the season `replaces_regular`, the regular services of
  `replaced_types` (or all types) don't occur inside it. Tested across DST.
- `schedule_exception.occasion` tags one-offs (Holy Week, Christmas, holy days…) for the
  upcoming Holy Days view.

## Indexing a diocese's directory

Dioceses can be edited at any time (**Dioceses → Edit**: name, type, rite, time zone, directory link).

If a diocese's directory link points to a directory the app has a **reader** for, **Index now**
reads it (decided 2026-10-16: on request only, never on a schedule):

1. The admin site queues a run (`directory_index_run`); the **indexer** picks it up:
   ```bash
   npm run indexer          # keep running in a terminal while using the admin site
   npm run index -- toronto # or index one diocese directly
   ```
2. It reads the directory **politely**: robots.txt honoured, an identifying user agent with a
   contact address, 5 seconds between pages.
3. It adds parishes that are new (address, phone, website, email, map pin, where to check), and
   turns each parish's listed **Mass times** into regular times. Notes such as "Confessions 30
   minutes before each Mass" become an untimed confession entry.
4. **Safety rules:** times are saved with `source_type = diocesan_directory` and *no* verification
   date, so the app shows "From the diocesan directory (date), not yet checked against the parish
   bulletin, so please call to confirm". **Parishes whose times a person has entered or checked are
   never changed.** Nothing is deleted; parishes missing from the directory are only reported.
   Running it again updates only directory-sourced times that changed.
5. These parishes appear in **Checks → To confirm or enter**. Recording a check against the
   bulletin turns them into normal verified times.

**Readers** (`packages/shared/src/readers/`): each diocese's directory is built differently.
- `archtoronto`: the Archdiocese of Toronto's *Find a Parish* (Mass times only; it doesn't list
  confession or adoration). Tested against all 256 entries: 1,321 times, no unrecognised lines.

To support another diocese, add a reader (parse its pages into `DirectoryEntry` + Mass-time text),
register it in `workers/ingest/src/indexer.ts` (`READERS`) and in the admin's `READABLE_HOSTS`, and
add tests with a saved sample of its pages.

## Entering and updating data: the weekly routine

All times are entered and checked by hand in the admin site, from each parish's own bulletin or
website.

**Checks** (the admin home for the routine) lists what to do next:
1. *Due now*: parishes with user reports first, then unverified ones (over 4 weeks), then any not
   checked in the last 7 days. Oldest first, filterable by area.
2. *Times not entered*: parishes with no times yet.
3. *User reports* from the app's "Report a wrong time".

Opening a parish shows the **check screen**:
- **Open the source:** one-click links to this coming Sunday's, last Sunday's and the previous
  bulletin (built from the parish's dated pattern), its schedule page and its directory entry. The
  archdiocesan directory's listed times are available as a collapsed reference.
- **Compare** with what the app shows (weekly schedule, next dates, upcoming changes).
- **Record the check:** *Nothing changed*, *I updated the times* (after editing), or *Couldn't open
  the source*. The first two mark every time at the parish as verified today from that source
  (e.g. "Oct 18 bulletin"); all three are logged with who checked. *Next parish →* moves down
  the list.
- **User reports** for the parish are shown at the top: *Fixed*, *Not a problem* or *Duplicate*.

**Changing times:** *Edit times and details* opens the parish page (times with day checkboxes,
schedule changes, seasons, and **Where to check**, the parish's sources).

**Coverage** shows progress toward the goal: share of parishes with times, checked in 7 / 30 days,
with a working source, by diocese and by area.

**Reports from the app** need no account and send no location. The database limits each parish to
10 open reports a day. A reporter's optional email is removed 90 days after the report is resolved
(`purge_old_report_emails()`, run by the nightly job).

**Deleting a parish** (bottom of its page, confirmed by typing its name) removes it with all its
times, changes, sources, checks and reports. *Hide this parish from the app* is usually better for
closed or merged parishes. Every admin can add dioceses and delete parishes (decided 2026-10-15).

## Adding parishes in new cities, towns and dioceses

Nothing in the app or database is specific to Toronto. To grow:

1. **Dioceses → Add a diocese:** the name and its time zone.
2. **Parishes → Add parish:** pick the diocese, type the address, click *Find on map* and check
   the pin is on the church (drag it if needed). Add phone, website and languages.
3. Add its times, then check the *Preview*.

That's all. Specifically:
- **Search works anywhere.** The app looks for parishes around the user's location; it has no list
  of supported cities. In rural areas it widens the search automatically (25 → 60 → 150 km for
  the parish list; 15 → 40 → 100 km for "Up next") and says so.
- **Address search covers all of Canada:** postal codes and neighbourhood or town names are
  looked up on the phone, and street addresses go through the phone's geocoder.
- **Time zones** are stored per parish, so a diocese in Winnipeg or Halifax works the same way.
- **Capacity:** each parish produces about 100–200 rows of upcoming times. Thousands of parishes
  are well within one Postgres database, and the nearby queries use spatial indexes.
- **The About screen** lists the dioceses covered, read from the database.
- **Outside Canada:** the postal-code table is Canadian. Other countries would need their own
  postal data, but street-address search and everything else already works.

### Nightly job

`npm run occurrences` keeps a rolling 120-day window of upcoming dates. Edits in the admin site
update a parish immediately, but the job must still run **once a day** so the window moves
forward. Locally, run it by hand. In production, schedule it (see PLAN.md, hosting).

## Weekly source pipeline

A weekly job that keeps every parish's sources correct and finds its newest bulletin. It is
built in phases; **phase 1 (sources and link health) is done**. Reading bulletins with Claude
(phase 2), finding sources for parishes that have none (3), learning and the metrics dashboard
(4), and scheduling (5) come next.

```bash
npm run pipeline                         # every active parish (about 25 s each, polite pacing)
npm run pipeline -- --diocese toronto    # one diocese
npm run pipeline -- --parish <slug>      # one parish
npm run pipeline -- --limit 10           # the first 10, for a quick check
npm run pipeline -- --recheck-dates      # re-read bulletins whose printed date wasn't confirmed
```

Each run, for every parish (one failing never stops the rest):

1. **Link check.** Every stored link is opened: status, redirects, TLS, and whether the page is
   still about this parish (its phone or street address, or its name together with its city).
   Simple cases fix themselves (http→https, a permanent redirect within the same site); the rest
   are marked `broken`, `moved`, `not_parish` or `stale` and listed for review.
2. **Newest bulletin.** The parish's *platform adapter* tries the dated bulletin address for
   recent Sundays, then the parish's bulletin page. The file is fingerprinted (same fingerprint =
   nothing new, and servers that support it don't even resend it) and the **date printed inside
   is checked** against the Sunday (English, French, Portuguese, Spanish, Italian, Polish), so an
   old bulletin under a new name is caught. Some bulletins print their date only in images; those
   count as current when found at the Sunday's dated address, and are confirmed when read (phase 2).
3. **Source profile.** Platform, format (text PDF or scan), the weekday the parish usually posts,
   and whether it needs a new source (no new bulletin for `rediscover_after_weeks`, default 2).

The run's summary report is saved on the run (admin site → **Sources**) and in `reports/`.
The app's Sources section shows only links that passed the latest check, and the newest bulletin
with its date (`parish_public_sources` view).

Crawling is polite: robots.txt is honoured, requests to one server are spaced
(`PIPELINE_DELAY_MS`, default 3 s; all `*.archtoronto.org` sites count as one server), the crawler
identifies itself with a contact address, and only parish and diocesan sites are read.

Code: `workers/ingest/src/pipeline/` (`weekly.ts` runner, `health.ts` link check, `bulletins.ts`,
`bulletin-date.ts`, `adapters/`). Tables: `parish_source` health columns, `bulletin`,
`source_profile`, `pipeline_run`, `pipeline_event` (migration `20261026000001`).

### Adding a platform adapter

Many parishes share a website or bulletin platform; one adapter helps all of them. In
`workers/ingest/src/pipeline/adapters/index.ts`, add an object with:

- `matches(url)`: recognises the platform from a URL;
- `bulletinPattern(sources, website)`: the dated bulletin address, if the platform has one
  (`{YYYY}` `{MM}` `{DD}` = the Sunday);
- `listingPages(sources, website)` and `isBulletinLink(href)`: the page that lists bulletins
  newest first, and which links on it are bulletins.

Put it before `storedPattern` in `ADAPTERS`, add a test in `pipeline.test.ts`, then run
`npm run pipeline -- --limit 10` and check the Sources page.

### Adding a new diocese

1. Add the diocese in the admin site (**Dioceses**), with its directory link.
2. Import its parishes with **Index now** (see "Indexing a diocese's directory"); this needs a
   directory reader for that diocese's website.
3. Run `npm run pipeline -- --diocese <slug>`. Parishes on known platforms get their sources
   automatically; the rest appear under "Parishes needing a new bulletin source" until phase 3's
   discovery (or an admin) finds them.

## App behaviour notes

- **Home (Find tab)** asks the user's question directly: four large buttons (*Next Mass*,
  *Next Confession*, *Adoration now or soon*, *Rosary*), each already showing the next one nearby
  ("Today · 4:00 PM · St. Patrick's · 600 m", or "Happening now"). One request fills all four.
- **Results** for each question: time windows *Now* (happening now or starting within 30 min),
  *Next 2 hours*, *Today*, *This week*; *Soonest / Nearest* sort; language filter; and for Mass,
  *Traditional Latin Mass* and *Eastern Catholic* filters. Eastern liturgies are named properly
  (Divine Liturgy, Holy Qurbana).
- **Trust badge on every listing:** "Verified from this week's bulletin", "Verified from the Oct 4
  bulletin", "Updated by the parish", or, after 4 weeks, "Last verified 6 weeks ago, so please call to
  confirm". Each has a link to its source. The wording lives in `trustBadge()` (shared); the
  freshness rule in SQL `verification_state()`.
- **Parishes tab:** parishes by distance as a list or map, with the earlier filters.
- **Times not published or not entered:** with a service filter, parishes without matching times
  appear after the others ("Also nearby") with Call / Website buttons, only for parishes of the
  chosen rite.
- **Search radius** widens automatically in sparse areas (25 → 60 → 150 km for parishes;
  15 → 40 → 100 km for times) and says so.
- **Offline:** every result is saved on the device; without a connection the last copy is shown
  with "You're offline".
- **Times** come from the server as parish-local wall-clock values, so the app never does
  timezone conversion.
- **Report a wrong time** on every parish page (see the weekly routine).

## Holy days, Holy Week and seasons

- **Liturgical calendar** (`packages/shared/src/liturgical.ts`): Easter (Gregorian, Meeus/Jones/Butcher),
  Ash Wednesday, Holy Week, the Triduum, Ascension, Pentecost, Corpus Christi, Christmas and other
  feasts that commonly change schedules. **Canada:** the holy days of obligation besides Sundays are
  Jan 1 and Dec 25; the Epiphany, the Ascension and Corpus Christi are moved to Sunday (CCCB, per
  the Diocese of Peterborough's published list). Parishes on the Julian calendar enter their own
  dates.
- **App:** *Holy Days & Holy Week* (on the home screen) lists upcoming feasts. Each shows what's
  happening nearby that day (or each day of Holy Week): special times highlighted, cancellations,
  and regular times. At parishes that haven't announced anything for the feast, regular times are
  flagged "Usual schedule. … times not announced yet, so please call to confirm."
- **`day_schedule()`** (SQL) returns that: occurrences with exceptions applied, special times
  entered for dates beyond the occurrence window ("planned"), and cancellations.
- **Admin:** each parish has a **Seasons** section with templates (*Holy Week & Easter*,
  *Christmas*, *Summer*, or custom, with dates filled in from the calendar). A season can replace
  the regular schedule (all types or chosen ones) and holds its own times. Times can be *every week*,
  *monthly*, or *on one date* (stored as `FREQ=DAILY` limited to that day). *Schedule changes* offer
  quick dates for upcoming feasts.
- The occurrence window is **120 days**, so Christmas times show from late August and Holy Week
  times about four months ahead.

## Reasons to keep the app (work in Expo Go)

- **Add to calendar** on every listed time (results, feast days, a parish's *Coming up*). Expo Go
  can't ask for calendar permission, so:
  - **iPhone:** the app opens `GET /rest/v1/rpc/occurrence_ics?p_occurrence_id=…&apikey=<anon key>`.
    That SQL function returns an RFC 5545 `.ics` file (`Content-Type: text/calendar`, via a PostgREST
    `*/*` media handler), and Safari offers **Add to Calendar**.
  - **Android / web:** Google Calendar's prefilled "new event" page.
  - In a future native build this can switch to `expo-calendar`'s system dialog.
- **What changed** at saved parishes: when a parish is saved, the app keeps a readable snapshot of
  its schedule *on the phone*. Each time Home or Saved is shown, it compares that with the current
  schedule and lists the differences ("Confession · Saturday: was 4:00–4:45 PM, now 3:30–4:45 PM";
  new schedule changes; new seasons) until the user taps **Got it**. One-off events that have simply
  passed aren't reported. Nothing about the user is sent anywhere. This stands in for push alerts
  until the app has developer accounts. (`packages/shared/src/changes.ts`, tested.)
- **Offline:** checking for changes also refreshes the saved copy of every saved parish, so their
  pages and times are available without a connection.

> Shared code uses extensionless imports (`'./display'`, not `'./display.js'`): Metro, the phone
> app's bundler, doesn't map `.js` to `.ts` across workspace packages.

## Privacy

- The app sends coordinates (rounded to about 100 m) only as query parameters. They are never
  stored, and the RPCs don't write anything.
- Postal codes are geocoded on the device.
- Favourites are stored only on the device.

## Brand

| What | Where |
|---|---|
| Colours (light and dark), checked for WCAG AA | `apps/mobile/src/lib/palette.ts`; run `npm run -w @parish/mobile contrast` |
| Fonts (Merriweather headings, Atkinson Hyperlegible body), sizes | `apps/mobile/src/lib/theme.ts` |
| Every user-facing string (ready for French) | `packages/shared/src/strings.ts` |
| App icon, splash, favicon (placeholders) | `apps/mobile/assets/`; see `apps/mobile/assets/README.md` |
| Store listing text | `apps/mobile/store/metadata.md` |
| More tab: Account (placeholder), App settings, FAQ, About | `apps/mobile/src/app/(tabs)/more.tsx`, `settings.tsx`, `faq.tsx`, `account.tsx`, `about.tsx`; settings in `src/lib/settings.tsx` |
| App name, bundle ID `app.anthony`, URL scheme `anthony://` | `apps/mobile/app.json` |
