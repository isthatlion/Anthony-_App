import {
  SERVICE_LABELS,
  deviceLocalDate,
  formatDay,
  formatTime,
  formatTimeRange,
  languageName,
  showsRange,
  weeklySchedule,
} from '@parish/shared/display';
import { useState } from 'react';
import type { ExceptionRow, SeasonRow, ServiceRow } from '../lib/db';
import { expandForPreview } from '../lib/regenerate';

/** Shows exactly what the app will show: the weekly schedule and the next few dates. */
export function SchedulePreview({
  services,
  exceptions,
  timezone,
  seasons = [],
}: {
  services: ServiceRow[];
  exceptions: ExceptionRow[];
  timezone: string;
  seasons?: SeasonRow[];
}) {
  const [now] = useState(() => new Date());
  // The weekly view shows the regular schedule; seasonal times appear in the dates on the right.
  const live = services.filter((s) => s.status === 'live' && !s.season_id);
  const sections = weeklySchedule(
    live.map((s) => ({
      type: s.type, rrule: s.rrule, startLocal: s.start_local, durationMin: s.duration_min,
      language: s.language, notes: s.notes, isVigil: s.is_vigil, byAppointment: s.by_appointment,
      validFrom: s.valid_from, validUntil: s.valid_until,
    })),
  );
  let upcoming: ReturnType<typeof expandForPreview> = [];
  let error: string | null = null;
  try {
    upcoming = expandForPreview(services, exceptions, timezone, seasons).filter((o) => o.endsAt > now.toISOString()).slice(0, 10);
  } catch (e) {
    error = (e as Error).message;
  }
  const today = deviceLocalDate(now);

  return (
    <div className="grid2 preview">
      <div className="stack">
        <h3>Weekly schedule (as shown in the app)</h3>
        {sections.length === 0 && <p className="muted">No times yet.</p>}
        {sections.map((sec) => (
          <div key={sec.type} className="stack" style={{ gap: 2 }}>
            <strong>{sec.title}</strong>
            {sec.rows.map((r, i) => (
              <div key={i} className="sched-row">
                <span className="muted">{r.entries.length ? r.label : ''}</span>
                <span>
                  {r.entries.length
                    ? r.entries.map((e) => `${e.time}${e.language && e.language !== 'en' ? ` (${languageName(e.language)})` : ''}${e.note ? ` · ${e.note}` : ''}`).join(', ')
                    : r.label}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="stack">
        <h3>Next 10 dates</h3>
        {error ? <div className="banner error">{error}</div> : null}
        {upcoming.length === 0 && !error && <p className="muted">Nothing scheduled in the next 60 days.</p>}
        {upcoming.map((o, i) => (
          <div key={i} className="row small" style={{ gap: 8 }}>
            <strong style={{ minWidth: 190 }}>
              {formatDay(o.localDate, today)} · {showsRange(o.type) ? formatTimeRange(o.localStart, o.localEnd) : formatTime(o.localStart)}
            </strong>
            <span>{SERVICE_LABELS[o.type]}</span>
            {o.note ? <span className="pill accent">{o.note}</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
