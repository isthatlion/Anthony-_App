/**
 * Turning a bulletin reading into edits of a parish's regular times. Used by the weekly run (for
 * confident changes it publishes itself) and by the admin verification page (Approve), so both
 * make exactly the same edits.
 *
 * Times are compared as keys: "MASS SA 17:30" (type, weekday, start). Removing a key takes that
 * day out of the service that has it (retiring the service when no day is left); adding a key
 * adds the day to a service with the same type, time and language, or creates a new service.
 * Times tied to a Mass ("CONFESSION SA before 17:00") aren't applied here: those are edited on
 * the parish page.
 */

export const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;

export interface ServiceForChange {
  id: string;
  type: string;
  rrule: string | null;
  start_local: string | null;
  language: string | null;
}

export interface Addition {
  key: string;
  /** Minutes, when the bulletin gives an end ("4:00-4:45 pm"). */
  durationMin?: number | null;
  language?: string | null;
  /** The bulletin line it was read from. */
  line?: string | null;
}

export interface NewService {
  type: string;
  rrule: string;
  start_local: string;
  duration_min: number;
  language: string | null;
  is_vigil: boolean;
  source_snippet: string | null;
}

export interface ChangePlan {
  /** Services whose days change (a day added or taken out). */
  update: { id: string; rrule: string }[];
  /** Services with no day left. */
  retire: string[];
  insert: NewService[];
  /** Keys that can't be applied here (tied to a Mass, or not found). */
  skipped: string[];
}

export interface Key {
  type: string;
  day: string;
  time: string;
}

/** "MASS SA 17:30" → parts; null for times tied to a Mass. */
export function parseKey(key: string): Key | null {
  const m = /^([A-Z]+) (MO|TU|WE|TH|FR|SA|SU) (\d\d:\d\d)$/.exec(key);
  return m ? { type: m[1]!, day: m[2]!, time: m[3]! } : null;
}

function days(rrule: string | null): string[] | null {
  if (!rrule || !/FREQ=WEEKLY/.test(rrule)) return null;
  return /BYDAY=([A-Z,]+)/.exec(rrule)?.[1]?.split(',') ?? null;
}

function withDays(rrule: string, list: string[]): string {
  const sorted = WEEKDAYS.filter((d) => list.includes(d)).join(',');
  return rrule.replace(/BYDAY=[A-Z,]+/, `BYDAY=${sorted}`);
}

/** Usual length when the bulletin gives none: Sunday Mass an hour, weekday Mass half an hour, confession half an hour. */
export function usualDuration(type: string, day: string, time: string): number {
  if (type === 'MASS') return day === 'SU' || (day === 'SA' && time >= '15:00') ? 60 : 30;
  if (type === 'CONFESSION' || type === 'ROSARY') return 30;
  return 60;
}

export function planChanges(services: ServiceForChange[], add: Addition[], remove: string[]): ChangePlan {
  const plan: ChangePlan = { update: [], retire: [], insert: [], skipped: [] };
  // Working copy of each weekly service's days.
  const dayMap = new Map<string, string[]>();
  for (const s of services) {
    const d = days(s.rrule);
    if (d) dayMap.set(s.id, [...d]);
  }
  const time = (s: ServiceForChange) => s.start_local?.slice(0, 5) ?? null;

  for (const key of remove) {
    const k = parseKey(key);
    const s = k && services.find((x) => x.type === k.type && time(x) === k.time && dayMap.get(x.id)?.includes(k.day));
    if (!k || !s) {
      plan.skipped.push(key);
      continue;
    }
    dayMap.set(s.id, dayMap.get(s.id)!.filter((d) => d !== k.day));
  }

  const fresh = new Map<string, NewService & { days: string[] }>();
  for (const a of add) {
    const k = parseKey(a.key);
    if (!k) {
      plan.skipped.push(a.key);
      continue;
    }
    const language = a.language ?? null;
    const same = services.find((x) => x.type === k.type && time(x) === k.time && (x.language ?? null) === language && dayMap.has(x.id));
    if (same) {
      const list = dayMap.get(same.id)!;
      if (!list.includes(k.day)) list.push(k.day);
      continue;
    }
    // New services with the same type, time, language and length share one weekly rule.
    const duration = a.durationMin ?? usualDuration(k.type, k.day, k.time);
    const group = `${k.type}|${k.time}|${language}|${duration}`;
    const g = fresh.get(group) ?? {
      type: k.type, rrule: '', start_local: k.time, duration_min: duration, language,
      is_vigil: k.type === 'MASS' && k.day === 'SA' && k.time >= '15:00', source_snippet: a.line ?? null, days: [],
    };
    g.days.push(k.day);
    fresh.set(group, g);
  }

  for (const s of services) {
    const before = days(s.rrule);
    const after = dayMap.get(s.id);
    if (!before || !after) continue;
    if (!after.length) plan.retire.push(s.id);
    else if (after.length !== before.length || after.some((d) => !before.includes(d))) plan.update.push({ id: s.id, rrule: withDays(s.rrule!, after) });
  }
  for (const g of fresh.values()) {
    const { days: list, ...svc } = g;
    plan.insert.push({ ...svc, rrule: `FREQ=WEEKLY;BYDAY=${WEEKDAYS.filter((d) => list.includes(d)).join(',')}` });
  }
  return plan;
}
