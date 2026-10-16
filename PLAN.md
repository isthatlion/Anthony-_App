# Anthony (formerly Parish Schedule Finder) — Plan

Pilot: **Archdiocese of Toronto** (timezone `America/Toronto`, km, Canadian postal codes).
Dev backend: local Supabase (Docker). Data entry: **manual**, through the admin site (decided 2026-10-15; no crawler or LLM extraction). Test device: Expo Go.

## Architecture

```
 ┌──────────────── Phone (Expo / React Native) ────────────────┐
 │  Location (on-device; coords rounded to ~100 m before use)   │
 │  Postal code → on-device geocoder (expo-location)            │
 │  Favourites + last results cached locally (AsyncStorage)     │
 └───────────────┬──────────────────────────────────────────────┘
                 │ HTTPS: Supabase RPC (read-only, anon key)
                 ▼
 ┌──────────────── Supabase (Postgres + PostGIS) ──────────────┐
 │ parish · service(RRULE) · schedule_exception                 │
 │ service_occurrence  ← materialised, rolling 60-day window    │
 │ correction_report · source_document · extraction             │
 │ RPC: nearby_parishes(), upcoming_services(), submit_report() │
 └──────▲───────────────────────────────▲───────────────────────┘
        │ service-role key               │ admin login (Supabase Auth)
 ┌──────┴──────────────────┐   ┌────────┴───────────────────────┐
 │ Worker (TypeScript, cron)│   │ Admin web (Vite + React)       │
 │ nightly: roll the 60-day │   │ manual entry: dioceses,        │
 │ occurrence window forward│   │ parishes, times, changes;      │
 └──────────────────────────┘   │ recomputes occurrences on save │
                                │ (+ user reports, Phase 4)      │
                                └────────────────────────────────┘
```

**Main design decision: how recurrence is expanded.** The RRULE plus the parish
timezone is the source of truth. One TypeScript module (`packages/shared/recurrence`,
using rrule + Luxon) expands each rule in *local wall-clock time* and converts each
occurrence to UTC. It then applies exceptions and writes rows to `service_occurrence`
for the next 60 days. That means "next confession near me" is a single indexed SQL
query (fast, well under 1 s). The DST and exception logic lives in one place with
thorough unit tests, and the app never parses RRULEs. Occurrences are regenerated
nightly and whenever a service changes.

## Data model (summary)

- `diocese` — id, name, slug, timezone, directory_url
- `parish` — id, diocese_id, name, address fields, postal_code, `location geography(Point)`,
  phone, website, timezone, languages[], is_active, last_verified_at
- `service` — id, parish_id, type (MASS|CONFESSION|ADORATION|ROSARY|OTHER), rrule,
  start_local (time), duration_min, language, notes, is_vigil, by_appointment,
  valid_from/valid_until (for summer schedules), source_url, source_snippet,
  last_verified_at, confidence (0–1), status (live|pending|retired)
- `schedule_exception` — parish_id, service_id (nullable = whole parish), date range,
  kind (CANCELLED|REPLACED|ADDED), replacement time, reason ("Holy Week", "Christmas")
- `service_occurrence` — service_id, parish_id, type, starts_at/ends_at (timestamptz), language;
  indexed on (type, starts_at)
- `correction_report` — parish_id, service_id?, message, proposed change (JSON),
  optional contact email, status (new|accepted|rejected|duplicate), moderator notes
- `source_document` / `extraction` (Phase 3) — url, fetched_at, content_hash, http metadata;
  extracted JSON, confidence, snippet, review status

Row-level security: the public (anon) role can read live data and insert reports
through an RPC only. Anything else requires the admin or service role.

## Data entry (Phase 3, manual)

Decided 2026-10-15: schedules change rarely, so they're entered and maintained by hand in the
admin site instead of being crawled.
- Admins (Supabase Auth users listed in `app_admin`) add dioceses and parishes and edit times
  through forms: day checkboxes, time pickers, monthly patterns, seasonal months or date ranges.
- One-off changes (cancellations, moved times, extra services) are entered as schedule exceptions.
- Saving recomputes that parish's upcoming dates in the browser, using the same `expandParish`
  code as the worker, and stores them atomically with `replace_parish_occurrences`.
- Each time records its source link, the source's wording, and when it was last checked. The
  parish list puts unchecked (90+ days) parishes first.

## Screens (mobile)

1. **Nearby** (home): location prompt or postal-code entry; service-type chips
   (All / Mass / Confession / Adoration / Rosary); toggle between "Parishes" (sorted by
   distance) and "Up next" (sorted by soonest start); List/Map switch.
2. **Map**: pins for the same result set; tap a pin to see a summary card.
3. **Parish detail**: name, address, small map, Call / Directions / Website buttons,
   weekly schedule grouped by type, language tags, notes, upcoming exceptions,
   "Last verified <date> · Source", "Report a wrong time".
4. **Report a correction**: a short form.
5. **Favourites**.
6. **About / data sources**.

## Milestones

| Phase | Deliverable | Runnable proof |
|---|---|---|
| 0 | Prerequisites, monorepo skeleton | `supabase start` works |
| 1 | Schema + RLS, recurrence module, ~10 hand-verified Toronto parishes, `nearby_parishes` / `upcoming_services` RPCs | `npm test` (Vitest: recurrence and DST) + `supabase test db` (pgTAP: geo queries) |
| 2 | Expo app: all screens above, offline cache, accessibility pass | Open in Expo Go on your phone |
| 3 | Admin web app for manual entry: dioceses, parishes (address lookup and map pin), times, schedule changes, preview, re-check workflow | Edit a time in admin → the app shows it |
| 4 | Correction reports from the app, reviewed in the admin site | Submit a report on the phone → fix it in admin → see the change |

Repo layout: `apps/mobile`, `apps/admin`, `workers/ingest`, `packages/shared`,
`supabase/` (migrations, seed, tests). npm workspaces.
