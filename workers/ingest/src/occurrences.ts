/**
 * Regenerates `service_occurrence` for a rolling window from `service` + `schedule_exception`.
 * Run nightly and after any schedule edit:  npm run occurrences
 *
 * Each parish is regenerated in its own transaction, so one bad rule can't block the rest;
 * failures are reported and the process exits non-zero.
 */
import { DateTime } from 'luxon';
import {
  expandParish,
  type Occurrence,
  type RecurringService,
  type ScheduleException,
  type Season,
  type ServiceType,
  type ExceptionKind,
} from '@parish/shared';
import { connect, type Sql } from './db.js';
import { linkParishTimes } from './linking.js';

export const WINDOW_PAST_DAYS = 1;
// 120 days so Christmas and Holy Week schedules show well ahead of time.
export const WINDOW_FUTURE_DAYS = 120;

interface ServiceRow {
  id: string; parish_id: string; type: ServiceType; language: string | null; rrule: string | null;
  start_local: string | null; duration_min: number; valid_from: string | null; valid_until: string | null;
  season_id: string | null;
}
interface SeasonRow {
  id: string; parish_id: string; start_date: string; end_date: string; replaces_regular: boolean;
  replaced_types: ServiceType[] | null;
}
interface ExceptionRow {
  id: string; parish_id: string; service_id: string | null; kind: ExceptionKind; start_date: string; end_date: string;
  start_local: string | null; duration_min: number | null; service_type: ServiceType | null; language: string | null; reason: string | null;
}

export function toService(r: ServiceRow): RecurringService {
  return {
    id: r.id, parishId: r.parish_id, type: r.type, language: r.language, rrule: r.rrule,
    startLocal: r.start_local ?? '00:00', durationMin: r.duration_min,
    validFrom: r.valid_from, validUntil: r.valid_until, seasonId: r.season_id,
  };
}

export function toSeason(r: SeasonRow): Season {
  return {
    id: r.id, parishId: r.parish_id, startDate: r.start_date, endDate: r.end_date,
    replacesRegular: r.replaces_regular, replacedTypes: r.replaced_types,
  };
}

export function toException(r: ExceptionRow): ScheduleException {
  return {
    id: r.id, parishId: r.parish_id, serviceId: r.service_id, kind: r.kind,
    startDate: r.start_date, endDate: r.end_date, startLocal: r.start_local, durationMin: r.duration_min,
    serviceType: r.service_type, language: r.language, reason: r.reason,
  };
}

export function windowFor(timezone: string, now: Date) {
  const today = DateTime.fromJSDate(now).setZone(timezone).startOf('day');
  return {
    fromDate: today.minus({ days: WINDOW_PAST_DAYS }).toISODate()!,
    toDate: today.plus({ days: WINDOW_FUTURE_DAYS }).toISODate()!,
  };
}

export async function regenerateParish(sql: Sql, parishId: string, timezone: string, now = new Date()): Promise<number> {
  const window = windowFor(timezone, now);
  return sql.begin(async (tx) => {
    // Times written relative to a Mass ("following the 12:10 PM Mass") become real times first.
    await linkParishTimes(tx, parishId);
    const services = await tx<ServiceRow[]>`
      select id, parish_id, type, language, rrule, start_local::text, duration_min,
             valid_from::text, valid_until::text, season_id
      from service where parish_id = ${parishId} and status = 'live' and rrule is not null`;
    const exceptions = await tx<ExceptionRow[]>`
      select id, parish_id, service_id, kind, start_date::text, end_date::text, start_local::text,
             duration_min, service_type, language, reason
      from schedule_exception
      where parish_id = ${parishId} and end_date >= ${window.fromDate} and start_date <= ${window.toDate}`;

    const seasons = await tx<SeasonRow[]>`
      select id, parish_id, start_date::text, end_date::text, replaces_regular, replaced_types::text[] as replaced_types
      from schedule_season
      where parish_id = ${parishId} and end_date >= ${window.fromDate} and start_date <= ${window.toDate}`;

    const occ: Occurrence[] = expandParish(
      services.map(toService), exceptions.map(toException), { timezone, ...window }, seasons.map(toSeason),
    );

    await tx`delete from service_occurrence where parish_id = ${parishId}`;
    if (occ.length) {
      const rows = occ.map((o) => ({
        parish_id: o.parishId, service_id: o.serviceId, exception_id: o.exceptionId, type: o.type,
        language: o.language, starts_at: o.startsAt, ends_at: o.endsAt, local_date: o.localDate,
        local_start: o.localStart, local_end: o.localEnd, note: o.note,
      }));
      await tx`insert into service_occurrence ${tx(rows)}`;
    }
    return occ.length;
  });
}

export async function regenerateAll(sql: Sql, now = new Date()) {
  const parishes = await sql<{ id: string; name: string; timezone: string }[]>`
    select id, name, timezone from parish where is_active order by name`;
  let total = 0;
  const failures: { parish: string; error: string }[] = [];
  for (const p of parishes) {
    try {
      total += await regenerateParish(sql, p.id, p.timezone, now);
    } catch (e) {
      failures.push({ parish: p.name, error: (e as Error).message });
    }
  }
  return { parishes: parishes.length, occurrences: total, failures };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sql = connect();
  try {
    const r = await regenerateAll(sql);
    console.log(`Generated ${r.occurrences} occurrences for ${r.parishes} parishes.`);
    // Nightly housekeeping: reporters' emails are kept only 90 days after a report is resolved.
    const [row] = await sql<{ purged: number }[]>`select purge_old_report_emails() as purged`;
    if (row?.purged) console.log(`Removed ${row.purged} reporter email(s) past the 90-day retention.`);
    for (const f of r.failures) console.error(`  ✗ ${f.parish}: ${f.error}`);
    process.exitCode = r.failures.length ? 1 : 0;
  } finally {
    await sql.end();
  }
}
