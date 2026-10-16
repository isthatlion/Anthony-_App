/**
 * Pure display helpers shared by the app and admin. No timezone math happens here:
 * the server supplies parish-local dates/times (`local_date`, `local_start`, `local_end`),
 * so these work the same on any device without relying on Intl timezone support.
 */
import type { LocalDate, LocalTime, ServiceType } from './types';

export const SERVICE_LABELS: Record<ServiceType, string> = {
  MASS: 'Mass',
  CONFESSION: 'Confession',
  ADORATION: 'Adoration',
  ROSARY: 'Rosary',
  OTHER: 'Other',
};

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English', fr: 'French', pl: 'Polish', pt: 'Portuguese', ko: 'Korean', ta: 'Tamil',
  it: 'Italian', es: 'Spanish', tl: 'Tagalog', fil: 'Filipino', zh: 'Mandarin', yue: 'Cantonese',
  vi: 'Vietnamese', uk: 'Ukrainian', hr: 'Croatian', hu: 'Hungarian', de: 'German', la: 'Latin',
  ml: 'Malayalam', ar: 'Arabic', sk: 'Slovak', sl: 'Slovenian', lt: 'Lithuanian', ga: 'Irish',
  ig: 'Igbo', tw: 'Twi', sq: 'Albanian', ti: 'Tigrinya', ur: 'Urdu', mt: 'Maltese', sw: 'Swahili',
  cs: 'Czech', ja: 'Japanese', ro: 'Romanian', cu: 'Church Slavonic', syr: 'Syriac',
};

export function languageName(code: string | null | undefined): string {
  if (!code) return '';
  return LANGUAGE_NAMES[code] ?? code.toUpperCase();
}

const DAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
type DayCode = (typeof DAY_CODES)[number];
const DAY_LONG: Record<DayCode, string> = {
  MO: 'Monday', TU: 'Tuesday', WE: 'Wednesday', TH: 'Thursday', FR: 'Friday', SA: 'Saturday', SU: 'Sunday',
};
const DAY_SHORT: Record<DayCode, string> = {
  MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat', SU: 'Sun',
};
const WEEKDAY_BY_JS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ORDINALS: Record<string, string> = { '1': 'First', '2': 'Second', '3': 'Third', '4': 'Fourth', '5': 'Fifth', '-1': 'Last' };

function hm(t: LocalTime): [number, number] {
  const [h, m] = t.split(':');
  return [Number(h), Number(m)];
}

function minutesOf(t: LocalTime): number {
  const [h, m] = hm(t);
  return h * 60 + m;
}

