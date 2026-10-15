import { describe, expect, it } from 'vitest';
import {
  expandParish,
  nextOccurrence,
  RecurrenceError,
  toInstant,
  validateRrule,
} from './recurrence.js';
import type { RecurringService, ScheduleException, Season } from './types.js';

const TZ = 'America/Toronto';
// Toronto DST: ends Sun 2026-11-01 02:00 EDT → 01:00 EST; starts Sun 2027-03-14 02:00 EST → 03:00 EDT.

function svc(over: Partial<RecurringService> = {}): RecurringService {
  return {
    id: 'svc-1',
    parishId: 'p-1',
    type: 'CONFESSION',
    language: 'en',
    rrule: 'FREQ=WEEKLY;BYDAY=SA',
    startLocal: '15:30',
    durationMin: 60,
    validFrom: null,
    validUntil: null,
    ...over,
  };
}

function ex(over: Partial<ScheduleException>): ScheduleException {
  return {
    id: 'ex-1',
    parishId: 'p-1',
    serviceId: null,
    kind: 'CANCELLED',
    startDate: '2026-01-01',
    endDate: '2026-01-01',
    startLocal: null,
    durationMin: null,
    serviceType: null,
    language: null,
    reason: null,
    ...over,
  };
}

const starts = (services: RecurringService[], exceptions: ScheduleException[], fromDate: string, toDate: string) =>
  expandParish(services, exceptions, { timezone: TZ, fromDate, toDate }).map((o) => o.startsAt);

