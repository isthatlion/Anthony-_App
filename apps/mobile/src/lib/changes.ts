import { describeChange, diffSnapshots, takeSnapshot, type Snapshot } from '@parish/shared/changes';
import { deviceLocalDate } from '@parish/shared/display';
import { fetchParish, type ParishDetail } from './api';
import type { Favourite } from './favourites';
import { readJson, writeJson } from './storage';

/** Readable schedule changes at one saved parish since the user last acknowledged them. */
export interface ParishChanges {
  slug: string;
  name: string;
  lines: string[];
  /** The current snapshot; saved when the user taps "Got it". */
  current: Snapshot;
}

const key = (slug: string) => `snapshot:v1:${slug}`;

function snapshotOf(p: ParishDetail, now: Date): Snapshot {
  const today = deviceLocalDate(now);
  return takeSnapshot(
    {
      services: p.service.map((s) => ({
        type: s.type, rrule: s.rrule, startLocal: s.start_local, durationMin: s.duration_min, language: s.language,
        notes: s.notes, isVigil: s.is_vigil, byAppointment: s.by_appointment, validFrom: s.valid_from,
        validUntil: s.valid_until, seasonId: s.season_id,
      })),
      exceptions: p.schedule_exception.map((e) => ({
        kind: e.kind, startDate: e.start_date, endDate: e.end_date, startLocal: e.start_local?.slice(0, 5) ?? null,
        serviceType: e.service_type, reason: e.reason,
      })),
      seasons: p.schedule_season.map((s) => ({ id: s.id, name: s.name, startDate: s.start_date, endDate: s.end_date })),
    },
    today,
    now.toISOString(),
  );
}

/**
 * Loads each saved parish (which also keeps it available offline) and compares its schedule
 * with what the user last saw. The first time a parish is seen, its snapshot becomes the baseline.
 */
export async function checkSavedChanges(favourites: Favourite[], now = new Date()): Promise<ParishChanges[]> {
  const today = deviceLocalDate(now);
  const results = await Promise.all(
    favourites.map(async (f): Promise<ParishChanges | null> => {
      try {
        const { data } = await fetchParish(f.slug);
        const current = snapshotOf(data, now);
        const seen = await readJson<Snapshot>(key(f.slug));
        if (!seen) {
          await writeJson(key(f.slug), current);
          return null;
        }
        const lines = diffSnapshots(seen, current, today).map(describeChange);
        return lines.length ? { slug: f.slug, name: f.name, lines, current } : null;
      } catch {
        return null; // offline and never loaded: nothing to compare yet
      }
    }),
  );
  return results.filter((r): r is ParishChanges => r !== null);
}

export async function acknowledgeChanges(c: ParishChanges): Promise<void> {
  await writeJson(key(c.slug), c.current);
}

/** Called when a parish is removed from Saved, so saving it again starts fresh. */
export async function forgetSnapshot(slug: string): Promise<void> {
  await writeJson(key(slug), null);
}
