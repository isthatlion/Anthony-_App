/**
 * Anthony's own AI, step 1: training examples.
 *
 * The AI learns to answer one question for every time printed in a bulletin: is this a time of
 * the parish's weekly schedule, and if so, which service and on which days? ("9:00 am" on a line
 * may be Sunday Mass, office hours, a bingo night, or a one-off concert.)
 *
 * Nobody labels examples by hand. The answers come from what we already know: the parish's
 * times on file. A time in the bulletin that matches a time on file, on a day the bulletin gives
 * for it, is a schedule time; a time that matches nothing on file is not. Anything in between
 * (the time is on file but the bulletin gives no day near it) is left out rather than guessed.
 * Our records are not perfect (that's why the AI exists), so a few labels are wrong; the AI
 * learns from the many that are right, and confirmed readings and people's corrections later
 * become examples too.
 *
 * The labels never come from the rule reader: the AI must not simply learn to copy it.
 */
import { findDays, findTimes, normalize, type Day } from '@parish/reader/tokens';

export type Service = 'MASS' | 'CONFESSION' | 'ADORATION' | 'ROSARY';
export const SERVICES: Service[] = ['MASS', 'CONFESSION', 'ADORATION', 'ROSARY'];

export interface Example {
  /** Which parish and bulletin (examples of one parish stay on one side of the train/test split). */
  parish: string;
  page: number;
  /** 1-based line number on the page. */
  line: number;
  /** The line as printed, and a few lines around it for context. */
  text: string;
  before: string[];
  after: string[];
  /** The time as printed on the line (character positions in the normalized line) and its value. */
  start: number;
  end: number;
  time: string;
  /** Days written on this line, or else on the nearest line above that has days (and how far up). */
  days: Day[];
  daysFrom: number;
  /** The answer, or null when the example is too unsure to learn from. */
  label: Label | null;
}

export type Label =
  | { schedule: false }
  | { schedule: true; service: Service; days: Day[] };

export interface LabelOptions {
  /** How many lines above a time may give its days (Mass intentions put the day on a header line). */
  lookBack?: number;
  /** Lines of context kept on each side. */
  context?: number;
}

/** "MASS SU 09:00" → service, day and time (keys for times tied to a Mass are skipped). */
function parseKey(k: string): { service: Service; day: Day; time: string } | null {
  const m = /^([A-Z]+) ([A-Z]{2}) (\d\d:\d\d)$/.exec(k);
  return m ? { service: m[1] as Service, day: m[2] as Day, time: m[3]! } : null;
}

/**
 * Training examples from one bulletin: one per time printed in it.
 * `onFile`: the parish's weekly times, as the reader writes them ("MASS SU 09:00").
 */
export function examplesFrom(parish: string, pages: string[][], onFile: Set<string>, opts: LabelOptions = {}): Example[] {
  const lookBack = opts.lookBack ?? 8;
  const context = opts.context ?? 3;
  const keys = [...onFile].map(parseKey).filter((k): k is NonNullable<ReturnType<typeof parseKey>> => !!k);
  const timesOnFile = new Set(keys.map((k) => k.time));
  const out: Example[] = [];
  pages.forEach((lines, p) => {
    const norm = lines.map(normalize);
    norm.forEach((s, i) => {
      const times = findTimes(s);
      if (!times.length) return;
      // Days on the line, else on the nearest line above with days.
      let days = findDays(s).filter((d) => !d.monthly).flatMap((d) => d.days);
      let daysFrom = 0;
      for (let up = 1; !days.length && up <= lookBack && i - up >= 0; up++) {
        const above = findDays(norm[i - up]!).filter((d) => !d.monthly).flatMap((d) => d.days);
        if (above.length) {
          days = above;
          daysFrom = up;
        }
      }
      days = [...new Set(days)];
      for (const t of times) {
        let label: Label | null;
        if (!timesOnFile.has(t.time)) label = { schedule: false };
        else {
          // On file at this time, on days the bulletin gives here: which service, which days.
          const match = keys.filter((k) => k.time === t.time && days.includes(k.day));
          const services = [...new Set(match.map((k) => k.service))];
          label = services.length === 1
            ? { schedule: true, service: services[0]!, days: [...new Set(match.map((k) => k.day))].sort() as Day[] }
            : null; // no day given, or two services at the same time: too unsure
        }
        out.push({
          parish, page: p + 1, line: i + 1, text: lines[i]!,
          before: lines.slice(Math.max(0, i - context), i), after: lines.slice(i + 1, i + 1 + context),
          start: t.start, end: t.end, time: t.time, days, daysFrom, label,
        });
      }
    });
  });
  return doubtNegatives(out);
}

/** Words naming a service, in the bulletins' languages (only to doubt a "not on file" answer). */
const SERVICE_WORDS = /\b(mass(es)?|messes?|messa|misas?|missas?|msz[ay]|liturg|eucharist|confess|reconcil|adoration|holy hour|benediction|rosary|chapelet|rosario|qurbana)/i;
/** A Mass intention line: "8:30 AM  Ireneo Nery (†)". */
const INTENTION = /[†✝+]|\b(rip|r\.i\.p|deceased|for the (people|souls|repose)|intentions?|souls in purgatory|thanksgiving)\b/i;

/**
 * A time missing from our records may still be a schedule time our records lack (a new Mass, a
 * confession time never entered): exactly what the AI must learn to notice. So "not a schedule
 * time" is kept only when nothing suggests otherwise; it becomes unsure when the line names a
 * service or a Mass intention, has a schedule time beside it, or sits next to a line of the
 * same shape that has one (another row of the same list).
 */
function doubtNegatives(examples: Example[]): Example[] {
  const shape = (t: string) => normalize(t).replace(/[a-zà-ÿ]+/g, 'a').replace(/\d+/g, '0').slice(0, 6);
  const positive = new Map<string, Example[]>();
  for (const e of examples) if (e.label?.schedule) positive.set(`${e.page}:${e.line}`, [...(positive.get(`${e.page}:${e.line}`) ?? []), e]);
  return examples.map((e) => {
    if (!e.label || e.label.schedule) return e;
    const sameLine = positive.has(`${e.page}:${e.line}`);
    const neighbour = [e.line - 1, e.line + 1].some((n) => (positive.get(`${e.page}:${n}`) ?? []).some((p) => shape(p.text) === shape(e.text)));
    return sameLine || neighbour || SERVICE_WORDS.test(e.text) || INTENTION.test(e.text) ? { ...e, label: null } : e;
  });
}

/** Puts each parish on the training or the test side, the same way every time (about 1 in 5 for testing). */
export function isTestParish(parish: string): boolean {
  let h = 2166136261;
  for (const c of parish) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h % 5 === 0;
}
