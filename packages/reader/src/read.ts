/**
 * Reads the weekly schedule out of a bulletin's (or web page's) lines.
 *
 * Two kinds of evidence:
 *  - schedule sections: a heading such as "Mass Times", "Weekday Masses", "Confessions" or
 *    "Adoration", followed by short lines pairing days with times. Times in sentences
 *    ("…a special Mass at 7 pm to pray for…") are announcements and are left alone, as are lines
 *    about a particular date.
 *  - Mass intentions: "Saturday, Oct 24" followed by "9:00 AM – John Smith (†)" lines, which
 *    give the Masses actually said this week.
 *
 * Every item keeps the line it came from. Lines inside a schedule section that have times the
 * reader couldn't place are returned as `unread`, so nothing is silently dropped.
 */
import {
  findDates, findDays, findLanguages, findRelative, findTimes, normalize,
  type Day, type DaySpan, type Relative, type TimeSpan,
} from './tokens';

export type Kind = 'MASS' | 'CONFESSION' | 'ADORATION' | 'ROSARY';

export interface ReadItem {
  type: Kind;
  days: Day[];
  /** Monthly, e.g. '1FR' for "First Friday". */
  monthly?: string;
  /** 'HH:MM', or null when it hangs on a Mass ("after the 8:00 Mass"). */
  start: string | null;
  end?: string;
  relative?: { relation: 'after' | 'before'; anchor: string | null };
  language?: string;
  vigil?: boolean;
  /** False when am/pm was guessed or the day came from an earlier line. */
  sure: boolean;
  from: 'schedule' | 'intentions';
  /** The church heading it sat under, in bulletins shared by several churches. */
  place?: string;
  page: number;
  line: number;
  text: string;
}

export interface Unread {
  page: number;
  line: number;
  text: string;
  why: string;
}

export interface ReadResult {
  items: ReadItem[];
  /** Church headings found inside schedule sections (shared bulletins). */
  places: string[];
  /** Times left out because they belong to another church in a shared bulletin. */
  otherChurches: number;
  /** Several churches named, none recognisably this parish: the times may include other churches'. */
  unmatchedPlaces: boolean;
  unread: Unread[];
  /** Schedule sections found. */
  sections: number;
}

// Order matters: "Eucharistic adoration" is adoration, "Confession before Mass" is confession.
const TYPE_WORDS: [RegExp, Kind][] = [
  [/\b(confessions?|reconciliation|penance)\b/, 'CONFESSION'],
  [/\b(adoration|exposition|holy hour|benediction)\b/, 'ADORATION'],
  [/\b(rosary|rosaries|chapelet|rosario|ter[cç]o|r[oó][zż]aniec)\b/, 'ROSARY'],
  [/\b(masse?s?|liturg(?:y|ies)|eucharist(?:ic celebrations?)?|holy qurbana|qurbono|msze?|misa|missas?|messa|messe)\b/, 'MASS'],
];

/** Headings of sections whose times are not services. */
const NOT_SCHEDULE =
  /\b(intentions?|office|hours of operation|baptisms?|marriages?|weddings?|funerals?|collections?|offertory|bingo|staff|clergy|readings?|sanctuary lamp|anniversar|stewardship|servers?|lectors?|ushers?|choir|rehearsal|meetings?|classes|catechism|catechesis|religious education|youth|bible study|prayer group|registration|lotto|draw|tickets?|hall|parking|deadline|submissions?|advertis|memorial|in memory|rest in peace|deceased|sick|counting|bookstore|library|gift shop|cemetery)\b/;

const CHURCH_WORDS = /\b(parish|paroisse|church|[ée]glise|chapel|chapelle|mission|cathedral|basilica|shrine|parafia|ko[sś]ci[oó][lł]|igreja|parroquia|chiesa|oratory)\b/;
const SAINTLY = /^(st|ste|sts|saint|sainte|san|santa|s[aã]o|our lady|notre[- ]dame|nossa senhora|nuestra se[nñ]ora|madonna|holy|blessed|sacred|immaculate|precious)\b/;

/** "St. Ann's Parish", "Paroisse Ste. Croix", "Our Lady of the Rosary Mission" (but not "Holy Rosary"). */
function isPlace(s: string, words: number): boolean {
  if (words > 8) return false;
  if (SAINTLY.test(s)) return CHURCH_WORDS.test(s) || !TYPE_WORDS.some(([re]) => re.test(s));
  return CHURCH_WORDS.test(s) && !TYPE_WORDS.some(([re]) => re.test(s));
}

