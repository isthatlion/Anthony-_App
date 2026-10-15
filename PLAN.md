# Parish Schedule Finder — Plan

Pilot: **Archdiocese of Toronto** (timezone `America/Toronto`, km, Canadian postal codes).
Dev backend: local Supabase (Docker). Extraction LLM: Claude API. Test device: Expo Go.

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
 │ seed → crawl → extract   │   │ review queue: extractions,     │
 │ (Claude, strict JSON) →  │   │ diffs vs. live, user reports;  │
 │ review queue → publish → │   │ approve / edit / reject        │
 │ regenerate occurrences   │   └────────────────────────────────┘
 └──────────────────────────┘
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

## Ingestion approach (Phase 3)

1. **Seed** the parish list from the archdiocese's own parish directory (primary source).
2. **Fetch** each parish website and bulletin: check robots.txt, send a crawler
   User-Agent with a contact address, wait at least 5 s between requests to the same
   host, send ETag/If-Modified-Since, and cache raw HTML/PDF content by hash.
3. **Locate** schedule content (HTML sections, PDF text), then **extract** it with Claude
   using tool use and a strict JSON schema mirroring `service`. Every item carries a
   confidence score and the verbatim source snippet.
4. **Diff** against live data. Unchanged items only get `last_verified_at` updated.
   New, changed or low-confidence items (< 0.85) go to the review queue.
5. **Re-crawl** weekly. If a page's content hash changes, flag that parish.

No data from aggregator apps or sites; only parishes and the archdiocese.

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
| 3 | Worker: directory seed, polite crawler, Claude extraction, review queue | Crawl 10–20 parishes end-to-end into the queue |
| 4 | Correction reports + admin web app (review extractions and reports) | Submit a report on the phone → approve it in admin → see the change |

Repo layout: `apps/mobile`, `apps/admin`, `workers/ingest`, `packages/shared`,
`supabase/` (migrations, seed, tests). npm workspaces.
