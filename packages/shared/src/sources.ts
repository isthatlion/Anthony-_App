/**
 * Bulletin links from URL patterns such as
 * `https://holynameto.archtoronto.org/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf`,
 * where the date is the bulletin's Sunday.
 */
import type { LocalDate } from './types.js';

function parts(d: LocalDate): [number, number, number] {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return [y, m, day];
}

function addDays(d: LocalDate, n: number): LocalDate {
  const [y, m, day] = parts(d);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
}

function weekday(d: LocalDate): number {
  const [y, m, day] = parts(d);
  return new Date(Date.UTC(y, m - 1, day)).getUTCDay(); // 0 = Sunday
}

/** Placeholders: {YYYY} {MM} {DD} (zero-padded) and {M} {D} (not padded). */
export function fillPattern(pattern: string, date: LocalDate): string {
  const [y, m, d] = parts(date);
  return pattern
    .replaceAll('{YYYY}', String(y))
    .replaceAll('{MM}', String(m).padStart(2, '0'))
    .replaceAll('{DD}', String(d).padStart(2, '0'))
    .replaceAll('{M}', String(m))
    .replaceAll('{D}', String(d));
}

export interface BulletinCandidate {
  sunday: LocalDate;
  label: string;
  url: string;
}

/**
 * The bulletins worth opening today, newest first: next Sunday's (parishes often post it from
 * Wednesday or Thursday), then the most recent Sunday's, then the one before.
 */
export function bulletinCandidates(pattern: string, today: LocalDate): BulletinCandidate[] {
  const dow = weekday(today);
  const lastSunday = addDays(today, -dow);
  const nextSunday = dow === 0 ? today : addDays(lastSunday, 7);
  const list: { sunday: LocalDate; label: string }[] = [];
  if (dow >= 3) list.push({ sunday: nextSunday, label: 'This coming Sunday' });
  list.push({ sunday: lastSunday, label: dow === 0 ? 'Today (Sunday)' : 'Last Sunday' });
  list.push({ sunday: addDays(lastSunday, -7), label: 'The Sunday before' });
  return list.map((x) => ({ ...x, url: fillPattern(pattern, x.sunday) }));
}