/** Words a schedule line may contain besides days, times, languages and church names. */
const SCHEDULE_WORDS = new Set(('mass masses messe messes misa misas msza msze liturgy liturgies divine eucharist eucharistic celebration celebrated ' +
  'vigil anticipated sunday sundays weekday weekdays weekend weekends daily confession confessions reconciliation penance sacrament ' +
  'sacraments adoration exposition benediction holy hour rosary chapel church parish main upper lower crypt the of a an and or at in on ' +
  'by to with also only except holidays holiday civic statutory summer winter appointment request am pm noon vigile du de des la le ' +
  'children childrens family youth blessed time times schedule schedules every each first second third fourth last month monthly ' +
  'week weekly no until from followed anytime any other please arrive minutes min mins english language languages ' +
  'heures heure horaire horario orario godziny solemn sung low high tridentine form ordinary extraordinary latin lord day days ' +
  'saint st ste sts our lady ' +
  // Portuguese, Spanish and Italian small words and language names in bilingual bulletins.
  'em e às as das da do dos na no ao aos y en con il di alle ore bilingual bilíngue bilingue inglês ingles português portugues italiano espanol español english').split(' '));

/** Activities that share schedule boxes but aren't services. */
const NOT_SERVICE = /\b(novenas?|devotions?|community|group|groups|meetings?|class|classes|practice|bingo|food bank|bank|office|registration|bible|study|choir|rehearsal|coffee|social|dance|dancing|crafts?|knights|fraternity|alpha|band|prep|preparation|catechism|ministry|committee|council|club|seniors|league|bazaar|sale|lunch|dinner|breakfast|tea|walk|run|fundraiser|tickets?|draw|lotto|hall rental|program|programme|room|school|mentioned)\b/;

