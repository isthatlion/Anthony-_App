/**
 * Reads times written relative to a Mass and turns them into links the database can schedule:
 *   "Monday to Friday, following the 12:10 PM Mass"         → adoration after that Mass, Mon–Fri
 *   "Confessions 30 minutes before each Mass."               → confession before every Mass
 *   (a Mass note) "Eucharistic Adoration after this Mass, and concludes with Benediction at 10:30 am."
 *   (a Mass note) "First Saturday, after Mass, Adoration of the Blessed Sacrament until 4 pm."
 *
 * Only clear wording is linked; anything vague ("Confession during Eucharistic Adoration") is
 * left as text. The database works out the clock time (see migration 20261025000001).
 */
import type { ServiceType } from './types';

export interface MassForLinking {
  /** Any stable key: a database id, or an index. */
  key: string;
  rrule: string;
  /** `HH:MM` */
  startLocal: string;
}

export interface LinkedTime {
  type: ServiceType;
  relation: 'before' | 'after';
  /** The Mass it's linked to. */
  massKey: string;
  /** The days it happens: the Mass's days, narrowed by the wording ("Monday to Friday", "First Saturday"). */
  rrule: string;
  /** Before: minutes before Mass. After: null (starts when Mass ends). */
  offsetMin: number | null;
  /** `HH:MM`, when the wording gives an end ("until 4 pm", "Benediction at 10:30 am"). */
  endLocal: string | null;
  /** The wording it came from. */
  text: string;
}

const DAY_ORDER = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const DAY_WORDS: Record<string, string> = {
  monday: 'MO', tuesday: 'TU', wednesday: 'WE', thursday: 'TH', friday: 'FR', saturday: 'SA', sunday: 'SU',
  mon: 'MO', tue: 'TU', tues: 'TU', wed: 'WE', thu: 'TH', thur: 'TH', thurs: 'TH', fri: 'FR', sat: 'SA', sun: 'SU',
};
const ORDINAL_WORDS: Record<string, string> = { first: '1', second: '2', third: '3', fourth: '4', last: '-1' };
const DAY_RE = '(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)s?';
const TIME_RE = '(\\d{1,2})(?::(\\d{2}))?\\s*(a\\.?\\s*m\\.?|p\\.?\\s*m\\.?)';

function to24h(h: string, m: string | undefined, ampm: string): string {
  const pm = /p/i.test(ampm);
  const hh = (Number(h) % 12) + (pm ? 12 : 0);
  return `${String(hh).padStart(2, '0')}:${(m ?? '00').padStart(2, '0')}`;
}

function minutesOf(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h! * 60 + m!;
}

function bydayOf(rrule: string): string[] {
  return /BYDAY=([^;]+)/.exec(rrule)?.[1]?.split(',') ?? [];
}

/** Days named in the text: "Monday to Friday", "weekdays", "Saturdays"; null when none. */
function daysIn(text: string): string[] | null {
  const l = text.toLowerCase();
  const range = new RegExp(`\\b${DAY_RE}\\s*(?:to|through|thru|-|–)\\s*${DAY_RE}\\b`).exec(l);
  if (range) {
    const a = DAY_ORDER.indexOf(DAY_WORDS[range[1]!]!);
    const b = DAY_ORDER.indexOf(DAY_WORDS[range[2]!]!);
    if (a >= 0 && b >= a) return DAY_ORDER.slice(a, b + 1);
  }
  if (/\bweekdays?\b/.test(l)) return DAY_ORDER.slice(0, 5);
  const named = [...l.matchAll(new RegExp(`\\b${DAY_RE}\\b`, 'g'))].map((m) => DAY_WORDS[m[1]!]!);
  return named.length ? [...new Set(named)] : null;
}

/** "First Friday", "First Saturday of the month" → `1FR`. */
function monthlyIn(text: string): string | null {
  const m = new RegExp(`\\b(first|second|third|fourth|last)\\s+${DAY_RE}\\b`).exec(text.toLowerCase());
  return m ? `${ORDINAL_WORDS[m[1]!]}${DAY_WORDS[m[2]!]}` : null;
}

/** What kind of service a Mass note describes, or null if it isn't one we list. */
function typeIn(text: string): ServiceType | null {
  const l = text.toLowerCase();
  if (/\b(confessions?|reconciliation)\b/.test(l)) return 'CONFESSION';
  if (/\b(adoration|benediction|holy hour|exposition)\b/.test(l)) return 'ADORATION';
  if (/\brosary\b/.test(l)) return 'ROSARY';
  return null;
}

const END_LEAD = '\\b(?:until|till|to|benediction at|ends? at|concludes?[^.]*?at)\\s+';

function endIn(text: string): string | null {
  if (new RegExp(`${END_LEAD}(?:12\\s*)?noon\\b`, 'i').test(text)) return '12:00';
  const m = new RegExp(`${END_LEAD}${TIME_RE}`, 'i').exec(text);
  return m ? to24h(m[1]!, m[2], m[3]!) : null;
}

