# Parish Schedule Finder

Find Mass, Confession, Adoration and Rosary times at Catholic parishes near you.
Pilot: **Archdiocese of Toronto**. See [PLAN.md](PLAN.md) for the architecture and roadmap.

```
apps/mobile        Expo app (Expo Router, SDK 58)
apps/admin         review queue web app             (Phase 4)
workers/ingest     occurrence generator; crawler + extraction (Phase 3)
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

### Environment variables

| Variable | Used by | Default / notes |
|---|---|---|
| `DATABASE_URL` | worker | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` (local) |
| `EXPO_PUBLIC_SUPABASE_URL` | mobile app | written by `npm run mobile` (`apps/mobile/.env`) |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | mobile app | written by `npm run mobile`; public, read-only by RLS |
| `ANTHROPIC_API_KEY` | extraction (Phase 3) | never commit; put it in `.env` |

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
  60 days ahead. It runs **nightly and after any schedule edit**. The app's queries
  (`nearby_parishes`, `upcoming_services`) read only this table.
- Times are resolved through the IANA timezone database, so DST is handled correctly. Keep Node
  and the Postgres image up to date, because zone rules do change (tzdata 2026c already has
  British Columbia on permanent UTC-7).

### Trust fields

Each service stores `source_url`, a verbatim `source_snippet`, `last_verified_at` and `confidence`.
`last_verified_at` is the date of the **newest primary source that states the time**
(a bulletin's date, or the date an undated web page was read), not the date it was typed in.
The app must show this date and link to the source.

## Adding a new diocese

1. Insert the diocese with its IANA timezone:
   `insert into diocese (slug, name, timezone, directory_url) values ('hamilton', 'Diocese of Hamilton', 'America/Toronto', 'https://…');`
2. Add parishes from the diocese's **own** directory (never from aggregator sites). Geocode the
   church building, not the office if it's elsewhere. Set `timezone` on each parish.
3. Add services, from bulletins or parish websites, with source, snippet and verification date.
   (Phase 3 automates steps 2–3 through the crawler and review queue.)
4. Run `npm run occurrences`.

Hand-entered seed data lives in `supabase/seed.sql`, which shows the conventions.

## App behaviour notes

- **Parishes / Up next.** "Parishes" is sorted by distance (25 km). "Up next" lists occurrences in
  the next 7 days within 15 km, soonest first, including ones in progress.
- **Times not published.** With a service filter, parishes that don't publish that service still
  appear, after the others, with the notes they do publish (e.g. "before Mass") or
  "times aren't published online", plus a **Call to confirm** button.
- **Trust.** Anything last verified more than 90 days ago, or with confidence below 0.7, is labelled
  "not verified recently, please call to confirm". Parish pages list their sources.
- **Offline.** Every successful result is saved on the device. If the network fails, the last
  copy is shown with "You're offline. Showing results saved …".
- **Times** come from the server as parish-local wall-clock values (`local_date`, `local_start`,
  `local_end`), so the app never does timezone conversion.

## Privacy

- The app sends coordinates (rounded to about 100 m) only as query parameters. They are never
  stored, and the RPCs don't write anything.
- Postal codes are geocoded on the device.
- Favourites are stored only on the device.
