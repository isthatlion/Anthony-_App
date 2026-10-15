/**
 * Converts between the admin form ("which days, what time") and the stored RRULE, so
 * nobody has to type RRULE syntax. Anything the form can't express round-trips as
 * `custom` and is edited as raw text.
 */
import { validateRrule } from './recurrence.js';
import type { LocalTime } from './types.js';

export const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
export type Day = (typeof DAYS)[number];
export const DAY_NAMES: Record<Day, string> = {
  MO: 'Monday', TU: 'Tuesday', WE: 'Wednesday', TH: 'Thursday', FR: 'Friday', SA: 'Saturday', SU: 'Sunday',
};
export const ORDINAL_NAMES: Record<string, string> = { '1': 'First', '2': 'Second', '3': 'Third', '4': 'Fourth', '-1': 'Last' };
export type Ordinal = 1 | 2 | 3 | 4 | -1;

export type Pattern =
  /** Every week on these days, optionally only in some months (1–12). */
  | { kind: 'weekly'; days: Day[]; months: number[] }
  /** e.g. First Friday of every month. */
  | { kind: 'monthly'; ordinal: Ordinal; day: Day; months: number[] }
  /** No fixed time: "by appointment", "before Mass". Shown on the parish page only. */
  | { kind: 'none' }
  /** Anything else; edited as raw RRULE text. */
  | { kind: 'custom'; rrule: string };

function withMonths(base: string, months: number[]): string {
  return months.length ? `${base};BYMONTH=${[...months].sort((a, b) => a - b).join(',')}` : base;
}

export function patternToRrule(p: Pattern): string | null {
  switch (p.kind) {
    case 'none':
      return null;
    case 'custom':
      return p.rrule.trim();
    case 'weekly': {
      const days = DAYS.filter((d) => p.days.includes(d));
      if (!days.length) throw new Error('Choose at least one day.');
      return withMonths(`FREQ=WEEKLY;BYDAY=${days.join(',')}`, p.months);
    }
    case 'monthly':
      return withMonths(`FREQ=MONTHLY;BYDAY=${p.ordinal}${p.day}`, p.months);
  }
}

export function rruleToPattern(rrule: string | null): Pattern {
  if (!rrule) return { kind: 'none' };
  const parts = new Map(
    rrule.split(';').filter(Boolean).map((kv) => {
      const [k, v = ''] = kv.split('=');
      return [k!.toUpperCase(), v.toUpperCase()] as const;
    }),
  );
  const known = new Set(['FREQ', 'BYDAY', 'BYMONTH']);
  if ([...parts.keys()].some((k) => !known.has(k))) return { kind: 'custom', rrule };
  const months = (parts.get('BYMONTH') ?? '').split(',').filter(Boolean).map(Number);
  const tokens = (parts.get('BYDAY') ?? '').split(',').filter(Boolean);

  if (parts.get('FREQ') === 'WEEKLY' && tokens.length && tokens.every((t) => (DAYS as readonly string[]).includes(t))) {
    return { kind: 'weekly', days: tokens as Day[], months };
  }
  if (parts.get('FREQ') === 'MONTHLY' && tokens.length === 1) {
    const m = /^(-1|[1-4])(MO|TU|WE|TH|FR|SA|SU)$/.exec(tokens[0]!);
    if (m) return { kind: 'monthly', ordinal: Number(m[1]) as Ordinal, day: m[2] as Day, months };
  }
  return { kind: 'custom', rrule };
}

function toMinutes(t: LocalTime): number {
  const [h, m] = t.split(':').map(Number);
  return h! * 60 + m!;
}

/** End time for a start + duration, wrapping past midnight. */
export function endTime(start: LocalTime, durationMin: number): LocalTime {
  const total = (toMinutes(start) + durationMin) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** Minutes from start to end; an end earlier than the start means the next day. */
export function durationBetween(start: LocalTime, end: LocalTime): number {
  const d = toMinutes(end) - toMinutes(start);
  return d > 0 ? d : d + 1440;
}

/** Problems with a service form, in plain language (empty = OK). */
export function checkServiceForm(f: {
  pattern: Pattern;
  startLocal: string;
  durationMin: number;
  notes: string;
  validFrom: string | null;
  validUntil: string | null;
}): string[] {
  const out: string[] = [];
  if (f.pattern.kind === 'none') {
    if (!f.notes.trim()) out.push('Without a fixed time, add a note such as "By appointment" or "Before each Mass".');
    return out;
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.startLocal)) out.push('Enter a start time.');
  if (!(f.durationMin > 0 && f.durationMin <= 1440)) out.push('The end time must be after the start time.');
  if (f.pattern.kind === 'weekly' && !f.pattern.days.length) out.push('Choose at least one day.');
  if (f.validFrom && f.validUntil && f.validUntil < f.validFrom) out.push('"Until" must be after "From".');
  if (f.pattern.kind === 'custom') {
    out.push(...validateRrule(f.pattern.rrule, f.validFrom));
  }
  return out;
}