/** The days a linked time happens on, given its Mass and the wording; null if they don't overlap. */
function daysFor(mass: MassForLinking, text: string): string | null {
  const massDays = bydayOf(mass.rrule);
  const monthly = monthlyIn(text);
  if (monthly) {
    const day = monthly.replace(/^-?\d/, '');
    return massDays.includes(day) || massDays.some((d) => d.endsWith(day)) ? `FREQ=MONTHLY;BYDAY=${monthly}` : null;
  }
  const wanted = daysIn(text);
  if (!wanted) return mass.rrule;
  if (!/^FREQ=WEEKLY/.test(mass.rrule)) return null;
  const days = DAY_ORDER.filter((d) => massDays.includes(d) && wanted.includes(d));
  return days.length ? `FREQ=WEEKLY;BYDAY=${days.join(',')}` : null;
}

interface Relation {
  relation: 'before' | 'after';
  /** `HH:MM` when the wording names the Mass by its time. */
  massTime: string | null;
  /** "each Mass", or a plain "before Mass" with no time. */
  every: boolean;
  offsetMin: number | null;
  /** An explicit start for "before" ("Holy Hour before the Mass at 6 pm"). */
  startLocal: string | null;
}

function relationIn(text: string): Relation | null {
  const l = text.toLowerCase();
  const after = new RegExp(`\\b(?:following|after|followed by)\\b(?:\\s+(?:the|this|each|every))?(?:\\s+${TIME_RE})?\\s*(mass|liturgy)?`).exec(l);
  const before = new RegExp(`(?:\\b(\\d{1,3})\\s*min(?:ute)?s?\\s+)?\\b(?:before|prior to)\\b(?:\\s+the\\s+start\\s+of)?(?:\\s+(the|this|each|every))?(?:\\s+${TIME_RE})?\\s*(mass|liturgy)`).exec(l);
  if (before && (!after || before.index < after.index)) {
    const explicit = new RegExp(`\\b(?:mass|liturgy)\\s+at\\s+${TIME_RE}`).exec(l);
    return {
      relation: 'before',
      massTime: before[3] ? to24h(before[3], before[4], before[5]!) : null,
      every: !before[3],
      offsetMin: before[1] ? Number(before[1]) : null,
      // "Holy Hour before the Mass at 6 pm": in these notes the time is when the Holy Hour starts.
      startLocal: explicit ? to24h(explicit[1]!, explicit[2], explicit[3]!) : null,
    };
  }
  if (after && (after[4] || /followed by|after this|following the mass|after mass|after the mass/.test(l))) {
    return {
      relation: 'after',
      massTime: after[1] ? to24h(after[1], after[2], after[3]!) : null,
      every: !after[1],
      offsetMin: null,
      startLocal: null,
    };
  }
  return null;
}

/**
 * A time written only as text (e.g. a confession listed as "before each Mass").
 * Returns one link per Mass it applies to, or [] if the wording isn't clear enough.
 */
export function linkUntimedText(type: ServiceType, text: string, masses: MassForLinking[]): LinkedTime[] {
  const rel = relationIn(text);
  if (!rel) return [];
  const anchors = rel.massTime ? masses.filter((m) => m.startLocal.slice(0, 5) === rel.massTime) : masses;
  if (!anchors.length) return [];
  if (!rel.massTime && rel.relation === 'after' && anchors.length > 1 && !daysIn(text)) return []; // "after Mass": which one?
  return anchors.flatMap((m) => link(type, rel, m, text));
}

/** A note on a Mass ("Adoration after this Mass until 10:30 am"): links to that Mass, if it names a service. */
export function linkMassNote(mass: MassForLinking, note: string): LinkedTime[] {
  // Only the sentence that mentions the service, so "Doors open 30 minutes before Mass" next to it doesn't count.
  for (const sentence of note.split(/(?<=\.)\s+/)) {
    const type = typeIn(sentence);
    const rel = relationIn(sentence);
    if (!type || !rel || (rel.massTime && rel.massTime !== mass.startLocal.slice(0, 5))) continue;
    if (rel.relation === 'before' && rel.startLocal && !rel.offsetMin) {
      const lead = minutesOf(mass.startLocal) - minutesOf(rel.startLocal);
      if (lead <= 0 || lead > 180) continue;
      rel.offsetMin = lead;
    }
    return link(type, rel, mass, sentence);
  }
  return [];
}

function link(type: ServiceType, rel: Relation, mass: MassForLinking, text: string): LinkedTime[] {
  const rrule = daysFor(mass, text);
  if (!rrule) return [];
  return [{
    type,
    relation: rel.relation,
    massKey: mass.key,
    rrule,
    offsetMin: rel.relation === 'before' ? rel.offsetMin : null,
    endLocal: rel.relation === 'after' ? endIn(text) : null,
    text: text.trim(),
  }];
}
