export const SERVICE_TYPES = ['MASS', 'CONFESSION', 'ADORATION', 'ROSARY', 'OTHER'] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

export const EXCEPTION_KINDS = ['CANCELLED', 'REPLACED', 'ADDED'] as const;
export type ExceptionKind = (typeof EXCEPTION_KINDS)[number];

/** A local calendar date, `YYYY-MM-DD`, in the parish's timezone. */
export type LocalDate = string;
/** A local wall-clock time, `HH:mm` (or `HH:mm:ss`), in the parish's timezone. */
export type LocalTime = string;

/** The parts of a `service` row the recurrence expander needs. */
export interface RecurringService {
  id: string;
  parishId: string;
  type: ServiceType;
  language: string | null;
  /**
   * RRULE body without DTSTART, e.g. `FREQ=WEEKLY;BYDAY=SA` or `FREQ=MONTHLY;BYDAY=1FR`.
   * `null` means no fixed time (e.g. "by appointment only") and expands to nothing.
   */
  rrule: string | null;
  startLocal: LocalTime;
  durationMin: number;
  /** First date the schedule applies (inclusive). Required when INTERVAL > 1, as the anchor. */
  validFrom: LocalDate | null;
  /** Last date the schedule applies (inclusive). */
  validUntil: LocalDate | null;
  /** Set for services that belong to a season (e.g. a summer schedule); they only occur within it. */
  seasonId?: string | null;
}

/**
 * A stretch of dates with its own schedule, e.g. "Summer schedule, Jul 1 – Sep 1".
 * Its services only occur inside the range; if `replacesRegular`, the parish's regular
 * services (of `replacedTypes`, or all types) don't occur inside it.
 */
export interface Season {
  id: string;
  parishId: string;
  startDate: LocalDate;
  endDate: LocalDate;
  replacesRegular: boolean;
  /** null = every type. */
  replacedTypes: ServiceType[] | null;
}

export interface ScheduleException {
  id: string;
  parishId: string;
  /** `null` applies to every service at the parish (only meaningful for CANCELLED). */
  serviceId: string | null;
  kind: ExceptionKind;
  startDate: LocalDate;
  endDate: LocalDate;
  /** REPLACED / ADDED: the new start time. */
  startLocal: LocalTime | null;
  /** REPLACED / ADDED: the new duration; REPLACED falls back to the service's own. */
  durationMin: number | null;
  /** ADDED only: what kind of service is being added. */
  serviceType: ServiceType | null;
  language: string | null;
  reason: string | null;
}

export interface Occurrence {
  /** Set for occurrences of a recurring service; `null` for one-off ADDED exceptions. */
  serviceId: string | null;
  /** Set when an exception produced or altered this occurrence. */
  exceptionId: string | null;
  parishId: string;
  type: ServiceType;
  language: string | null;
  /** ISO-8601 instant in UTC. */
  startsAt: string;
  endsAt: string;
  localDate: LocalDate;
  /** Parish-local wall-clock start/end, `HH:mm`. */
  localStart: LocalTime;
  localEnd: LocalTime;
  note: string | null;
}