describe('weekly rules across DST', () => {
  it('keeps Saturday 15:30 local across the November fall-back', () => {
    expect(starts([svc()], [], '2026-10-24', '2026-11-14')).toEqual([
      '2026-10-24T19:30:00.000Z', // EDT (UTC-4)
      '2026-10-31T19:30:00.000Z', // EDT, the day before the change
      '2026-11-07T20:30:00.000Z', // EST (UTC-5)
      '2026-11-14T20:30:00.000Z',
    ]);
  });

  it('keeps Sunday 09:00 local across the March spring-forward', () => {
    const mass = svc({ type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=SU', startLocal: '09:00' });
    expect(starts([mass], [], '2027-03-07', '2027-03-21')).toEqual([
      '2027-03-07T14:00:00.000Z', // EST
      '2027-03-14T13:00:00.000Z', // EDT, on the day of the change
      '2027-03-21T13:00:00.000Z',
    ]);
  });

  it('resolves a service on the fall-back Sunday itself in EST', () => {
    const mass = svc({ type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=SU', startLocal: '09:00' });
    expect(starts([mass], [], '2026-11-01', '2026-11-01')).toEqual(['2026-11-01T14:00:00.000Z']);
  });

  it('treats duration as elapsed time when an overnight vigil spans the change', () => {
    const vigil = svc({ type: 'ADORATION', startLocal: '22:00', durationMin: 360 });
    const [o] = expandParish([vigil], [], { timezone: TZ, fromDate: '2026-10-31', toDate: '2026-10-31' });
    expect(o!.startsAt).toBe('2026-11-01T02:00:00.000Z'); // 22:00 EDT
    expect(o!.endsAt).toBe('2026-11-01T08:00:00.000Z'); // 03:00 EST, six real hours later
    expect([o!.localStart, o!.localEnd]).toEqual(['22:00', '03:00']);
  });

  it('expands several weekdays from one rule', () => {
    const daily = svc({ type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', startLocal: '08:00' });
    const out = expandParish([daily], [], { timezone: TZ, fromDate: '2026-10-19', toDate: '2026-10-25' });
    expect(out.map((o) => o.localDate)).toEqual(['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23']);
  });
});

describe('DST edge times (deterministic, documented behaviour)', () => {
  it('moves a non-existent spring-forward time forward by the gap', () => {
    // 02:30 doesn't exist on 2027-03-14 in Toronto.
    expect(toInstant('2027-03-14', '02:30', TZ).toUTC().toISO()).toBe('2027-03-14T07:30:00.000Z'); // 03:30 EDT
  });

  it('resolves an ambiguous fall-back time to the earlier instant', () => {
    // 01:30 happens twice on 2026-11-01; we pick the first (EDT).
    expect(toInstant('2026-11-01', '01:30', TZ).toUTC().toISO()).toBe('2026-11-01T05:30:00.000Z');
  });

  it('does not depend on the host machine timezone', () => {
    // vitest.config sets TZ=Asia/Tokyo for the whole run; the results above would
    // be wrong if anything leaked the system zone. Check it is actually in effect.
    expect(new Date('2026-01-01T00:00:00Z').getTimezoneOffset()).toBe(-540);
  });

  it('works for other zones, including ones without DST', () => {
    // Regina is UTC-6 all year. (Avoid hard-coding zones whose rules are in flux:
    // tzdata 2026c already has British Columbia on permanent UTC-7.)
    const mass = svc({ rrule: 'FREQ=WEEKLY;BYDAY=SU', startLocal: '10:00' });
    const out = expandParish([mass], [], { timezone: 'America/Regina', fromDate: '2026-10-25', toDate: '2026-11-01' });
    expect(out.map((o) => o.startsAt)).toEqual(['2026-10-25T16:00:00.000Z', '2026-11-01T16:00:00.000Z']);
  });
});

describe('monthly and seasonal rules', () => {
  it('handles First Fridays', () => {
    const ff = svc({ type: 'ADORATION', rrule: 'FREQ=MONTHLY;BYDAY=1FR', startLocal: '19:00' });
    const out = expandParish([ff], [], { timezone: TZ, fromDate: '2026-10-15', toDate: '2027-01-31' });
    expect(out.map((o) => o.localDate)).toEqual(['2026-11-06', '2026-12-04', '2027-01-01']);
  });

  it('handles last Sunday of the month', () => {
    const r = svc({ rrule: 'FREQ=MONTHLY;BYDAY=-1SU', startLocal: '14:00' });
    const out = expandParish([r], [], { timezone: TZ, fromDate: '2026-10-01', toDate: '2026-12-31' });
    expect(out.map((o) => o.localDate)).toEqual(['2026-10-25', '2026-11-29', '2026-12-27']);
  });

  it('respects valid_from / valid_until (a summer schedule)', () => {
    const summer = svc({ validFrom: '2027-07-01', validUntil: '2027-08-31', rrule: 'FREQ=WEEKLY;BYDAY=SA' });
    const out = expandParish([summer], [], { timezone: TZ, fromDate: '2027-06-20', toDate: '2027-09-15' });
    expect(out[0]!.localDate).toBe('2027-07-03');
    expect(out.at(-1)!.localDate).toBe('2027-08-28');
    expect(out).toHaveLength(9);
  });

  it('supports a recurring annual season via BYMONTH', () => {
    const r = svc({ rrule: 'FREQ=WEEKLY;BYDAY=SA;BYMONTH=7,8' });
    const out = expandParish([r], [], { timezone: TZ, fromDate: '2027-06-01', toDate: '2027-09-30' });
    expect(out.every((o) => o.localDate >= '2027-07-01' && o.localDate <= '2027-08-31')).toBe(true);
    expect(out).toHaveLength(9);
  });

  it('anchors fortnightly rules on valid_from', () => {
    const r = svc({ rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TH', validFrom: '2026-10-01' });
    const out = expandParish([r], [], { timezone: TZ, fromDate: '2026-10-01', toDate: '2026-11-05' });
    expect(out.map((o) => o.localDate)).toEqual(['2026-10-01', '2026-10-15', '2026-10-29']);
  });

  it('expands "by appointment" services (no rrule) to nothing', () => {
    expect(starts([svc({ rrule: null })], [], '2026-10-01', '2026-12-31')).toEqual([]);
  });
});

describe('exceptions', () => {
  const sat = svc();

  it('cancels one service on a date', () => {
    const out = starts([sat], [ex({ serviceId: 'svc-1', startDate: '2026-10-31', endDate: '2026-10-31' })], '2026-10-24', '2026-11-07');
    expect(out).toEqual(['2026-10-24T19:30:00.000Z', '2026-11-07T20:30:00.000Z']);
  });

  it('cancels every service at the parish when service_id is null', () => {
    const mass = svc({ id: 'svc-2', type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=SA', startLocal: '17:00' });
    const out = starts([sat, mass], [ex({ startDate: '2026-12-24', endDate: '2026-12-26' })], '2026-12-19', '2027-01-02');
    expect(out).toHaveLength(4); // Dec 19 ×2, Jan 2 ×2 — Dec 26 cancelled
    expect(out.some((s) => s.startsWith('2026-12-26'))).toBe(false);
  });

  it('does not let another parish’s exception leak in', () => {
    const out = starts([sat], [ex({ parishId: 'p-other', startDate: '2026-10-31', endDate: '2026-10-31' })], '2026-10-31', '2026-10-31');
    expect(out).toHaveLength(1);
  });

  it('replaces the time of a service, keeping the note', () => {
    const out = expandParish(
      [sat],
      [ex({ id: 'ex-r', kind: 'REPLACED', serviceId: 'svc-1', startDate: '2026-12-19', endDate: '2026-12-19', startLocal: '10:00', durationMin: 180, reason: 'Advent penance service' })],
      { timezone: TZ, fromDate: '2026-12-19', toDate: '2026-12-19' },
    );
    expect(out).toEqual([
      expect.objectContaining({
        startsAt: '2026-12-19T15:00:00.000Z',
        endsAt: '2026-12-19T18:00:00.000Z',
        exceptionId: 'ex-r',
        note: 'Advent penance service',
      }),
    ]);
  });

  it('adds one-off services that survive a parish-wide suspension (Holy Week)', () => {
    const exceptions = [
      ex({ id: 'hw', startDate: '2027-03-22', endDate: '2027-03-27', reason: 'Holy Week schedule' }),
      ex({ id: 'gf', kind: 'ADDED', serviceType: 'CONFESSION', startDate: '2027-03-26', endDate: '2027-03-26', startLocal: '10:00', durationMin: 120, reason: 'Good Friday' }),
    ];
    const out = expandParish([sat], exceptions, { timezone: TZ, fromDate: '2027-03-20', toDate: '2027-04-03' });
    expect(out.map((o) => [o.localDate, o.note])).toEqual([
      ['2027-03-20', null],
      ['2027-03-26', 'Good Friday'],
      ['2027-04-03', null],
    ]);
    expect(out[1]!.serviceId).toBeNull();
  });

  it('ADDED with a service_id inherits type and language', () => {
    const out = expandParish(
      [svc({ language: 'pl' })],
      [ex({ kind: 'ADDED', serviceId: 'svc-1', startDate: '2026-12-23', endDate: '2026-12-23', startLocal: '18:00' })],
      { timezone: TZ, fromDate: '2026-12-23', toDate: '2026-12-23' },
    );
    expect(out).toEqual([expect.objectContaining({ type: 'CONFESSION', language: 'pl', serviceId: 'svc-1' })]);
    expect(out[0]!.startsAt).toBe('2026-12-23T23:00:00.000Z'); // 18:00 EST
    expect(out[0]!.endsAt).toBe('2026-12-24T00:00:00.000Z'); // inherited 60 min
  });
});

describe('nextOccurrence', () => {
  const sat = svc();

  it('returns an in-progress occurrence', () => {
    const now = new Date('2026-10-31T19:45:00Z'); // Sat 15:45 EDT
    expect(nextOccurrence([sat], [], TZ, now)?.startsAt).toBe('2026-10-31T19:30:00.000Z');
  });

  it('skips one that has ended, landing correctly after the DST change', () => {
    const now = new Date('2026-10-31T20:31:00Z'); // Sat 16:31 EDT
    expect(nextOccurrence([sat], [], TZ, now)?.startsAt).toBe('2026-11-07T20:30:00.000Z');
  });

  it('honours the local date, not the UTC date, near midnight', () => {
    // Fri 2026-10-30 22:00 EDT is already Saturday in UTC.
    const now = new Date('2026-10-31T02:00:00Z');
    expect(nextOccurrence([sat], [], TZ, now)?.localDate).toBe('2026-10-31');
  });

  it('returns null when nothing is within the horizon', () => {
    expect(nextOccurrence([svc({ rrule: null })], [], TZ, new Date())).toBeNull();
  });
});

describe('validateRrule', () => {
  it('accepts the supported subset', () => {
    expect(validateRrule('FREQ=WEEKLY;BYDAY=SA')).toEqual([]);
    expect(validateRrule('FREQ=MONTHLY;BYDAY=1FR')).toEqual([]);
  });

  it('rejects ambiguous or out-of-scope rules', () => {
    expect(validateRrule('FREQ=WEEKLY')).not.toEqual([]);
    expect(validateRrule('FREQ=WEEKLY;BYDAY=SA;BYHOUR=15')).not.toEqual([]);
    expect(validateRrule('FREQ=WEEKLY;INTERVAL=2;BYDAY=TH')).not.toEqual([]);
    expect(validateRrule('DTSTART:20260101T000000Z\nRRULE:FREQ=WEEKLY;BYDAY=SA')).not.toEqual([]);
    expect(validateRrule('FREQ=HOURLY')).not.toEqual([]);
  });

  it('makes expansion throw on invalid rules', () => {
    expect(() => expandParish([svc({ rrule: 'FREQ=WEEKLY' })], [], { timezone: TZ, fromDate: '2026-10-01', toDate: '2026-10-31' })).toThrow(RecurrenceError);
  });

  it('rejects unknown timezones', () => {
    expect(() => expandParish([svc()], [], { timezone: 'Mars/Olympus', fromDate: '2026-10-01', toDate: '2026-10-31' })).toThrow(RecurrenceError);
  });
});

describe('seasons', () => {
  const regularSun = svc({ id: 'reg', type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=SU', startLocal: '09:00' });
  const regularSat = svc({ id: 'conf', type: 'CONFESSION', rrule: 'FREQ=WEEKLY;BYDAY=SA', startLocal: '15:30' });
  const summerSun = svc({ id: 'sum', type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=SU', startLocal: '10:00', seasonId: 'summer' });
  const summer: Season = {
    id: 'summer', parishId: 'p-1', startDate: '2027-07-01', endDate: '2027-08-31', replacesRegular: true, replacedTypes: ['MASS'],
  };
  const run = (seasons: Season[], fromDate: string, toDate: string) =>
    expandParish([regularSun, regularSat, summerSun], [], { timezone: TZ, fromDate, toDate }, seasons);

  it('replaces the regular Mass inside the season and uses the seasonal time', () => {
    const out = run([summer], '2027-06-20', '2027-07-11').filter((o) => o.type === 'MASS');
    expect(out.map((o) => [o.localDate, o.localStart, o.serviceId])).toEqual([
      ['2027-06-20', '09:00', 'reg'],
      ['2027-06-27', '09:00', 'reg'],
      ['2027-07-04', '10:00', 'sum'],
      ['2027-07-11', '10:00', 'sum'],
    ]);
  });

  it('leaves types the season does not replace alone', () => {
    const conf = run([summer], '2027-07-01', '2027-07-31').filter((o) => o.type === 'CONFESSION');
    expect(conf).toHaveLength(5);
  });

  it('replaces every type when replacedTypes is null', () => {
    const all = run([{ ...summer, replacedTypes: null }], '2027-07-01', '2027-07-31');
    expect(all.every((o) => o.serviceId === 'sum')).toBe(true);
  });

  it('can add seasonal times without replacing anything', () => {
    const out = run([{ ...summer, replacesRegular: false }], '2027-07-04', '2027-07-04');
    expect(out.map((o) => o.serviceId).sort()).toEqual(['reg', 'sum']);
  });

  it('drops services whose season no longer exists', () => {
    expect(run([], '2027-07-04', '2027-07-04').map((o) => o.serviceId)).toEqual(['reg']);
  });

  it('applies exceptions to seasonal services and keeps local times across DST', () => {
    const fall: Season = { id: 'fall', parishId: 'p-1', startDate: '2026-10-25', endDate: '2026-11-08', replacesRegular: true, replacedTypes: ['MASS'] };
    const fallSun = svc({ id: 'f', type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=SU', startLocal: '11:00', seasonId: 'fall' });
    const out = expandParish(
      [regularSun, fallSun],
      [ex({ serviceId: 'f', startDate: '2026-11-08', endDate: '2026-11-08' })],
      { timezone: TZ, fromDate: '2026-10-18', toDate: '2026-11-15' },
      [fall],
    );
    expect(out.map((o) => [o.localDate, o.localStart, o.startsAt])).toEqual([
      ['2026-10-18', '09:00', '2026-10-18T13:00:00.000Z'],
      ['2026-10-25', '11:00', '2026-10-25T15:00:00.000Z'], // EDT
      ['2026-11-01', '11:00', '2026-11-01T16:00:00.000Z'], // EST, same wall-clock time
      ['2026-11-15', '09:00', '2026-11-15T14:00:00.000Z'], // Nov 8 cancelled; season over
    ]);
  });
});