/** Who leads the music at a Mass ("9:00 am Cantor & Organ", "11:00 am Choir & Organ"): a description, not another activity. */
const MUSIC = /\b(?:(?:youth|children'?s|adult|parish|contemporary|traditional|gospel|latin|schola)\s+)?(?:choir|cantors?|organ|organist|piano|guitars?|music|schola|quiet|spoken|said|sung)\b/g;
const MUSIC_ONLY = /\b(cantors?|organ|organist|piano|guitars?|music)\b/;
const musicNote = (s: string) => MUSIC_ONLY.test(s) && !/\b(rehearsal|practice|lessons?|auditions?)\b/.test(s);

/** Words left on a line once its days, times, languages and church names are taken out. */
function leftoverWords(s: string): string[] {
  return s
    .replace(/'s\b/g, '')
    .split(/[^a-zà-ÿ]+/)
    .filter((w) => w.length > 1 && !SCHEDULE_WORDS.has(w) && !findDays(w).length && !findLanguages(w).length);
}

/** Masses that aren't open to the public, or not the parish's regular schedule. */
const NOT_PUBLIC = /\b(neocatechumenal|private|closed to the public|members only|school mass|students only|weddings?|funerals?|(?<!\b(?:and|or|also|&)\s)(?:by|on|upon) request|(?<!\b(?:e|o)\s)a richiesta|sur demande|a pedido)\b/;

/** "…8:00 a.m. at St. Paul's", "9:00 a.m. at Immaculate Conception". */
const AT_CHURCH = /\b(?:at|@)\s+((?:the\s+)?(?:st|ste|sts|saint|sainte|our lady|holy|immaculate|sacred|blessed|notre[- ]dame|precious|good shepherd|christ the king|resurrection|annunciation|assumption|nativity|transfiguration)\b[^,;()\d]*)/g;

const NAME_NOISE = new Set(['st', 'ste', 'sts', 'saint', 'sainte', 'parish', 'paroisse', 'church', 'the', 'of', 'catholic', 'roman', 'and', 'de', 'la', 'le', 'du', 'des', 'mission', 'chapel', 'community']);

/** The words that identify a church: "St. Patrick's Parish" → patrick. */
function nameWords(s: string): string[] {
  return normalize(s).replace(/'s\b/g, '').split(/[^a-zà-ÿ]+/).filter((w) => w.length > 1 && !NAME_NOISE.has(w));
}

/** Does a church heading name this parish? */
export function samePlace(heading: string, parishName: string): boolean {
  const a = nameWords(heading);
  const b = nameWords(parishName.replace(/\(.*\)/, ''));
  if (!a.length || !b.length) return false;
  return b.every((w) => a.includes(w)) || a.every((w) => b.includes(w));
}

/** How many service words a line has ("Adoration … Mass" has two). */
function typeWords(s: string): number {
  return TYPE_WORDS.reduce((n, [re]) => n + (s.match(new RegExp(re.source, 'g'))?.length ?? 0), 0);
}

/** The last service named in s[from, to). */
function typeBetween(s: string, from: number, to: number): Kind | null {
  let best: { at: number; kind: Kind } | null = null;
  for (const [re, kind] of TYPE_WORDS) {
    for (const m of s.slice(from, to).matchAll(new RegExp(re.source, 'g'))) {
      if (!best || m.index! > best.at) best = { at: m.index!, kind };
    }
  }
  return best?.kind ?? null;
}

function typeOf(s: string): Kind | null {
  for (const [re, k] of TYPE_WORDS) if (re.test(s)) return k;
  return null;
}

/** Blanks out the given spans (so "after the 8:00 Mass" doesn't count as a Mass at 8:00). */
function without(s: string, spans: { start: number; end: number }[]): string {
  let out = s;
  for (const sp of spans) out = out.slice(0, sp.start) + ' '.repeat(sp.end - sp.start) + out.slice(sp.end);
  return out;
}

const wordCount = (s: string) => s.split(/\s+/).filter((w) => /[a-z]/.test(w)).length;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** A line made only of days and times ("Saturday (Vigil)", "8:00am - 9:30am & 11:30am"). */
function bareLine(raw: string): { days: number; times: number; longRange: boolean } | null {
  const s = normalize(raw);
  if (!s) return null;
  const days = findDays(s);
  const times = findTimes(s);
  if (!days.length && !times.length) return null;
  const rest = without(s, [...days, ...times]).replace(/\b(and|or|vigil|at|every|from|only)\b|[\s,;:&~()@.+-]/g, '');
  if (rest) return null;
  return { days: days.length, times: times.length, longRange: times.some((t) => !!t.until && minutes(t.until) - minutes(t.time) > 180) };
}

/** Three or more lines in a row of days and times, with both present and no opening-hours ranges: how many. */
function implicitSchedule(lines: string[], from: number): number {
  let n = 0;
  let days = 0;
  let times = 0;
  for (let i = from; i < lines.length && i < from + 14; i++) {
    const b = bareLine(lines[i]!);
    if (!b) break;
    if (b.longRange) return 0;
    n++;
    days += b.days;
    times += b.times;
  }
  return n >= 3 && days > 0 && times > 0 ? n : 0;
}

interface Zone {
  type: Kind | null;
  place?: string;
  /** Found without a heading (a run of day and time lines): never certain, and ends with the run. */
  implicit?: boolean;
  until?: number;
  /** Days from a heading or the previous line, used by lines that give only times. */
  days: DaySpan | null;
  misses: number;
}

/** Mass on a weekend day with no day given: a Saturday-evening time is the vigil. */
function weekendDay(span: DaySpan, time: string | null): DaySpan {
  if (span.days.length === 2 && span.days[0] === 'SA' && span.days[1] === 'SU' && time) {
    return time >= '15:00' ? { ...span, days: ['SA'], vigil: true } : { ...span, days: ['SU'] };
  }
  return span;
}

export interface ReadOptions {
  /** This parish's name and town: in a bulletin shared by several churches, only its own times are kept. */
  parishName?: string;
  city?: string;
  /** Town names (e.g. every parish's city) so "Keswick" under a time is recognized as a place. */
  towns?: string[];
}

export function readSchedule(pages: string[][], opts: ReadOptions = {}): ReadResult {
  const items: ReadItem[] = [];
  const unread: Unread[] = [];
  let sections = 0;
  const towns = new Set((opts.towns ?? []).map((t) => normalize(t)));
  const isTown = (s: string) => towns.has(s.replace(/[:.\s]+$/, ''));
  // Place labels seen so far, so a later "Mass in Keswick" is recognised too.
  const seen = new Set<string>();

  pages.forEach((lines, p) => {
    readIntentions(lines, p + 1, items);
    let zone: Zone | null = null;
    let skip = -1;
    // The last line set aside as another activity.
    let activity = -2;
    // The last line that was only day names.
    let dayOnly = -2;
    // The items from the line just read, for a label on the next line ("4:00pm" / "Keswick").
    let previous: { line: number; items: ReadItem[]; onlyTimes: boolean } | null = null;
    lines.forEach((line, i) => {
      if (i === skip) return;
      let raw = line;
      let s = normalize(raw);
      if (!s) return;
      // A phrase broken across lines: "…after the 8:00 a.m." / "Mass".
      const next = normalize(lines[i + 1] ?? '');
      if (/\b(after|following|before|prior to)\b[^.]*$/.test(s) && /^masse?s?\b/.test(next) && next.split(' ').length <= 4) {
        raw = `${raw} ${lines[i + 1]}`;
        s = `${s} ${next}`;
        skip = i + 1;
      }
      const words = wordCount(s);
      const rel = findRelative(s);
      const plain = without(s, rel);
      const times = findTimes(plain);
      const dates = findDates(s);
      // A day right before a date ("Monday, October 26") is part of the date; a day inside a longer
      // note in brackets ("(Mass in Portuguese the second Sunday of the month.)") is part of the note.
      const notes = [...s.matchAll(/\(([^()]{12,})\)/g)].map((m) => ({ start: m.index!, end: m.index! + m[0].length }))
        // "(9:00 a.m. on Saturday)" is a time of its own, not a note.
        .filter((n) => !times.some((t) => t.end < n.end && /^\(\s*$/.test(s.slice(n.start, t.start))));
      const days = findDays(s).filter((d) => !dates.some((dt) => dt.start >= d.end && dt.start - d.end <= 3)
        && !notes.some((n) => d.start > n.start && d.end < n.end));
      // What the line is about: not what follows ("9:00am Mass. Followed by All Day Adoration"), nor notes in brackets.
      // (Not the full stop of "St. Anthony's Novena".)
      const cut = /(?<!\b(?:st|ste|sts|rev|fr|msgr|mt|dr|sr|br|bro|ss))\.\s|\bfollowed by\b|\bthen\b/.exec(without(plain, notes));
      const core = cut ? without(plain, notes).slice(0, cut.index) : without(plain, notes);
      const lineType = typeOf(core) ?? typeOf(plain) ?? (rel.length && /\b(confess|reconcil)/.test(s) ? 'CONFESSION' : null);
      // "Family Mass with Youth Choir" is a Mass heading; "Choir rehearsal" is not.
      const stop = NOT_SCHEDULE.test(lineType === 'MASS' || musicNote(s) ? s.replace(MUSIC, ' ') : s);

      // "(ONLY the first Saturday of the month.)" under a time: that time is monthly, not weekly.
      const wrapped = /\([^)]*$/.test(normalize(lines[i - 1] ?? '')) && /^[^(]*\)\.?$/.test(s);
      if (previous && previous.line === i - 1 && !times.length && (/^\(.*\)\.?$/.test(s) || wrapped)
        && (days.some((d) => d.monthly) || /\b(of (the|each|every) month|monthly)\b/.test(s))) {
        const monthly = days.find((d) => d.monthly)?.monthly ?? '?';
        for (const it of previous.items) it.monthly = monthly;
        previous = null;
        return;
      }
      // A short label under a line of times: a town ("Keswick"), or a group's own Mass.
      if (previous && previous.line === i - 1 && !times.length && !rel.length && !days.length && words <= 4) {
        const label = previous;
        previous = null;
        if (NOT_PUBLIC.test(s)) {
          for (const it of label.items) items.splice(items.indexOf(it), 1);
          return;
        }
        const looksLikeName = words <= 2 && /^[a-zà-ÿ][a-zà-ÿ' -]*$/.test(s) && !typeOf(s) && !findLanguages(s).length;
        if ((isTown(s) || (label.onlyTimes && looksLikeName)) && !/:\s*$/.test(s)) {
          for (const it of label.items) it.place ??= raw.trim();
          seen.add(s.replace(/[:.\s]+$/, ''));
          return;
        }
      }
      previous = null;
      // "Keswick:" before its times works like a church heading.
      if (zone && !times.length && !rel.length && words <= 3 && isTown(s) && /:\s*$/.test(s)) {
        zone.place = raw.trim().replace(/:\s*$/, '');
        seen.add(s.replace(/[:.\s]+$/, ''));
        zone.days = null;
        return;
      }

      // A church heading inside a schedule section (bulletins shared by several churches).
      if (zone && !times.length && !rel.length && isPlace(s, words) && !NOT_SCHEDULE.test(s)) {
        zone.place = raw.trim();
        zone.days = null;
        zone.misses = 0;
        return;
      }
      // Headings: short, no times.
      if (words <= 7 && !times.length && !rel.length) {
        if (stop) {
          zone = null;
          return;
        }
        if (lineType) {
          sections++;
          zone = { type: lineType, days: days[0] ?? headingDays(s), misses: 0, place: (zone as Zone | null)?.place };
          return;
        }
        if (zone && days.length && !dates.length) {
          // Day names stacked over one time ("Tuesday" / "Wednesday" / "7:00 PM") all go with it.
          const stacked = dayOnly === i - 1 && zone.days && !zone.days.monthly && !days[0]!.monthly;
          zone.days = stacked ? { ...days[0]!, days: [...new Set([...zone.days!.days, ...days[0]!.days])] } : days[0]!;
          dayOnly = i;
          zone.misses = 0;
          return;
        }
      }

      // "Messe Domenicali: …", "Weekday Masses: …": a label that says which days.
      const headLabel = /^([^\d:]{1,60}):/.exec(plain)?.[1];
      const labelDays = headLabel && typeOf(headLabel) ? headingDays(headLabel) : null;
      const compact = !!lineType && !stop && (times.length > 0 || rel.length > 0) && (days.length > 0 || !!labelDays) && words <= 16 && !dates.length;
      if (zone?.implicit && i >= zone.until!) zone = null;
      const run = !zone && !compact ? implicitSchedule(lines, i) : 0;
      if (run) {
        sections++;
        zone = { type: 'MASS', days: null, misses: 0, implicit: true, until: i + run };
        if (!times.length && days.length) {
          zone.days = days[0]!;
          dayOnly = i;
          return;
        }
      }
      if (!zone && !compact) return;
      const z: Zone = zone ?? { type: lineType, days: null, misses: 0 };

      if (words > 18 || dates.length || (stop && !lineType)) {
        if (zone && ++z.misses >= 2) zone = null;
        return;
      }
      if (!times.length && !rel.length) {
        if (zone && ++z.misses >= 2) zone = null;
        return;
      }
      z.misses = 0;
      // "Confessions: …" inside a Mass list starts a new list: its own service, no days carried over.
      const labelType = (() => { const l = /^([^\d:]{1,40}):/.exec(plain)?.[1]; return l ? typeOf(l) : null; })();
      if (labelType && labelType !== z.type) {
        z.type = labelType;
        z.days = null;
      }
      const type = lineType ?? z.type;
      if (!type || NOT_PUBLIC.test(s)) return;
      // "4:15 pm Novena to St. Bro. Andre", "9:00 - 10:30 am Food Bank": another activity, not this service.
      const bare = without(without((musicNote(core) ? core.replace(MUSIC, (m) => ' '.repeat(m.length)) : core) + ' '.repeat(Math.max(0, plain.length - core.length)), times), days).replace(/\((?:[^()]*)\)/g, (m) => (isPlace(normalize(m.slice(1, -1)), 6) ? ' ' : m));
      const leftovers = leftoverWords(without(bare, [...s.matchAll(AT_CHURCH)].map((m) => ({ start: m.index!, end: m.index! + m[0].length }))));
      // The rest of a sentence about another activity, broken mid-phrase ("…avant la messe du samedi à 15 h 30 et la" / "messe du dimanche à 10 h 30.").
      // "Choir & Organ" after a Mass time describes that Mass.
      const described = musicNote(core) ? core.replace(MUSIC, (m) => ' '.repeat(m.length)) : core;
      const continues = activity === i - 1 && /\b(et|and|la|le|les|the|du|de|of|à|at|y|e|or|ou)\s*$/i.test(lines[i - 1]!.trim()) && /^[a-zà-ÿ]/.test(raw.trim());
      if (continues || NOT_SERVICE.test(described) || leftovers.length >= 3 || (!lineType && leftovers.length >= 2)) {
        activity = i;
        if (times.length) unread.push({ page: p + 1, line: i + 1, text: raw, why: continues ? 'continues the line before (another activity)' : `another activity (${leftovers.slice(0, 3).join(' ') || 'not a service'})` });
        return;
      }
      // In a Mass list a dash separates Masses ("8:00am - 9:30am & 11:30am"); an hour or less is a start and end.
      if (type === 'MASS') {
        // …but only inside a list ("8:00am - 9:30am & 11:30am"); a lone "9:00 a.m. - 12:00 p.m." is opening hours.
        const listed = (t: TimeSpan) => /^\s*(?:,|&|and)/.test(s.slice(t.end)) || /(?:,|&|and)\s*$/.test(s.slice(0, t.start));
        const kept = times.flatMap((t) => {
          if (!t.until || minutes(t.until) - minutes(t.time) <= 60) return [t];
          return listed(t) ? [{ ...t, until: undefined, end: t.start + 1 }, { start: t.end - 1, end: t.end, time: t.until, sure: t.sure }] : [];
        });
        if (times.length && !kept.length && !rel.length) {
          unread.push({ page: p + 1, line: i + 1, text: raw, why: 'a span of hours, not a Mass time' });
          return;
        }
        times.splice(0, times.length, ...kept);
      }

      // Pair each time (or "after the Mass") with the closest days before it on the line,
      // else days from an earlier line or the heading.
      type Slot = { at: number; end: number; time?: TimeSpan; rel?: Relative };
      const slots: Slot[] = ([
        ...times.map((t) => ({ at: t.start, end: t.end, time: t })),
        ...rel.map((r) => ({ at: r.start, end: r.end, rel: r })),
      ] as Slot[])
        .sort((a, b) => a.at - b.at)
        // "6:00 pm Holy Hour before 7:00 pm Mass": the time already says when; the phrase is a description.
        .filter((x, k, all) => !x.rel || !all.slice(0, k).some((y) => y.time && x.at - y.end < 25 && !/,|;|\band\b|\bor\b/.test(s.slice(y.end, x.at))));
      const langs = findLanguages(s);
      const atChurch = [...s.matchAll(AT_CHURCH)].map((m) => ({ at: m.index!, name: m[1]!.trim() }));
      for (const place of seen) {
        const m = new RegExp(`\\b(?:in|at)\\s+${place.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).exec(s);
        if (m) atChurch.push({ at: m.index, name: place });
      }
      const lineItems: ReadItem[] = [];
      let placed = 0;
      // "5pm (Saturday)": a bracketed day belongs to the time just before it.
      const bracketed = (d: DaySpan) => /\(\s*$/.test(s.slice(0, d.start));
      slots.forEach((slot, k) => {
        const paren = days.find((d) => d.start >= slot.end && /^\s*\(\s*$/.test(s.slice(slot.end, d.start)));
        // "8:00 a.m. Monday - Friday": the days may follow the time (but "…pm Saturday:" labels the next line).
        const following = days.find((d) => d.start >= slot.end && !slots.some((o) => o.at > slot.end && o.at < d.start) && !/^\s*:\s*$/.test(s.slice(d.end)));
        // Days in a label ("Weekday Masses: … 8:00 a.m. Mon, Wed & Friday") give way to the days written after the time.
        const labelText = /^[^\d:]{1,60}:/.exec(s)?.[0] ?? '';
        const labelEnd = typeOf(labelText) ? labelText.length : 0;
        const before = [...days].reverse().find((d) => d.start < slot.at && !bracketed(d));
        const excepted = (d: DaySpan) => /\b(?:except|no (?:masse?s? )?(?:on )?|not on)\s*$/.test(s.slice(Math.max(0, d.start - 20), d.start));
        // "e Venerdi (9:00 a.m. Sabato)": a day inside the same brackets as the time.
        const box = [...s.matchAll(/\([^()]*\)/g)].map((m) => ({ start: m.index!, end: m.index! + m[0].length })).find((b) => slot.at > b.start && slot.end < b.end);
        const boxed = box ? days.find((d) => d.start > box.start && d.end < box.end && !excepted(d)) : undefined;
        const after2 = following && !excepted(following) ? following : undefined;
        const own = boxed ?? paren ?? (before && before.end <= labelEnd && after2 ? after2 : before) ?? after2;
        // "Confessions before Mass on Saturday": days may come after a relative phrase.
        const after = !own && slot.rel ? days.find((d) => d.start >= slot.end) : undefined;
        // "Messe Domenicali: in Italiano – 10:30 a.m.": the label says which days.
        let span = own ?? after ?? z.days ?? (labelEnd ? headingDays(labelText) : null);
        // A Saturday vigil carried down to a morning time: those are Sunday's Masses.
        if (!own && !after && span?.vigil && span.days.length === 1 && span.days[0] === 'SA' && slot.time && slot.time.time < '15:00') {
          span = { ...span, days: ['SU'], vigil: undefined };
        }
        if (!span) {
          unread.push({ page: p + 1, line: i + 1, text: raw, why: 'no day for this time' });
          return;
        }
        // "Sunday Masses: Sat Vigil 5 PM, 9 AM & 11 AM": morning times after the vigil are Sunday's.
        if (own && own.days.length === 1 && own.days[0] === 'SA' && slot.time && slot.time.time < '15:00'
          && lineItems.some((x) => x.days.length === 1 && x.days[0] === 'SA' && x.vigil) && /\bsunday\b/.test(s)) {
          span = { ...own, days: ['SU'], vigil: undefined };
        }
        span = weekendDay(span, slot.time?.time ?? null);
        // "…Sunday of the month at 3pm" whose "3rd" got split off: monthly, not weekly.
        // Only the day the phrase belongs to: "Tuesday 9:15am  First Saturday of the month 9:15am" keeps Tuesday weekly.
        const plainLine = without(s, notes);
        const monthlyHere = own
          ? /^\s*(of (the|each|every) month|monthly|once a month)\b/.test(plainLine.slice(own.end)) || (own.start <= 3 && /^(st|nd|rd|th)\b/.test(plainLine))
          : /\b(of (the|each|every) month|monthly|once a month)\b/.test(plainLine);
        if (!span.monthly && monthlyHere) span = { ...span, monthly: '?' };
        const nextAt = slots[k + 1]?.at ?? s.length;
        const prevEnd = k > 0 ? slots[k - 1]!.end : (own?.end ?? 0);
        // A language right after this time ("11:00 am - Italian"), or before all of them ("Italian Mass: Sun 11").
        const lang = langs.find((l) => l.start >= slot.end && l.start < nextAt && !/\d/.test(s.slice(slot.end, l.start)))
          ?? langs.find((l) => l.start < slot.at && l.start >= prevEnd && !/\d/.test(s.slice(l.start, slot.at)))
          ?? (langs.length === 1 && langs[0]!.start < (slots[0]?.at ?? 0) ? langs[0] : undefined);
        // "Adoration 18:30, Mass 19:00": a service named between the previous time and this one is this time's.
        const named = typeBetween(plain, k > 0 ? slots[k - 1]!.end : 0, slot.at);
        const slotType = named && typeWords(plain) > 1 ? named : type;
        const start = slot.time?.time ?? null;
        // "Sunday 9:00 a.m. St. Louis Church": a church named right after the time.
        const trailing = s.slice(slot.end, nextAt).replace(/^[\s,:–-]+/, '').replace(/[\s,;.]+$/, '');
        const church = trailing && SAINTLY.test(trailing) && CHURCH_WORDS.test(trailing) && wordCount(trailing) <= 6 ? trailing : undefined;
        const inline = atChurch.find((c) => c.at >= slot.end && !slots.some((o) => o.at > slot.end && o.at < c.at))
          ?? (church ? { at: slot.end, name: church } : undefined);
        lineItems.push({
          type: slotType,
          days: span.days,
          monthly: span.monthly,
          start,
          end: slot.time?.until,
          relative: slot.rel ? { relation: slot.rel.relation, anchor: slot.rel.anchor } : undefined,
          language: lang?.code,
          vigil: span.vigil || (slotType === 'MASS' && span.days.length === 1 && span.days[0] === 'SA' && !!start && start >= '15:00') || undefined,
          sure: (slot.time?.sure ?? true) && !!(own ?? after) && !z.implicit,
          from: 'schedule',
          place: inline?.name ?? z.place,
          page: p + 1,
          line: i + 1,
          text: raw,
        });
        placed++;
      });
      // "Monday-Friday 8:00 am (no Mass Tuesdays)", "12:10 p.m. (except Wed.)": those days are left out.
      const except = /\b(?:no (?:masse?s? )?(?:on )?|except(?: on)?|not on)\s*([a-z.,&/ -]{2,40})/.exec(s);
      if (except) {
        const out = new Set(findDays(except[1]!).flatMap((d) => (d.monthly ? [] : d.days)));
        for (const it of lineItems) if (it.days.length > 1) it.days = it.days.filter((d) => !out.has(d));
      }
      // "Monday - Saturday: 8:15 a.m.  Wednesday: 8:30 a.m.": the single day is the exception to the range.
      for (const single of lineItems.filter((x) => x.days.length === 1 && !x.monthly && x.start)) {
        for (const range of lineItems) {
          if (range !== single && range.type === single.type && range.days.length > 1 && range.days.includes(single.days[0]!) && range.start !== single.start) {
            range.days = range.days.filter((d) => d !== single.days[0]);
          }
        }
      }
      items.push(...lineItems);
      previous = { line: i, items: lineItems, onlyTimes: !/[a-zà-ÿ]{3,}/.test(without(s, times).replace(/\b[ap]m\b/g, '')) };
      // Lines that are only times ("11:00 am - Italian") continue the previous line's days.
      // The latest day written before a time carries to the next lines ("Saturday: 5 pm Sunday: 8 am" →
      // Sunday), and so does a trailing "Saturday:"; days after the last time ("5 pm Saturday") don't.
      const lastAt = slots[slots.length - 1]?.at ?? s.length;
      const carry = days.filter((d) => !bracketed(d) && (d.start < lastAt || /^\s*:\s*$/.test(s.slice(d.end))));
      if (carry.length) z.days = carry[carry.length - 1]!;
      // "MASS SCHEDULE Wednesday 9:15am" or "Weekend Masses: Saturday 4:30pm" also opens a section.
      const first = Math.min(...[...days.map((d) => d.start), ...slots.map((x) => x.at)]);
      const label = /^([^\d:]{1,40}):/.exec(plain)?.[1];
      if (zone === null && !(lineType && (typeOf(plain.slice(0, first)) || (label && typeOf(label))))) return;
      if (zone === null) sections++;
      zone = z;
      if (!placed && times.length) unread.push({ page: p + 1, line: i + 1, text: raw, why: 'times without days' });
    });
  });

  // Shared bulletin: keep this parish's own times, and times not under any church heading.
  const places = [...new Set(items.map((it) => it.place).filter((x): x is string => !!x))];
  let kept = items;
  let unmatchedPlaces = false;
  if (opts.parishName && places.length > 1) {
    const ours = (place: string) => samePlace(place, opts.parishName!) || (!!opts.city && samePlace(place, opts.city));
    // Only when one of the headings is recognisably this parish; otherwise keep all and say so.
    if (places.some(ours)) kept = items.filter((it) => !it.place || ours(it.place));
    else unmatchedPlaces = true;
  }
  return { items: dedupe(kept), unread, sections, places, otherChurches: items.length - kept.length, unmatchedPlaces };
}

/** Days implied by a heading: "Sunday Masses", "Weekday Mass", "Weekend Liturgies". */
function headingDays(s: string): DaySpan | null {
  if (/\b(weekday|daily|feriali|feriales|semaine|en semana|dias de semana|powszednie)\b/.test(s)) return { start: 0, end: 0, days: ['MO', 'TU', 'WE', 'TH', 'FR'] };
  if (/\b(week ?end|sunday|domenical[ei]|dominicales?|dominical|dominicais|niedzielne)\b/.test(s)) return { start: 0, end: 0, days: ['SA', 'SU'] };
  return null;
}

/**
 * Mass intentions: a day-and-date line ("Saturday, Oct 24, 2026") followed by lines that start
 * with a time ("9:00 AM – Joseph Erfe (†)"). Each time is a Mass said that day.
 */
const INTENTION_HEADING = /\b(intentions?|intenciones|intenzioni|intencje|intention de messe|mass requests?|masses (this|for the) week)\b/;
const INTENTION_MARK = /[†+✝]|\b(r\.?i\.?p|rip|deceased|intentions?|for the (people|souls?|repose|living|deceased)|thanksgiving|special intentions?|birthday|anniversary|req(uested)? by|in memory|souls in purgatory)\b/;

/**
 * A day header in a list of Mass intentions: "Saturday Oct 24, 2026", "SAT 10 |", "MON 12 | Thanksgiving Day",
 * "Domingo, 18 de Outubro de 2026 - (12 PM)", "Nedeľa Oct. 18 Sunday 9:00 am +Names".
 */
function intentionHeader(s: string, headed = false): { day: Day; time: TimeSpan | null } | null {
  const first = findTimes(s)[0] ?? null;
  // Under a "Mass intentions" heading the date may be left out: "Tue.  9:00 AM Salvatore Tucci".
  if (headed && first) {
    const d = findDays(s.slice(0, first.start));
    if (d.length === 1 && d[0]!.start === 0 && d[0]!.days.length === 1 && !d[0]!.monthly && !s.slice(d[0]!.end, first.start).replace(/[\s.,:|-]/g, '')) {
      return { day: d[0]!.days[0]!, time: first };
    }
  }
  // Up to the first time, and before any "| feast of the day".
  const head = (first ? s.slice(0, first.start) : s).replace(/\|.*$/, '');
  if (wordCount(head) > 7) return null;
  const days = findDays(head);
  if (days.length !== 1 || days[0]!.days.length !== 1 || days[0]!.monthly || days[0]!.start > 20) return null;
  const dates = findDates(head);
  const dayNumber = new RegExp(`^.{0,20}?\\b[a-zà-ÿ]+\\.?\\s+(\\d{1,2})\\b(?![:.]\\d|\\s*[ap]m)`).exec(head);
  if (!dates.length && !(dayNumber && Number(dayNumber[1]) <= 31)) return null;
  const rest = leftoverWords(without(without(head, dates), days).replace(/\b\d{4}\b/g, ''));
  if (rest.length > 1) return null; // allow one word: the day in another language ("Nedeľa")
  return { day: days[0]!.days[0]!, time: first };
}

function readIntentions(lines: string[], page: number, items: ReadItem[]) {
  // Read in blocks (one per day header); a run of blocks counts only if a Mass-intentions heading
  // sits shortly before it, or its lines look like intentions (†, "+Name", "for the people…").
  // That keeps parish event calendars ("Wed Oct 14  Knights of Columbus 7:30pm") out.
  type Block = { day: Day; start: number; end: number; found: ReadItem[] };
  const blocks: Block[] = [];
  let block: Block | null = null;
  let quiet = 0;
  let lastPushed: { item: ReadItem; line: number } | null = null;
  lines.forEach((raw, i) => {
    // "th, 5:00 PM": the raised "th" of the date above ends up on this line.
    const s = normalize(raw).replace(/^(st|nd|rd|th)\b[,.\s]*(?=\d)/, '');
    // "St. Mary's" under a time: which church, in a list shared by several.
    if (lastPushed && lastPushed.line === i - 1 && wordCount(s) <= 4 && !findTimes(s).length && isPlace(s, wordCount(s)) && !lastPushed.item.place) {
      lastPushed.item.place = raw.trim();
      lastPushed = null;
      return;
    }
    const headed = lines.slice(Math.max(0, i - 25), i).some((l) => INTENTION_HEADING.test(normalize(l)));
    const header = intentionHeader(s, headed);
    if (header) {
      block = { day: header.day, start: i, end: i, found: [] };
      blocks.push(block);
      quiet = 0;
      // The header may carry the first time too: "Saturday Oct 24  5:00 pm  John Smith".
      if (header.time) push(block, header.time, raw, i, s);
      return;
    }
    if (!block) return;
    const t = findTimes(s)[0];
    if (t && t.start === 0 && !t.until) {
      push(block, t, raw, i, s);
      quiet = 0;
    } else if (++quiet > 8) block = null;
    else block.end = i;
  });

  // Runs of blocks that follow one another.
  let run: Block[] = [];
  const flush = () => {
    if (!run.length) return;
    const from = run[0]!.start;
    const to = run[run.length - 1]!.end;
    const headed = lines.slice(Math.max(0, from - 20), from + 1).some((l) => INTENTION_HEADING.test(normalize(l)));
    const marks = lines.slice(from, to + 1).filter((l) => INTENTION_MARK.test(normalize(l))).length;
    if (headed || marks >= 2) for (const b of run) items.push(...b.found);
    run = [];
  };
  for (const b of blocks) {
    const last = run[run.length - 1];
    if (last && b.start > last.end + 5) flush();
    run.push(b);
  }
  flush();

  function push(b: Block, t: TimeSpan, raw: string, i: number, s: string) {
    b.end = i;
    if (NOT_SERVICE.test(s) || NOT_PUBLIC.test(s) || /\bno mass\b/.test(s)) return;
    // "5:00 p.m. Guardian Angels Mass: + Nora Donaghy": a list shared by several churches.
    const church = /^(.+?)\s+mass\b/.exec(s.slice(t.end).replace(/^[\s:-]+/, ''))?.[1];
    const place = church && SAINTLY.test(church) ? church : church && wordCount(church) <= 3 && !leftoverWords(church).every((w) => /^(morning|evening|daily|weekday|sunday|vigil|multiple|intentions?)$/.test(w)) ? church : undefined;
    const item: ReadItem = {
      type: 'MASS', days: [b.day], start: t.time, sure: t.sure, from: 'intentions', place,
      vigil: b.day === 'SA' && t.time >= '15:00' ? true : undefined, page, line: i + 1, text: raw,
    };
    b.found.push(item);
    lastPushed = { item, line: i };
  }
}

function dedupe(items: ReadItem[]): ReadItem[] {
  const seen = new Set<string>();
  return items.filter((it) => {
    const k = JSON.stringify([it.type, it.days, it.monthly, it.start, it.end, it.relative, it.language, it.from]);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The weekly schedule as "TYPE DAY HH:MM" keys, for comparing with stored times. */
export function weeklyKeys(items: ReadItem[], from: ReadItem['from'] = 'schedule'): Set<string> {
  const out = new Set<string>();
  for (const it of items) {
    if (it.from !== from || it.monthly || !it.start) continue;
    for (const d of it.days) out.add(`${it.type} ${d} ${it.start}`);
  }
  return out;
}
