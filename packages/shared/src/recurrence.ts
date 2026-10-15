/**
 * Recurrence expansion: turns a service's RRULE (expressed in the parish's local
 * wall-clock time) plus schedule exceptions into concrete UTC instants.
 *
 * The rule is expanded over *calendar dates only*, with no time of day and no zone
 * involved. Each date is then combined with the local start time and resolved in the
 * parish's IANA zone. That's what makes "Saturday 15:30" stay 15:30 local across DST
 * changes instead of drifting an hour.
 *
 * DST edge cases (Luxon semantics, see recurrence.test.ts):
 *  - a local time that doesn't exist (spring-forward gap) moves forward by the gap length;
 *  - an ambiguous local time (fall-back overlap) resolves to the earlier instant.
 * Church services essentially never fall in the 02:00–03:00 window, but the behaviour
 * is deterministic and tested.
 */
import { DateTime } from 'luxon';
import * as rruleNs from 'rrule';
import type {
  LocalDate,
  LocalTime,
  Occurrence,
  RecurringService,
  ScheduleException,
  Season,
} from './types.js';

// rrule is CommonJS under Node and ESM under bundlers (Vite, Metro); accept either shape.
type RRuleModule = typeof import('rrule');
const RRule: RRuleModule['RRule'] =
  (rruleNs as unknown as RRuleModule).RRule ?? (rruleNs as unknown as { default: RRuleModule }).default.RRule;

/** Anchor used when a service has no valid_from. Only matters for INTERVAL > 1. */
const DEFAULT_ANCHOR: LocalDate = '2000-01-03'; // a Monday

export class RecurrenceError extends Error {}

export interface ExpandOptions {
  /** IANA zone of the parish, e.g. `America/Toronto`. */
  timezone: string;
  /** First local date to expand (inclusive). */
  fromDate: LocalDate;
  /** Last local date to expand (inclusive). */
  toDate: LocalDate;
}

/** Parses `HH:mm` or `HH:mm:ss`. */
export function parseLocalTime(t: LocalTime): { hour: number; minute: number } {
  const m = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(t);
  if (!m) throw new RecurrenceError(`Invalid local time "${t}"`);
  return { hour: Number(m[1]), minute: Number(m[2]) };
}

function parseLocalDate(d: LocalDate): DateTime {
  const dt = DateTime.fromISO(d, { zone: 'UTC' });
  if (!dt.isValid || !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
    throw new RecurrenceError(`Invalid local date "${d}"`);
  }
  return dt;
}

/**
 * Checks that an RRULE body is in the subset we support and is unambiguous.
 * Returns a list of problems (empty = valid). Used by the ingestion pipeline and admin UI.
 */
export function validateRrule(body: string, validFrom: LocalDate | null = null): string[] {
  const problems: string[] = [];
  if (/DTSTART|TZID/i.test(body)) {
    problems.push('Do not include DTSTART/TZID; the anchor is valid_from and the zone is the parish timezone.');
  }
  let opts: ReturnType<typeof RRule.parseString>;
  try {
    opts = RRule.parseString(body);
  } catch (e) {
    return [`Unparseable RRULE: ${(e as Error).message}`];
  }
  if (opts.freq === undefined) problems.push('FREQ is required.');
  if (opts.freq !== undefined && ![RRule.DAILY, RRule.WEEKLY, RRule.MONTHLY, RRule.YEARLY].includes(opts.freq)) {
    problems.push('Only DAILY, WEEKLY, MONTHLY and YEARLY are supported.');
  }
  if (opts.freq === RRule.WEEKLY && opts.byweekday == null) {
    problems.push('WEEKLY rules must list BYDAY explicitly.');
  }
  if (opts.byhour != null || opts.byminute != null || opts.bysecond != null) {
    problems.push('Times belong in start_local, not BYHOUR/BYMINUTE/BYSECOND.');
  }
  if ((opts.interval ?? 1) > 1 && !validFrom) {
    problems.push('INTERVAL > 1 needs valid_from as an anchor date.');
  }
  return problems;
}

/** Expands the RRULE to local calendar dates in [fromDate, toDate]. */
function ruleDates(service: RecurringService, from: DateTime, to: DateTime): DateTime[] {
  if (!service.rrule) return [];
  const problems = validateRrule(service.rrule, service.validFrom);
  if (problems.length) {
    throw new RecurrenceError(`Service ${service.id}: ${problems.join(' ')}`);
  }
  const anchor = parseLocalDate(service.validFrom ?? DEFAULT_ANCHOR);
  // "Floating" dates: UTC components stand in for local calendar dates.
  const rule = new RRule({ ...RRule.parseString(service.rrule), dtstart: anchor.toJSDate() });

  let start = from;
  let end = to;
  if (service.validFrom) start = DateTime.max(start, anchor);
  if (service.validUntil) end = DateTime.min(end, parseLocalDate(service.validUntil));
  if (end < start) return [];

  return rule
    .between(start.toJSDate(), end.endOf('day').toJSDate(), true)
    .map((d) => DateTime.fromJSDate(d, { zone: 'UTC' }).startOf('day'));
}

/** Resolves a local date + local time in `zone` to a UTC instant. */
export function toInstant(date: DateTime | LocalDate, time: LocalTime, zone: string): DateTime {
  const d = typeof date === 'string' ? parseLocalDate(date) : date;
  const { hour, minute } = parseLocalTime(time);
  const dt = DateTime.fromObject(
    { year: d.year, month: d.month, day: d.day, hour, minute },
    { zone },
  );
  if (!dt.isValid) throw new RecurrenceError(`Cannot resolve ${d.toISODate()} ${time} in ${zone}: ${dt.invalidExplanation}`);
  return dt;
}

