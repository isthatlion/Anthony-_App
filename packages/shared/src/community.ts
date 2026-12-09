/**
 * Parish groups and events: their types, how their times read, and the checks on the
 * admin/manager forms. Pure helpers shared by the app and admin, in parish-local time.
 */
import { formatShortDate, formatTime, formatTimeRange } from './display';
import { DAYS, rruleToPattern, endTime, type Day, type Pattern } from './schedule-form';
import { t } from './strings';
import type { LocalDate, LocalTime } from './types';

export const ACTIVITY_KINDS = [
  'young_adults', 'youth', 'bible_study', 'mens', 'womens', 'families', 'seniors',
  'prayer', 'sacramental_prep', 'music', 'outreach', 'social', 'other',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export function kindLabel(kind: ActivityKind): string {
  return t.community.kind[kind] ?? kind;
}

// ---------------------------------------------------------------------------------------------
// Groups: when they meet

export interface Meeting {
  rrule: string | null;
  startLocal: LocalTime | null;
  durationMin: number;
  scheduleNote: string | null;
}

function months(list: number[]): string {
  const m = [...list].sort((a, b) => a - b);
  const names = t.days.monthsShort;
  // Sep–Jun style ranges, including ones that run over the new year.
  const runs = m.length > 1 && m.every((x, i) => i === 0 || x === m[i - 1]! + 1);
  if (runs) return `${names[m[0]! - 1]}–${names[m.at(-1)! - 1]}`;
  const wrap = m.length > 2 && m.includes(1) && m.includes(12);
  if (wrap) {
    const gap = m.findIndex((x, i) => i > 0 && x !== m[i - 1]! + 1);
    const late = m.slice(gap), early = m.slice(0, gap);
    const contiguous = (r: number[]) => r.every((x, i) => i === 0 || x === r[i - 1]! + 1);
    if (contiguous(late) && contiguous(early)) return `${names[late[0]! - 1]}–${names[early.at(-1)! - 1]}`;
  }
  return m.map((x) => names[x - 1]).join(', ');
}

function days(list: Day[]): string {
  const sorted = DAYS.filter((d) => list.includes(d));
  if (sorted.length === 1) return t.days.long[sorted[0]!];
  return sorted.map((d) => t.days.short[d]).join(sorted.length === 2 ? ` ${t.days.and} ` : ', ');
}

/** The days part: "Every Tuesday", "Second Thursday of the month", or null when it can't be put simply. */
function patternLabel(p: Pattern): string | null {
  if (p.kind === 'weekly') return t.community.every(days(p.days)) + (p.months.length ? ` · ${months(p.months)}` : '');
  if (p.kind === 'monthly') {
    return t.community.monthly(t.days.ordinals[String(p.ordinal)]!, t.days.long[p.day]) + (p.months.length ? ` · ${months(p.months)}` : '');
  }
  return null;
}

/** "Every Tuesday · 7:00–8:30 PM", "Second Tuesday of the month · 7:30 PM", or the group's own note. */
export function describeMeeting(m: Meeting): string {
  const note = m.scheduleNote?.trim() || null;
  if (!m.rrule || !m.startLocal) return note ?? t.community.regularly;
  const start = m.startLocal.slice(0, 5);
  const time = formatTimeRange(start, endTime(start, m.durationMin));
  const when = patternLabel(rruleToPattern(m.rrule)) ?? t.community.regularly;
  return [when, time, note].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------------------------------------
// Events: when they happen

export interface EventWhen {
  startsOn: LocalDate;
  startLocal: LocalTime | null;
  endsOn: LocalDate | null;
  endLocal: LocalTime | null;
}

/** The last day of an event. */
export function eventLastDay(e: EventWhen): LocalDate {
  return e.endsOn ?? e.startsOn;
}

/**
 * "Sat, Dec 13 · 5:00–8:00 PM", "Sat, Dec 13 · All day", "Fri, Dec 12 – Sun, Dec 14",
 * "Fri, Dec 12, 7:00 PM – Sun, Dec 14, 12:00 PM".
 */
export function describeEventWhen(e: EventWhen): string {
  const start = e.startLocal?.slice(0, 5) ?? null;
  const end = e.endLocal?.slice(0, 5) ?? null;
  const multiDay = !!e.endsOn && e.endsOn !== e.startsOn;
  if (!multiDay) {
    const day = formatShortDate(e.startsOn);
    if (!start) return `${day} · ${t.community.allDay}`;
    return `${day} · ${end ? formatTimeRange(start, end) : formatTime(start)}`;
  }
  const from = start ? `${formatShortDate(e.startsOn)}, ${formatTime(start)}` : formatShortDate(e.startsOn);
  const to = end ? `${formatShortDate(e.endsOn!)}, ${formatTime(end)}` : formatShortDate(e.endsOn!);
  return t.community.range(from, to);
}

// ---------------------------------------------------------------------------------------------
// Form checks (admin and parish manager dashboards)

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const WEB = /^https?:\/\/\S+$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function contactProblems(c: { contactEmail: string; website: string }): string[] {
  const out: string[] = [];
  if (c.contactEmail.trim() && !EMAIL.test(c.contactEmail.trim())) out.push('Check the email address.');
  if (c.website.trim() && !WEB.test(c.website.trim())) out.push('Enter the full web address, starting with https://');
  return out;
}

/** Problems with a group form, in plain language (empty = OK). */
export function checkGroupForm(f: {
  name: string;
  pattern: Pattern;
  startLocal: string;
  durationMin: number;
  scheduleNote: string;
  contactEmail: string;
  website: string;
  joinUrl?: string;
  chatUrl?: string;
}): string[] {
  const out: string[] = [];
  if (!f.name.trim()) out.push('Give the group a name.');
  if (f.joinUrl?.trim() && !WEB.test(f.joinUrl.trim())) out.push('Enter the full sign-up page address, starting with https://');
  if (f.chatUrl?.trim() && !WEB.test(f.chatUrl.trim())) out.push('Enter the group chat’s full invitation link, starting with https://');
  if (f.pattern.kind === 'none') {
    if (!f.scheduleNote.trim()) out.push('Without regular meeting days, add a note such as "Meets as announced in the bulletin".');
  } else {
    if (f.pattern.kind === 'weekly' && !f.pattern.days.length) out.push('Choose at least one day.');
    if (!TIME.test(f.startLocal)) out.push('Enter a start time.');
    if (!(f.durationMin > 0 && f.durationMin <= 1440)) out.push('The end time must be after the start time.');
  }
  return [...out, ...contactProblems(f)];
}

/** Problems with an event form, in plain language (empty = OK). `today` is the parish's date. */
export function checkEventForm(f: {
  title: string;
  startsOn: string;
  startLocal: string;
  endsOn: string;
  endLocal: string;
  contactEmail: string;
  website: string;
  today: LocalDate;
  isNew: boolean;
  cost?: EventCost | null;
  costNote?: string;
  rsvp?: string;
  rsvpBy?: string;
}): string[] {
  const out: string[] = [];
  if (!f.title.trim()) out.push('Give the event a title.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.startsOn)) out.push('Choose the date.');
  else if (f.isNew && (f.endsOn || f.startsOn) < f.today) out.push('That date has already passed.');
  if (f.startLocal && !TIME.test(f.startLocal)) out.push('Check the start time.');
  if (f.endLocal && !f.startLocal) out.push('Add a start time, or leave the end time empty.');
  if (f.endsOn && f.endsOn < f.startsOn) out.push('The last day must be on or after the first day.');
  if (f.endLocal && f.startLocal && (!f.endsOn || f.endsOn === f.startsOn) && f.endLocal <= f.startLocal) {
    out.push('The end time must be after the start time.');
  }
  if (f.cost === 'price' && !f.costNote?.trim()) out.push('Say how much it costs, e.g. "$10, children free".');
  const rsvp = f.rsvp?.trim() ?? '';
  if (rsvp && !WEB.test(rsvp) && !EMAIL.test(rsvp)) out.push('For RSVPs, enter a full web address (starting with https://) or an email address.');
  if (f.rsvpBy && !rsvp) out.push('Add where to RSVP, or leave the RSVP date empty.');
  if (f.rsvpBy && /^\d{4}-\d{2}-\d{2}$/.test(f.startsOn) && f.rsvpBy > f.startsOn) out.push('The RSVP date must be on or before the event.');
  return [...out, ...contactProblems(f)];
}

// ---------------------------------------------------------------------------------------------
// The next meeting day (for "Add to calendar")

const DAY_INDEX: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

/**
 * The first meeting on or after `from` (a parish-local date), for the rules the dashboard
 * makes: weekly days or a monthly "second Tuesday", optionally only in some months.
 * Null for no regular days, or a custom rule.
 */
export function nextMeetingDate(rrule: string | null, from: LocalDate): LocalDate | null {
  const p = rruleToPattern(rrule);
  if (p.kind !== 'weekly' && p.kind !== 'monthly') return null;
  if (p.kind === 'weekly' && !p.days.length) return null;
  const start = new Date(`${from}T00:00:00Z`);
  for (let i = 0; i < 400; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    if (p.months.length && !p.months.includes(d.getUTCMonth() + 1)) continue;
    const dow = d.getUTCDay();
    if (p.kind === 'weekly') {
      if (p.days.some((x) => DAY_INDEX[x] === dow)) return d.toISOString().slice(0, 10);
      continue;
    }
    if (DAY_INDEX[p.day] !== dow) continue;
    const nth = Math.floor((d.getUTCDate() - 1) / 7) + 1;
    const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    const isLast = d.getUTCDate() + 7 > daysInMonth;
    if (p.ordinal === nth || (p.ordinal === -1 && isLast)) return d.toISOString().slice(0, 10);
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// What an event costs, and where to RSVP

export const EVENT_COSTS = ['free', 'donation', 'price'] as const;
export type EventCost = (typeof EVENT_COSTS)[number];

/** "Free of charge", "Donate what you are able", or the amount the parish entered. */
export function describeCost(cost: EventCost | null, note: string | null): { headline: string; note: string | null } | null {
  if (!cost) return note?.trim() ? { headline: note.trim(), note: null } : null;
  if (cost === 'price') return { headline: note?.trim() || t.community.cost.price, note: null };
  return { headline: t.community.cost[cost]!, note: note?.trim() || null };
}

/** An RSVP is either a web page or an email address. */
export function rsvpKind(rsvp: string): 'web' | 'email' {
  return EMAIL.test(rsvp.trim()) && !WEB.test(rsvp.trim()) ? 'email' : 'web';
}

// ---------------------------------------------------------------------------------------------
// Group chats

export type ChatPlatform = 'whatsapp' | 'telegram' | 'signal' | 'discord' | 'groupme' | 'facebook' | 'other';

const CHAT_HOSTS: [RegExp, ChatPlatform][] = [
  [/(^|\.)(chat\.whatsapp\.com|wa\.me|whatsapp\.com)$/, 'whatsapp'],
  [/(^|\.)(t\.me|telegram\.me|telegram\.dog)$/, 'telegram'],
  [/(^|\.)signal\.(group|me)$/, 'signal'],
  [/(^|\.)(discord\.gg|discord\.com|discordapp\.com)$/, 'discord'],
  [/(^|\.)groupme\.com$/, 'groupme'],
  [/(^|\.)(facebook\.com|fb\.com|m\.me|messenger\.com)$/, 'facebook'],
];

/** Which app a group chat link opens, from its address. */
export function chatPlatform(url: string): ChatPlatform {
  const host = /^https?:\/\/([^/:?#]+)/i.exec(url.trim())?.[1]?.toLowerCase() ?? '';
  return CHAT_HOSTS.find(([re]) => re.test(host))?.[1] ?? 'other';
}

export const CHAT_NAMES: Record<ChatPlatform, string> = {
  whatsapp: 'WhatsApp', telegram: 'Telegram', signal: 'Signal', discord: 'Discord', groupme: 'GroupMe',
  facebook: 'Facebook', other: 'the group chat',
};
