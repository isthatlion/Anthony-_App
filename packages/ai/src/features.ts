/**
 * What the AI looks at for one time in a bulletin: the words of its line, the words right before
 * and after the time, the lines around it, the shape of the line, and every day name nearby with
 * where it sits. Each becomes a "feature" (a short string such as "near:after:mass"); the model
 * learns how much each one matters. Nothing here decides anything: it only describes.
 *
 * Features are hashed into a fixed number of slots, so words never seen in training (a new
 * language, a new parish's phrasing) still have a place.
 */
import { findDates, findDays, findLanguages, findTimes, normalize, WEEK, type Day } from '@parish/reader/tokens';

export interface TimeInContext {
  text: string;
  before: string[];
  after: string[];
  headings?: string[];
  /** Where the time sits in the normalized line. */
  start: number;
  end: number;
  time: string;
  days: Day[];
  daysFrom: number;
}

/** Words with digits evened out ("9:00" → "0:00"), so the model learns shapes, not numbers. */
function words(s: string): string[] {
  return normalize(s)
    .replace(/\d+/g, '0')
    .split(/[^a-zà-ÿ0:']+/)
    .filter((w) => w && w !== "'");
}

const bucket = (n: number, edges: number[]) => edges.findIndex((e) => n <= e) === -1 ? edges.length : edges.findIndex((e) => n <= e);

/** Features of a time for deciding whether it's a schedule time and which service. */
export function timeFeatures(x: TimeInContext): string[] {
  const s = normalize(x.text);
  const f: string[] = ['bias'];
  const ws = words(x.text);
  for (const w of ws) f.push(`w:${w}`);
  for (let i = 0; i + 1 < ws.length; i++) f.push(`ww:${ws[i]}_${ws[i + 1]}`);
  // Right before and after the time, by distance.
  const left = words(s.slice(0, x.start)).slice(-4).reverse();
  const right = words(s.slice(x.end)).slice(0, 4);
  left.forEach((w, i) => f.push(`l${Math.min(i, 2)}:${w}`));
  right.forEach((w, i) => f.push(`r${Math.min(i, 2)}:${w}`));
  if (!left.length) f.push('starts-with-time');
  if (!right.length) f.push('ends-with-time');
  // The lines around it: nearest first.
  [...x.before].reverse().forEach((line, i) => {
    for (const w of new Set(words(line))) f.push(`b${i}:${w}`);
    if (!findTimes(normalize(line)).length) f.push(`b${i}:no-time`);
    if (normalize(line).length < 30) f.push(`b${i}:short`);
  });
  // The section it's in: the nearest headings above.
  (x.headings ?? []).forEach((line, i) => {
    for (const w of new Set(words(line))) f.push(`h${i}:${w}`);
  });
  x.after.slice(0, 2).forEach((line, i) => {
    for (const w of new Set(words(line))) f.push(`a${i}:${w}`);
  });
  // The time itself.
  const h = Number(x.time.slice(0, 2));
  const m = x.time.slice(3);
  f.push(`hour:${h}`, `min:${['00', '30'].includes(m) ? m : ['15', '45'].includes(m) ? 'quarter' : 'other'}`);
  const times = findTimes(s);
  const me = times.find((t) => t.start === x.start);
  if (me?.until) f.push(`range:${bucket((Number(me.until.slice(0, 2)) * 60 + Number(me.until.slice(3))) - (h * 60 + Number(m)), [30, 60, 120, 240])}`);
  if (me && !me.sure) f.push('ampm-guessed');
  f.push(`times-on-line:${bucket(times.length, [1, 2, 3])}`);
  f.push(`time-index:${Math.min(times.findIndex((t) => t.start === x.start), 3)}`);
  // The line's shape.
  f.push(`len:${bucket(s.length, [15, 30, 50, 80, 120])}`);
  if (findDates(s).length) f.push('has-date');
  if (/[†✝+]/.test(x.text)) f.push('has-cross');
  if (/\(/.test(x.text)) f.push('has-bracket');
  if (/^[A-ZÀ-Ý\s\d:.,&-]{6,}$/.test(x.text.trim())) f.push('all-caps');
  for (const l of findLanguages(s)) f.push(`lang:${l.code}`);
  // Days.
  f.push(`days-from:${bucket(x.daysFrom, [0, 1, 2, 4])}`, `days-count:${bucket(x.days.length, [0, 1, 2, 5])}`);
  return f;
}

/** Features for whether day `d` goes with this time: is it written nearby, and where. */
export function dayFeatures(x: TimeInContext, d: Day): string[] {
  const s = normalize(x.text);
  const f: string[] = ['bias', `day:${d}`];
  const spans = findDays(s).filter((sp) => !sp.monthly && sp.days.includes(d));
  if (!spans.length) {
    f.push(x.daysFrom ? `above:${bucket(x.daysFrom, [1, 2, 4])}` : 'absent');
    if (x.days.includes(d)) f.push(`above-has:${x.days.length > 1 ? 'list' : 'one'}`);
    return f;
  }
  const times = findTimes(s);
  for (const sp of spans) {
    const before = sp.end <= x.start;
    // Other times between the day and this time.
    const between = times.filter((t) => (before ? t.start >= sp.end && t.end <= x.start : t.start >= x.end && t.end <= sp.start)).length;
    f.push(`${before ? 'before' : 'after'}:${Math.min(between, 2)}`);
    f.push(`span:${sp.days.length > 1 ? 'list' : 'one'}`);
    const gap = before ? s.slice(sp.end, x.start) : s.slice(x.end, sp.start);
    for (const w of words(gap).slice(0, 3)) f.push(`gap:${w}`);
    if (/\bexcept|no (mass )?on|not on\b/.test(s.slice(Math.max(0, sp.start - 15), sp.start))) f.push('excepted');
    if (/\(\s*$/.test(s.slice(0, sp.start))) f.push('in-brackets');
  }
  // Is a closer day (a different one) between this day and the time?
  const all = findDays(s).filter((sp) => !sp.monthly);
  const mine = spans[spans.length - 1]!;
  if (all.some((o) => !o.days.includes(d) && o.start > mine.end && o.end <= x.start)) f.push('another-day-closer');
  return f;
}

export const DAYS: Day[] = WEEK;