function covers(ex: ScheduleException, date: LocalDate): boolean {
  return ex.startDate <= date && date <= ex.endDate; // ISO dates compare lexically
}

function eachDate(fromIso: LocalDate, toIso: LocalDate, clampFrom: DateTime, clampTo: DateTime): DateTime[] {
  let d = DateTime.max(parseLocalDate(fromIso), clampFrom);
  const end = DateTime.min(parseLocalDate(toIso), clampTo);
  const out: DateTime[] = [];
  while (d <= end) {
    out.push(d);
    d = d.plus({ days: 1 });
  }
  return out;
}

function occurrence(
  base: Omit<Occurrence, 'startsAt' | 'endsAt' | 'localDate' | 'localStart' | 'localEnd'>,
  date: DateTime,
  startLocal: LocalTime,
  durationMin: number,
  zone: string,
): Occurrence {
  const start = toInstant(date, startLocal, zone);
  const end = start.plus({ minutes: durationMin });
  return {
    ...base,
    startsAt: start.toUTC().toISO()!,
    endsAt: end.toUTC().toISO()!,
    localDate: date.toISODate()!,
    localStart: start.toFormat('HH:mm'),
    localEnd: end.toFormat('HH:mm'),
  };
}

/**
 * Expands all services of ONE parish over a local date window, applying exceptions.
 * Results are sorted by start time.
 *
 * Exception semantics:
 *  - CANCELLED with service_id: that service doesn't happen on those dates.
 *  - CANCELLED without service_id: no recurring services at the parish on those dates
 *    (ADDED one-offs still happen, e.g. "Holy Week: regular schedule suspended").
 *  - REPLACED (service_id required): that service moves to start_local/duration_min.
 *  - ADDED: one extra occurrence per covered date at start_local. With service_id it
 *    inherits type/language from that service; otherwise service_type is required.
 */
export function expandParish(
  services: RecurringService[],
  exceptions: ScheduleException[],
  opts: ExpandOptions,
  seasons: Season[] = [],
): Occurrence[] {
  const from = parseLocalDate(opts.fromDate);
  const to = parseLocalDate(opts.toDate);
  const zone = opts.timezone;
  if (!DateTime.local().setZone(zone).isValid) throw new RecurrenceError(`Unknown timezone "${zone}"`);

  const out: Occurrence[] = [];
  const byId = new Map(services.map((s) => [s.id, s]));
  const seasonById = new Map(seasons.map((x) => [x.id, x]));

  for (const s of services) {
    const season = s.seasonId ? seasonById.get(s.seasonId) : undefined;
    if (s.seasonId && !season) continue; // its season was removed
    for (const date of ruleDates(s, from, to)) {
      const iso = date.toISODate()!;
      if (season && (iso < season.startDate || iso > season.endDate)) continue;
      if (
        !season &&
        seasons.some(
          (x) =>
            x.parishId === s.parishId &&
            x.replacesRegular &&
            x.startDate <= iso &&
            iso <= x.endDate &&
            (x.replacedTypes === null || x.replacedTypes.includes(s.type)),
        )
      ) {
        continue; // a season replaces the regular schedule today
      }
      const applicable = exceptions.filter((e) => covers(e, iso) && e.parishId === s.parishId);
      const cancelled = applicable.some(
        (e) => e.kind === 'CANCELLED' && (e.serviceId === s.id || e.serviceId === null),
      );
      if (cancelled) continue;

      const replaced = applicable.find((e) => e.kind === 'REPLACED' && e.serviceId === s.id);
      const base = {
        serviceId: s.id,
        exceptionId: replaced?.id ?? null,
        parishId: s.parishId,
        type: s.type,
        language: s.language,
        note: replaced?.reason ?? null,
      };
      if (replaced && !replaced.startLocal) {
        throw new RecurrenceError(`REPLACED exception ${replaced.id} needs start_local`);
      }
      out.push(
        occurrence(
          base,
          date,
          replaced?.startLocal ?? s.startLocal,
          replaced?.durationMin ?? s.durationMin,
          zone,
        ),
      );
    }
  }

  for (const e of exceptions) {
    if (e.kind !== 'ADDED') continue;
    const parent = e.serviceId ? byId.get(e.serviceId) : undefined;
    const type = parent?.type ?? e.serviceType;
    if (!type || !e.startLocal) {
      throw new RecurrenceError(`ADDED exception ${e.id} needs start_local and a service_type (or service_id)`);
    }
    for (const date of eachDate(e.startDate, e.endDate, from, to)) {
      out.push(
        occurrence(
          {
            serviceId: parent?.id ?? null,
            exceptionId: e.id,
            parishId: e.parishId,
            type,
            language: e.language ?? parent?.language ?? null,
            note: e.reason,
          },
          date,
          e.startLocal,
          e.durationMin ?? parent?.durationMin ?? 60,
          zone,
        ),
      );
    }
  }

  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/**
 * The next occurrence that hasn't ended yet at `now` (an in-progress one counts),
 * searching up to `horizonDays` ahead.
 */
export function nextOccurrence(
  services: RecurringService[],
  exceptions: ScheduleException[],
  timezone: string,
  now: Date,
  horizonDays = 60,
): Occurrence | null {
  const localToday = DateTime.fromJSDate(now).setZone(timezone);
  // Start a day early so an occurrence that began before local midnight is still seen.
  const fromDate = localToday.minus({ days: 1 }).toISODate()!;
  const toDate = localToday.plus({ days: horizonDays }).toISODate()!;
  const nowIso = DateTime.fromJSDate(now).toUTC().toISO()!;
  return (
    expandParish(services, exceptions, { timezone, fromDate, toDate }).find((o) => o.endsAt > nowIso) ??
    null
  );
}
