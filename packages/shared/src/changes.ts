/**
 * "What changed since you last looked" for saved parishes. The app keeps a readable snapshot of
 * each saved parish's schedule on the phone and compares it with the current one. Nothing about
 * the user is sent anywhere; this stands in for push alerts until the app has them.
 */
import { formatShortDate, formatTime, weeklySchedule, type ScheduleService } from './display';
import { t } from './strings';
import type { ExceptionKind, LocalDate, LocalTime, ServiceType } from './types';

export interface SnapshotEntry {
  /** What the line is about, e.g. "Confession · Saturday". Same key + different text = changed. */
  key: string;
  text: string;
  /** Lines about dated events disappear once the date passes; that isn't a "change". */
  until: LocalDate | null;
}

export interface Snapshot {
  v: 1;
  takenAt: string;
  entries: SnapshotEntry[];
}

export interface SnapshotInput {
  services: (ScheduleService & { seasonId?: string | null })[];
  exceptions: {
    kind: ExceptionKind;
    startDate: LocalDate;
    endDate: LocalDate;
    startLocal: LocalTime | null;
    serviceType: ServiceType | null;
    reason: string | null;
  }[];
  seasons: { id: string; name: string; startDate: LocalDate; endDate: LocalDate }[];
}

export function takeSnapshot(input: SnapshotInput, today: LocalDate, takenAt: string): Snapshot {
  const entries: SnapshotEntry[] = [];

  for (const section of weeklySchedule(input.services.filter((s) => !s.seasonId))) {
    for (const row of section.rows) {
      if (row.entries.length) {
        entries.push({
          key: `${section.title} · ${row.label}`,
          text: row.entries.map((e) => e.time + (e.note ? ` (${e.note})` : '')).join(', '),
          until: null,
        });
      } else {
        entries.push({ key: `${section.title} · ${row.label}`, text: row.label, until: null });
      }
    }
  }

  for (const x of input.exceptions.filter((e) => e.endDate >= today)) {
    const when = x.startDate === x.endDate ? formatShortDate(x.startDate) : `${formatShortDate(x.startDate)} – ${formatShortDate(x.endDate)}`;
    const what =
      x.kind === 'CANCELLED'
        ? `Cancelled${x.reason ? `: ${x.reason}` : ''}`
        : x.kind === 'REPLACED'
          ? `Moved to ${formatTime(x.startLocal!)}${x.reason ? `: ${x.reason}` : ''}`
          : `Extra ${x.serviceType ? x.serviceType.toLowerCase() : 'service'} at ${formatTime(x.startLocal!)}${x.reason ? `: ${x.reason}` : ''}`;
    entries.push({ key: `${when} · ${what}`, text: what, until: x.endDate });
  }

  for (const s of input.seasons.filter((x) => x.endDate >= today)) {
    const own = input.services.filter((x) => x.seasonId === s.id);
    const rows = weeklySchedule(own).flatMap((sec) =>
      sec.rows.map((r) => `${sec.title} ${r.label} ${r.entries.map((e) => e.time).join(', ')}`.trim()),
    );
    entries.push({
      key: `${s.name}`,
      text: rows.length ? rows.join('; ') : t.schedule.tba,
      until: s.endDate,
    });
  }

  return { v: 1, takenAt, entries };
}

export interface Change {
  kind: 'new' | 'changed' | 'removed';
  key: string;
  before: string | null;
  after: string | null;
}

/** Differences between the last snapshot the user saw and the current one. */
export function diffSnapshots(before: Snapshot, after: Snapshot, today: LocalDate): Change[] {
  const prev = new Map(before.entries.map((e) => [e.key, e]));
  const next = new Map(after.entries.map((e) => [e.key, e]));
  const out: Change[] = [];
  for (const [key, e] of next) {
    const old = prev.get(key);
    if (!old) out.push({ kind: 'new', key, before: null, after: e.text });
    else if (old.text !== e.text) out.push({ kind: 'changed', key, before: old.text, after: e.text });
  }
  for (const [key, e] of prev) {
    if (next.has(key)) continue;
    if (e.until && e.until < today) continue; // a dated event that has simply passed
    out.push({ kind: 'removed', key, before: e.text, after: null });
  }
  return out;
}

/** One readable line per change. */
export function describeChange(c: Change): string {
  if (c.kind === 'changed') return t.changes.changed(c.key, c.before, c.after);
  if (c.kind === 'new') return t.changes.added(c.key, c.key.endsWith(c.after ?? '') ? null : c.after);
  return t.changes.removed(c.key, c.before && !c.key.endsWith(c.before) ? c.before : null);
}
