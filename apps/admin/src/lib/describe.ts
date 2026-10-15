import { SERVICE_LABELS, formatTime, formatTimeRange, showsRange } from '@parish/shared/display';
import { DAY_NAMES, ORDINAL_NAMES, endTime, rruleToPattern } from '@parish/shared/schedule-form';
import type { ServiceRow } from './db';

/** "Saturday · 3:00–4:45 PM" style one-line description of a service, for lists and pickers. */
export function describeService(s: ServiceRow): string {
  const p = rruleToPattern(s.rrule);
  const when =
    p.kind === 'weekly'
      ? p.days.length === 5 && !p.days.includes('SA') && !p.days.includes('SU')
        ? 'Mon–Fri'
        : p.days.map((d) => (p.days.length > 1 ? DAY_NAMES[d].slice(0, 3) : DAY_NAMES[d])).join(', ')
      : p.kind === 'monthly'
        ? `${ORDINAL_NAMES[String(p.ordinal)]} ${DAY_NAMES[p.day]}`
        : p.kind === 'none'
          ? s.notes ?? 'No fixed time'
          : s.rrule ?? '';
  if (!s.start_local) return `${SERVICE_LABELS[s.type]} · ${when}`;
  const start = s.start_local.slice(0, 5);
  const time = showsRange(s.type) ? formatTimeRange(start, endTime(start, s.duration_min)) : formatTime(start);
  return `${SERVICE_LABELS[s.type]} · ${when} · ${time}`;
}
