import { expandParish } from '@parish/shared/recurrence';
import type { Occurrence, RecurringService, ScheduleException, Season } from '@parish/shared/types';
import { must, supabase, type ExceptionRow, type SeasonRow, type ServiceRow } from './db';

/** Same window as the nightly worker: yesterday through 120 days ahead, in the parish's zone. */
function windowFor(timezone: string, now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const day = (offset: number) => fmt.format(new Date(now.getTime() + offset * 86_400_000));
  return { fromDate: day(-1), toDate: day(120) };
}

export function toRecurring(s: ServiceRow): RecurringService {
  return {
    id: s.id, parishId: s.parish_id, type: s.type, language: s.language, rrule: s.rrule,
    startLocal: (s.start_local ?? '00:00').slice(0, 5), durationMin: s.duration_min,
    validFrom: s.valid_from, validUntil: s.valid_until, seasonId: s.season_id,
  };
}

export function toSeason(x: SeasonRow): Season {
  return {
    id: x.id, parishId: x.parish_id, startDate: x.start_date, endDate: x.end_date,
    replacesRegular: x.replaces_regular, replacedTypes: x.replaced_types,
  };
}

export function toException(e: ExceptionRow): ScheduleException {
  return {
    id: e.id, parishId: e.parish_id, serviceId: e.service_id, kind: e.kind, startDate: e.start_date,
    endDate: e.end_date, startLocal: e.start_local?.slice(0, 5) ?? null, durationMin: e.duration_min,
    serviceType: e.service_type, language: e.language, reason: e.reason,
  };
}

export function expandForPreview(
  services: ServiceRow[],
  exceptions: ExceptionRow[],
  timezone: string,
  seasons: SeasonRow[] = [],
): Occurrence[] {
  const live = services.filter((s) => s.status === 'live' && s.rrule);
  return expandParish(live.map(toRecurring), exceptions.map(toException), { timezone, ...windowFor(timezone) }, seasons.map(toSeason));
}

/**
 * Recomputes a parish's upcoming times after an edit, so the app shows changes at once.
 * Uses the same expansion code as the nightly worker.
 */
export async function regenerateParish(parishId: string, timezone: string): Promise<number> {
  const services = must(await supabase.from('service').select('*').eq('parish_id', parishId)) as ServiceRow[];
  const exceptions = must(await supabase.from('schedule_exception').select('*').eq('parish_id', parishId)) as ExceptionRow[];
  const seasons = must(await supabase.from('schedule_season').select('*').eq('parish_id', parishId)) as SeasonRow[];
  const parish = must(await supabase.from('parish').select('is_active').eq('id', parishId).single()) as { is_active: boolean };
  const occ = parish.is_active ? expandForPreview(services, exceptions, timezone, seasons) : [];
  const rows = occ.map((o) => ({
    service_id: o.serviceId, exception_id: o.exceptionId, type: o.type, language: o.language,
    starts_at: o.startsAt, ends_at: o.endsAt, local_date: o.localDate, local_start: o.localStart,
    local_end: o.localEnd, note: o.note,
  }));
  return must(await supabase.rpc('replace_parish_occurrences', { p_parish_id: parishId, p_rows: rows })) as number;
}
