/**
 * The small words of a schedule: days ("Mon–Fri", "Tuesday & Thursday", "Weekdays",
 * "First Friday"), times ("8 a.m.", "12:10pm", "9, 11 & 12:30 pm", "3:30–4:30"), languages and
 * "after the 8:00 Mass". Each finder returns where in the line it found what, so the line reader
 * can pair days with the times that follow them.
 */

export type Day = 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU';
export const WEEK: Day[] = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/** Lower-cases and evens out a line: dashes, "a.m.", "noon", odd spaces and bullets. */
export function normalize(line: string): string {
  return line
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‐‑‒–—―−]/g, '-')
    .replace(/[’‘`]/g, "'")
    .replace(/[•·▪●♦◆*]/g, ' ')
    .replace(/\b([ap])\.\s?m\.?/g, '$1m')
    .replace(/(\d)\s*([ap])\s?m\b/g, '$1 $2m')
    .replace(/(\d)\s*h\s*(\d\d)\b/g, '$1:$2')
    // French hours with no minutes: "à 16 h", "11h".
    .replace(/\b(\d{1,2})\s?h\b(?!\s*\d)/g, '$1:00')
    .replace(/(\d)\s+:\s*(\d\d)\b/g, '$1:$2')
    .replace(/(\d{1,2}[:.]\d{2})\s*noon\b/g, '$1 pm')
    .replace(/\bnoon\b/g, '12:00 pm')
    .replace(/\bmidday\b/g, '12:00 pm')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------------------------
// Days

// English (with the common typos parish pages contain: "Satruday", "Thrusday"…), then French,
// Spanish, Portuguese, Italian and Polish (bulletins of language parishes).
const TYPOS: Record<string, Day> = {
  monady: 'MO', mondy: 'MO', tusday: 'TU', tuseday: 'TU', teusday: 'TU', wedensday: 'WE', wednsday: 'WE', wenesday: 'WE',
  wendesday: 'WE', wedsday: 'WE', thrusday: 'TH', thurday: 'TH', thursay: 'TH', firday: 'FR', fridy: 'FR', frday: 'FR',
  satruday: 'SA', saturdy: 'SA', satuday: 'SA', saterday: 'SA', satureday: 'SA', sunady: 'SU', sundy: 'SU', snuday: 'SU',
};
const DAY_WORDS: [RegExp, Day][] = [
  [/^(mon(day)?s?|lundis?|lunes|segunda(-feira)?|luned[iì]|poniedzia[lł]ek)$/, 'MO'],
  [/^(tue(s(day)?)?s?|mardis?|martes|ter[cç]a(-feira)?|marted[iì]|wtorek)$/, 'TU'],
  [/^(wed(nesday)?s?|mercredis?|mi[eé]rcoles|quarta(-feira)?|mercoled[iì]|[sś]roda)$/, 'WE'],
  [/^(thu(r(s(day)?)?)?s?|jeudis?|jueves|quinta(-feira)?|gioved[iì]|czwartek)$/, 'TH'],
  [/^(fri(day)?s?|vendredis?|viernes|sexta(-feira)?|venerd[iì]|pi[aą]tek)$/, 'FR'],
  [/^(sat(urday)?s?|samedis?|s[aá]bados?|sabato|sobota)$/, 'SA'],
  [/^(sun(day)?s?|dimanches?|domingos?|domenica|niedziela)$/, 'SU'],
];
const DAY_ALT =
  `${Object.keys(TYPOS).map((t) => `${t}s?`).join('|')}|` +
  'mon(?:day)?s?|tue(?:s(?:day)?)?s?|wed(?:nesday)?s?|thu(?:r(?:s(?:day)?)?)?s?|fri(?:day)?s?|sat(?:urday)?s?|sun(?:day)?s?' +
  '|lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?|dimanches?' +
  '|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?' +
  '|segunda(?:-feira)?|ter[cç]a(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?' +
  '|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica' +
  '|poniedzia[lł]ek|wtorek|[sś]roda|czwartek|pi[aą]tek|sobota|niedziela';

export function dayOf(word: string): Day | null {
  const w = word.replace(/\.$/, '');
  const typo = TYPOS[w.replace(/s$/, '')];
  if (typo) return typo;
  for (const [re, d] of DAY_WORDS) if (re.test(w)) return d;
  return null;
}

function range(from: Day, to: Day): Day[] {
  const a = WEEK.indexOf(from);
  const b = WEEK.indexOf(to);
  return a <= b ? WEEK.slice(a, b + 1) : [...WEEK.slice(a), ...WEEK.slice(0, b + 1)];
}

export interface DaySpan {
  start: number;
  end: number;
  days: Day[];
  /** "First Friday" and the like: monthly, e.g. '1FR'. */
  monthly?: string;
  /** "Saturday vigil", "Sunday vigil" (said on Saturday evening). */
  vigil?: boolean;
}

const ORDINALS: Record<string, string> = { first: '1', '1st': '1', second: '2', '2nd': '2', third: '3', '3rd': '3', fourth: '4', '4th': '4', last: '-1' };

/** Day expressions in a normalized line, left to right. */
export function findDays(s: string): DaySpan[] {
  const out: DaySpan[] = [];
  const day = `(?:${DAY_ALT})\\.?`;
  const re = new RegExp(
    `(?<![a-zà-ÿ])(?:(first|1st|second|2nd|third|3rd|fourth|4th|last)\\s+(${day})` + // monthly
      `|(${day})\\s*(?:-|to|through|thru|until|au|à|a|al|do)\\s*(${day})` + // range
      `|(${day}(?:\\s*(?:,|&|and|/|\\+|\\s(?:et|e|y|i|und|oraz))\\s*${day})*)(\\s+vigil)?` + // one or a list ("Segunda, Quinta e Sexta-feira")
      `|(weekdays?|daily|every day|week ?ends?)|(vigil|vigile du samedi|vigile))(?![a-zà-ÿ])`,
    'g',
  );
  for (const m of s.matchAll(re)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (m[1]) out.push({ start, end, days: [dayOf(m[2]!)!], monthly: `${ORDINALS[m[1]]}${dayOf(m[2]!)}` });
    else if (m[3]) out.push({ start, end, days: range(dayOf(m[3])!, dayOf(m[4]!)!) });
    else if (m[5]) {
      const days = m[5].split(/\s*(?:,|&|\band\b|\/|\+|\s(?:et|e|y|i|und|oraz)\s)\s*/).map(dayOf).filter((d): d is Day => !!d);
      // "Sunday vigil" is the Saturday-evening Mass.
      if (m[6] && days.length === 1 && days[0] === 'SU') out.push({ start, end, days: ['SA'], vigil: true });
      else out.push({ start, end, days, vigil: !!m[6] || undefined });
    } else if (m[7]) {
      const w = m[7];
      if (w.startsWith('weekday')) out.push({ start, end, days: range('MO', 'FR') });
      else if (w === 'daily' || w === 'every day') out.push({ start, end, days: range('MO', 'SA') });
      else out.push({ start, end, days: ['SA', 'SU'] });
    } else if (m[8]) out.push({ start, end, days: ['SA'], vigil: true });
  }
  // "Monday" in "Monday, October 26" is a date, not a weekly day.
  return out;
}

// ---------------------------------------------------------------------------------------------
// Dates (a line about one date is an announcement or a change, not the weekly schedule)

// English, then French, Spanish, Portuguese and Italian month names.
const MONTH_WORDS: [string, number][] = [
  ['jan(?:uary)?|janvier|enero|janeiro|gennaio', 1], ['feb(?:ruary)?|f[eé]vrier|febrero|fevereiro|febbraio', 2],
  ['mar(?:ch)?|mars|marzo|mar[cç]o', 3], ['apr(?:il)?|avril|abril|aprile', 4], ['may|mai|mayo|maio|maggio', 5],
  ['june?|juin|junio|junho|giugno', 6], ['july?|juillet|julio|julho|luglio', 7], ['aug(?:ust)?|ao[uû]t|agosto', 8],
  ['sept?(?:ember)?|septembre|septiembre|setembro|settembre', 9], ['oct(?:ober)?|octobre|octubre|outubro|ottobre', 10],
  ['nov(?:ember)?|novembre|noviembre|novembro', 11], ['dec(?:ember)?|d[eé]cembre|diciembre|dezembro|dicembre', 12],
];
const MONTH_ALT = MONTH_WORDS.map(([alt]) => alt).join('|');
const monthOf = (w: string) => MONTH_WORDS.find(([alt]) => new RegExp(`^(?:${alt})$`).test(w))?.[1] ?? 0;

export interface DateSpan {
  start: number;
  end: number;
  month: number;
  day: number;
}

export function findDates(s: string): DateSpan[] {
  const out: DateSpan[] = [];
  const re = new RegExp(`(?<![a-zà-ÿ])(?:(${MONTH_ALT})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th|er)?\\b|(\\d{1,2})(?:st|nd|rd|th|er|º)?\\.?\\s+(?:of\\s+|de\\s+|di\\s+)?(${MONTH_ALT}))(?![a-zà-ÿ])`, 'g');
  for (const m of s.matchAll(re)) {
    const day = Number(m[2] ?? m[3]);
    if (day < 1 || day > 31) continue;
    out.push({ start: m.index!, end: m.index! + m[0].length, month: monthOf((m[1] ?? m[4])!), day });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Times

export interface TimeSpan {
  start: number;
  end: number;
  /** 'HH:MM', 24-hour. */
  time: string;
  /** For a range ("3:30-4:30 pm"): when it ends. */
  until?: string;
  /** False when am/pm had to be guessed. */
  sure: boolean;
}

interface RawTime {
  start: number;
  end: number;
  h: number;
  m: number;
  mer: 'am' | 'pm' | null;
}

// An ordinal ("21st") is checked right after the number, so "9:00 am St. Louis" keeps its "am".
const RAW_TIME = /(?<![\d:.$#/])(\d{1,2})(?:[:.](\d{2}))?(?!\s*(?:st|nd|rd|th)\b)(?:\s*(am|pm)\b)?(?![\d%]|:\d|\.\d|\s*(?:min|minutes|hours?|years?|people|%)\b)/g;

function rawTimes(s: string): RawTime[] {
  const out: RawTime[] = [];
  for (const m of s.matchAll(RAW_TIME)) {
    const h = Number(m[1]);
    const mm = m[2] ? Number(m[2]) : 0;
    const mer = (m[3] as 'am' | 'pm' | undefined) ?? null;
    // 24-hour times ("16h00", "19:30") are certain; otherwise 1-12.
    // …but "Exodus 22:20-26" is a Bible verse: a verse range has no minutes after the dash.
    const verse = /^\s*[-,]\s*\d{1,3}(?![\d:.h])/.test(s.slice(m.index! + m[0].length));
    if (h >= 13 && h <= 23 && m[2] && !mer && !verse && mm % 5 === 0) {
      out.push({ start: m.index!, end: m.index! + m[0].length, h: h - 12, m: mm, mer: 'pm' });
      continue;
    }
    if (h < 1 || h > 12 || mm > 59) continue;
    // A bare number ("44", "5") is a time only beside other times: kept for list handling below.
    out.push({ start: m.index!, end: m.index! + m[0].length, h, m: mm, mer });
  }
  return out;
}

function to24(h: number, mer: 'am' | 'pm'): number {
  return mer === 'am' ? (h === 12 ? 0 : h) : h === 12 ? 12 : h + 12;
}

const hhmm = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

/** Church-time guess for "9" or "4:30" written without am/pm: 7–11 morning, 12 noon, 1–6 afternoon/evening. */
function guess(h: number): 'am' | 'pm' {
  return h >= 7 && h <= 11 ? 'am' : 'pm';
}

/**
 * Times in a normalized line. Lists share am/pm ("8:30 & 10:30 am"), ranges become one span
 * ("3:30-4:30 pm", "8:30 am to 12:00 pm"), and a bare number counts only when it sits in a list
 * with a real time ("9, 11 & 12:30 pm"), never alone ("44", "room 5").
 */
export function findTimes(s: string): TimeSpan[] {
  const raw = rawTimes(s);
  // Group neighbours separated only by list or range words.
  type Group = { items: RawTime[]; joins: string[] };
  const groups: Group[] = [];
  for (const r of raw) {
    const g = groups[groups.length - 1];
    const prev = g?.items[g.items.length - 1];
    const between = prev ? s.slice(prev.end, r.start) : null;
    if (g && between !== null && /^\s*(?:,|&|and|-|to|until|till|or|\/|;)?\s*$/.test(between)) {
      g.items.push(r);
      g.joins.push(between.trim());
    } else groups.push({ items: [r], joins: [] });
  }

  const out: TimeSpan[] = [];
  for (const g of groups) {
    const real = g.items.some((r) => r.mer || r.m || /:\d\d/.test(s.slice(r.start, r.end)));
    if (!real) continue;
    // Fill missing am/pm from the next explicit one when that keeps times in order; else guess.
    const mers: ('am' | 'pm' | null)[] = g.items.map((r) => r.mer);
    for (let i = g.items.length - 2; i >= 0; i--) {
      if (mers[i] || !mers[i + 1]) continue;
      const next = to24(g.items[i + 1]!.h, mers[i + 1]!) * 60 + g.items[i + 1]!.m;
      const mine = to24(g.items[i]!.h, mers[i + 1]!) * 60 + g.items[i]!.m;
      if (mine <= next) mers[i] = mers[i + 1]!;
    }
    const times = g.items.map((r, i) => ({ r, mer: mers[i] ?? guess(r.h), sure: !!mers[i] }));
    for (let i = 0; i < times.length; i++) {
      const t = times[i]!;
      const join = g.joins[i] ?? '';
      const next = times[i + 1];
      const value = hhmm(to24(t.r.h, t.mer), t.r.m);
      if (next && /^(?:-|to|until|till)$/.test(join)) {
        // A range: "3:30-4:30 pm" — the start takes the end's am/pm if that keeps it earlier.
        let startMer = t.mer;
        if (!t.r.mer && next.r.mer) {
          const asEnd = to24(t.r.h, next.mer) * 60 + t.r.m;
          const endMin = to24(next.r.h, next.mer) * 60 + next.r.m;
          startMer = asEnd < endMin ? next.mer : guess(t.r.h);
        }
        out.push({
          start: t.r.start, end: next.r.end, time: hhmm(to24(t.r.h, startMer), t.r.m),
          until: hhmm(to24(next.r.h, next.mer), next.r.m), sure: t.sure || !!next.r.mer,
        });
        i++;
      } else out.push({ start: t.r.start, end: t.r.end, time: value, sure: t.sure });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// "after the 8:00 am Mass", "before each Mass", "following the 12:10 Mass"

export interface Relative {
  start: number;
  end: number;
  relation: 'after' | 'before';
  /** The Mass it hangs on, when the line says which. */
  anchor: string | null;
}

export function findRelative(s: string): Relative[] {
  const out: Relative[] = [];
  const re = /\b(after|following|before|prior to)\s+(?:the\s+|each\s+|every\s+|all\s+(?:the\s+)?)?(?:(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)\s+)?(?:morning\s+|evening\s+|weekday\s+|daily\s+|sunday\s+|saturday\s+)?masse?s?\b/g;
  for (const m of s.matchAll(re)) {
    const anchor = m[2] ? findTimes(m[2])[0]?.time ?? null : null;
    out.push({ start: m.index!, end: m.index! + m[0].length, relation: /before|prior/.test(m[1]!) ? 'before' : 'after', anchor });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Languages

const LANGUAGES: [RegExp, string][] = [
  [/\b(english|inglese|anglais)\b/, 'en'], [/\b(italian|italiano)\b/, 'it'], [/\b(spanish|español|espanol|hispanic)\b/, 'es'],
  [/\b(polish|polski|polsku|polskim)\b/, 'pl'], [/\b(portuguese|português|portugues)\b/, 'pt'], [/\b(french|français|francais)\b/, 'fr'],
  [/\b(mandarin)\b/, 'zh'], [/\b(cantonese)\b/, 'yue'], [/\b(chinese)\b/, 'zh'], [/\b(latin|tridentine|extraordinary form)\b/, 'la'],
  [/\b(vietnamese)\b/, 'vi'], [/\b(tagalog|filipino)\b/, 'tl'], [/\b(tamil)\b/, 'ta'], [/\b(malayalam)\b/, 'ml'], [/\b(korean)\b/, 'ko'],
  [/\b(croatian)\b/, 'hr'], [/\b(hungarian)\b/, 'hu'], [/\b(lithuanian)\b/, 'lt'], [/\b(slovenian)\b/, 'sl'], [/\b(slovak)\b/, 'sk'],
  [/\b(arabic)\b/, 'ar'], [/\b(ukrainian)\b/, 'uk'], [/\b(german)\b/, 'de'], [/\b(maltese)\b/, 'mt'], [/\b(igbo)\b/, 'ig'],
  [/\b(albanian)\b/, 'sq'], [/\b(czech)\b/, 'cs'], [/\b(urdu)\b/, 'ur'], [/\b(tigrinya)\b/, 'ti'], [/\b(swahili)\b/, 'sw'],
];

export interface LanguageSpan {
  start: number;
  code: string;
}

export function findLanguages(s: string): LanguageSpan[] {
  const out: LanguageSpan[] = [];
  for (const [re, code] of LANGUAGES) {
    for (const m of s.matchAll(new RegExp(re.source, 'g'))) out.push({ start: m.index!, code });
  }
  return out.sort((a, b) => a.start - b.start);
}