function fromMinutes(total: number): LocalTime {
  const m = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** `15:30` → `3:30 PM`. */
export function formatTime(t: LocalTime): string {
  const [h, m] = hm(t);
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** `15:00`,`16:45` → `3:00–4:45 PM`; `11:30`,`12:00` → `11:30 AM–12:00 PM`. */
export function formatTimeRange(start: LocalTime, end: LocalTime): string {
  const a = formatTime(start);
  const b = formatTime(end);
  if (a.slice(-2) === b.slice(-2)) return `${a.slice(0, -3)}–${b}`;
  return `${a}–${b}`;
}

/** Metres → `350 m`, `1.2 km`, `14 km`. */
export function formatDistance(m: number): string {
  if (m < 950) return `${Math.max(50, Math.round(m / 50) * 50)} m`;
  const km = m / 1000;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/** Local calendar date of `now` on this device, `YYYY-MM-DD`. */
export function deviceLocalDate(now: Date): LocalDate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dayDiff(a: LocalDate, b: LocalDate): number {
  const [ay, am, ad] = a.split('-').map(Number) as [number, number, number];
  const [by, bm, bd] = b.split('-').map(Number) as [number, number, number];
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

function weekdayOf(d: LocalDate): string {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return WEEKDAY_BY_JS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()]!;
}

/** `Today`, `Tomorrow`, `Saturday` (within a week) or `Sat, Oct 24`. */
export function formatDay(localDate: LocalDate, today: LocalDate): string {
  const diff = dayDiff(today, localDate);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff > 1 && diff < 7) return weekdayOf(localDate);
  const [, m, d] = localDate.split('-').map(Number) as [number, number, number];
  return `${weekdayOf(localDate).slice(0, 3)}, ${MONTHS[m - 1]} ${d}`;
}

export interface WhenInput {
  startsAt: string;
  endsAt: string;
  localDate: LocalDate;
  localStart: LocalTime;
  localEnd: LocalTime;
  /** Show the end time (confession and adoration have meaningful end times). */
  showRange: boolean;
}

export interface When {
  day: string;
  time: string;
  /** e.g. `Happening now · until 4:45 PM`, `Starts in 25 min`; null when further off. */
  status: string | null;
  inProgress: boolean;
}

export function describeWhen(o: WhenInput, now: Date, today = deviceLocalDate(now)): When {
  const start = Date.parse(o.startsAt);
  const end = Date.parse(o.endsAt);
  const t = now.getTime();
  const inProgress = start <= t && t < end;
  const mins = Math.round((start - t) / 60_000);
  let status: string | null = null;
  if (inProgress) status = `Happening now · until ${formatTime(o.localEnd)}`;
  else if (mins >= 0 && mins < 60) status = mins <= 1 ? 'Starting now' : `Starts in ${mins} min`;
  return {
    day: formatDay(o.localDate, today),
    time: o.showRange ? formatTimeRange(o.localStart, o.localEnd) : formatTime(o.localStart),
    status,
    inProgress,
  };
}

/** Confession and adoration are shown as a time window; Mass and Rosary by start time. */
export function showsRange(type: ServiceType): boolean {
  return type === 'CONFESSION' || type === 'ADORATION';
}

/**
 * Older than this, the app says "Unverified" (decided 2026-10-15: 4 weeks). Mirrors the
 * `stale_after_days` setting in the database, which the server-side queries use.
 */
export const STALE_AFTER_DAYS = 28;
/** Within this, the app says "Verified this week/last week". */
export const FRESH_DAYS = 14;

export function isStale(lastVerifiedAt: string | null | undefined, now: Date, days = STALE_AFTER_DAYS): boolean {
  if (!lastVerifiedAt) return true;
  return now.getTime() - Date.parse(lastVerifiedAt) > days * 86_400_000;
}

/** `2026-10-11T…` → `Oct 11, 2026`. */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

// ---------------------------------------------------------------------------
// Weekly schedule for the parish page

export interface ScheduleService {
  type: ServiceType;
  rrule: string | null;
  startLocal: LocalTime | null;
  durationMin: number;
  language: string | null;
  notes: string | null;
  isVigil: boolean;
  byAppointment: boolean;
  /** When both are the same date, the service happens on that one date (e.g. Christmas Eve). */
  validFrom?: LocalDate | null;
  validUntil?: LocalDate | null;
}

/** A service that happens on exactly one date: `FREQ=DAILY` limited to a single day. */
export function singleDate(s: { rrule: string | null; validFrom?: LocalDate | null; validUntil?: LocalDate | null }): LocalDate | null {
  return s.rrule?.toUpperCase() === 'FREQ=DAILY' && s.validFrom && s.validFrom === s.validUntil ? s.validFrom : null;
}

/** `2026-12-24` → `Thu, Dec 24`. */
export function formatShortDate(d: LocalDate): string {
  const [, m, day] = d.split('-').map(Number) as [number, number, number];
  return `${weekdayOf(d).slice(0, 3)}, ${MONTHS[m - 1]} ${day}`;
}

export interface ScheduleEntry {
  time: string;
  language: string | null;
  note: string | null;
}

export interface ScheduleRow {
  /** `Saturday`, `Mon–Fri`, `First Friday`, or free text for untimed services. */
  label: string;
  entries: ScheduleEntry[];
}

export interface ScheduleSection {
  type: ServiceType;
  title: string;
  rows: ScheduleRow[];
}

interface ParsedRule {
  freq: string;
  plainDays: DayCode[];
  ordinalDays: { ord: string; day: DayCode }[];
  byMonth: number[];
  interval: number;
}

function parseRule(body: string): ParsedRule {
  const parts = Object.fromEntries(
    body.split(';').filter(Boolean).map((kv) => {
      const [k, v = ''] = kv.split('=');
      return [k!.toUpperCase(), v.toUpperCase()];
    }),
  );
  const plainDays: DayCode[] = [];
  const ordinalDays: { ord: string; day: DayCode }[] = [];
  for (const tok of (parts.BYDAY ?? '').split(',').filter(Boolean)) {
    const m = /^([+-]?\d)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(tok);
    if (!m) continue;
    const day = m[2] as DayCode;
    if (m[1]) ordinalDays.push({ ord: m[1].replace('+', ''), day });
    else plainDays.push(day);
  }
  const freq = parts.FREQ ?? '';
  if (freq === 'DAILY' && plainDays.length === 0) plainDays.push(...DAY_CODES);
  return {
    freq,
    plainDays,
    ordinalDays,
    byMonth: (parts.BYMONTH ?? '').split(',').filter(Boolean).map(Number),
    interval: Number(parts.INTERVAL ?? 1),
  };
}

function monthsLabel(months: number[]): string {
  const sorted = [...months].sort((a, b) => a - b);
  const contiguous = sorted.every((m, i) => i === 0 || m === sorted[i - 1]! + 1);
  if (contiguous && sorted.length > 1) return `${MONTHS[sorted[0]! - 1]}–${MONTHS[sorted.at(-1)! - 1]}`;
  return sorted.map((m) => MONTHS[m - 1]).join(', ');
}

function joinNotes(...notes: (string | null | undefined)[]): string | null {
  const n = notes.filter(Boolean);
  return n.length ? n.join(' · ') : null;
}

function dayRangeLabel(days: DayCode[]): string {
  if (days.length === 1) return DAY_LONG[days[0]!];
  if (days.length === 2) return `${DAY_SHORT[days[0]!]} & ${DAY_SHORT[days[1]!]}`;
  return `${DAY_SHORT[days[0]!]}–${DAY_SHORT[days.at(-1)!]}`;
}

const SECTION_ORDER: ServiceType[] = ['MASS', 'CONFESSION', 'ADORATION', 'ROSARY', 'OTHER'];

/** Groups a parish's services into readable weekly rows, one section per service type. */
export function weeklySchedule(services: ScheduleService[]): ScheduleSection[] {
  const sections: ScheduleSection[] = [];

  for (const type of SECTION_ORDER) {
    const ofType = services.filter((s) => s.type === type);
    if (!ofType.length) continue;

    type Timed = ScheduleEntry & { sort: number };
    const perDay = new Map<DayCode, Timed[]>(DAY_CODES.map((d) => [d, []]));
    const monthly = new Map<string, Timed[]>();
    const dated = new Map<LocalDate, Timed[]>();
    const untimed: ScheduleRow[] = [];

    for (const s of ofType) {
      if (!s.rrule || !s.startLocal) {
        untimed.push({ label: s.notes ?? (s.byAppointment ? 'By appointment' : 'Times not published'), entries: [] });
        continue;
      }
      const rule = parseRule(s.rrule);
      const start = s.startLocal.slice(0, 5);
      const oneDate = singleDate(s);
      const time = showsRange(type)
        ? formatTimeRange(start, fromMinutes(minutesOf(start) + s.durationMin))
        : formatTime(start);
      const note = joinNotes(
        s.isVigil ? 'Vigil' : null,
        rule.byMonth.length ? monthsLabel(rule.byMonth) : null,
        rule.interval === 2 ? 'Every other week' : rule.interval > 2 ? `Every ${rule.interval} weeks` : null,
        s.notes,
      );
      const entry: Timed = { time, language: s.language, note, sort: minutesOf(start) };

      if (oneDate) {
        dated.set(oneDate, [...(dated.get(oneDate) ?? []), entry]);
        continue;
      }
      for (const d of rule.plainDays) perDay.get(d)!.push(entry);
      for (const { ord, day } of rule.ordinalDays) {
        const label = `${ORDINALS[ord] ?? ord} ${DAY_LONG[day]}`;
        monthly.set(label, [...(monthly.get(label) ?? []), entry]);
      }
    }

    const strip = (es: Timed[]): ScheduleEntry[] =>
      [...es].sort((a, b) => a.sort - b.sort).map(({ time, language, note }) => ({ time, language, note }));

    const rows: ScheduleRow[] = [];
    let run: DayCode[] = [];
    let runKey = '';
    const flush = () => {
      if (run.length) rows.push({ label: dayRangeLabel(run), entries: strip(perDay.get(run[0]!)!) });
      run = [];
    };
    for (const d of DAY_CODES) {
      const entries = perDay.get(d)!;
      const key = JSON.stringify(strip(entries));
      if (!entries.length) {
        flush();
        runKey = '';
        continue;
      }
      if (run.length && key === runKey) run.push(d);
      else {
        flush();
        run = [d];
        runKey = key;
      }
    }
    flush();

    for (const [date, entries] of [...dated.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      rows.push({ label: formatShortDate(date), entries: strip(entries) });
    }
    for (const [label, entries] of monthly) rows.push({ label, entries: strip(entries) });
    rows.push(...untimed);
    sections.push({ type, title: SECTION_ORDER.includes(type) ? SERVICE_LABELS[type] : type, rows });
  }
  return sections;
}

// ---------------------------------------------------------------------------
// Trust badges

export type VerificationState = 'fresh' | 'ok' | 'stale' | 'never';
export type SourceType = 'bulletin' | 'website' | 'parish_dashboard' | 'user_report' | 'manual' | 'diocesan_directory';

export interface TrustInput {
  /** From the server's verification_state(); the single rule for freshness. */
  state: VerificationState;
  sourceType: SourceType | null;
  /** The source's own date, e.g. the bulletin's Sunday. */
  sourceDate: LocalDate | null;
  /** When someone last checked it. */
  verifiedAt: string | null;
}

export interface TrustBadge {
  text: string;
  tone: 'good' | 'neutral' | 'warning';
}

function weeksAgo(fromIso: string, today: LocalDate): number {
  return Math.max(0, Math.floor(dayDiff(fromIso.slice(0, 10), today) / 7));
}

function shortDate(d: LocalDate): string {
  const [, m, day] = d.split('-').map(Number) as [number, number, number];
  return `${MONTHS[m - 1]} ${day}`;
}

/**
 * "Verified from this week's bulletin", "Verified from the Oct 4 bulletin",
 * "Last verified 5 weeks ago, so please call to confirm"…
 */
export function trustBadge(t: TrustInput, today: LocalDate): TrustBadge {
  // Taken from a diocesan directory and not yet checked by a person: always a caution.
  if (t.sourceType === 'diocesan_directory' && (t.state === 'never' || !t.verifiedAt)) {
    return {
      text: `From the diocesan directory${t.sourceDate ? ` (${shortDate(t.sourceDate)})` : ''}, not yet checked against the parish bulletin, so please call to confirm`,
      tone: 'warning',
    };
  }
  if (t.state === 'never' || !t.verifiedAt) return { text: 'Not yet verified, so please call to confirm', tone: 'warning' };
  if (t.state === 'stale') {
    const w = weeksAgo(t.verifiedAt, today);
    return { text: `Last verified ${w} week${w === 1 ? '' : 's'} ago, so please call to confirm`, tone: 'warning' };
  }
  const tone = t.state === 'fresh' ? 'good' : 'neutral';
  const checked = shortDate(t.verifiedAt.slice(0, 10));
  switch (t.sourceType) {
    case 'bulletin': {
      if (!t.sourceDate) return { text: `Verified from the parish bulletin, ${checked}`, tone };
      const age = dayDiff(t.sourceDate, today);
      // A bulletin dated within the last week (or next Sunday's, posted early) is "this week's".
      const thisWeek = age >= -6 && age < 7;
      return { text: thisWeek ? 'Verified from this week’s bulletin' : `Verified from the ${shortDate(t.sourceDate)} bulletin`, tone };
    }
    case 'website':
      return { text: `Verified on the parish website, ${checked}`, tone };
    case 'parish_dashboard':
      return { text: `Updated by the parish, ${checked}`, tone };
    case 'diocesan_directory':
      return { text: `From the diocesan directory, ${checked}`, tone: 'neutral' };
    default:
      return { text: `Confirmed ${checked}`, tone };
  }
}

/**
 * What to call a service, respecting the rite: "Mass", "Traditional Latin Mass",
 * "Divine Liturgy" (Byzantine and most Eastern rites), "Holy Qurbana" (Syro-Malabar,
 * Syro-Malankara, Chaldean).
 */
export function serviceLabel(type: ServiceType, rite?: string | null, form?: string | null): string {
  if (type !== 'MASS') return SERVICE_LABELS[type];
  if (form === 'EXTRAORDINARY') return 'Traditional Latin Mass';
  if (!rite || rite === 'ROMAN') return 'Mass';
  if (rite === 'SYRO_MALABAR' || rite === 'SYRO_MALANKARA' || rite === 'CHALDEAN') return 'Holy Qurbana';
  return 'Divine Liturgy';
}

/**
 * Same rule as the database's verification_state(), for data read straight from tables.
 * Keep in step with app_setting (fresh_days / stale_after_days).
 */
export function verificationStateOf(verifiedAt: string | null | undefined, now: Date): VerificationState {
  if (!verifiedAt) return 'never';
  const days = (now.getTime() - Date.parse(verifiedAt)) / 86_400_000;
  if (days <= FRESH_DAYS) return 'fresh';
  if (days <= STALE_AFTER_DAYS) return 'ok';
  return 'stale';
}

/** The service's name inside a sentence: "confession", "adoration", but always "Mass". */
export function serviceNoun(type: ServiceType, rite?: string | null, form?: string | null): string {
  const label = serviceLabel(type, rite, form);
  return type === 'MASS' ? label : label.toLowerCase();
}
