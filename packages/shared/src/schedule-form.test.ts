import { describe, expect, it } from 'vitest';
import { checkServiceForm, durationBetween, endTime, patternToRrule, rruleToPattern, type Pattern } from './schedule-form.js';

describe('pattern ⇄ RRULE', () => {
  const cases: [Pattern, string | null][] = [
    [{ kind: 'weekly', days: ['SA'], months: [] }, 'FREQ=WEEKLY;BYDAY=SA'],
    [{ kind: 'weekly', days: ['MO', 'TU', 'WE', 'TH', 'FR'], months: [] }, 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'],
    [{ kind: 'weekly', days: ['SA'], months: [7, 8] }, 'FREQ=WEEKLY;BYDAY=SA;BYMONTH=7,8'],
    [{ kind: 'monthly', ordinal: 1, day: 'FR', months: [] }, 'FREQ=MONTHLY;BYDAY=1FR'],
    [{ kind: 'monthly', ordinal: -1, day: 'SU', months: [] }, 'FREQ=MONTHLY;BYDAY=-1SU'],
    [{ kind: 'none' }, null],
  ];

  it.each(cases)('round-trips %j', (pattern, rrule) => {
    expect(patternToRrule(pattern)).toBe(rrule);
    expect(rruleToPattern(rrule)).toEqual(pattern);
  });

  it('orders days Monday→Sunday whatever order they were ticked', () => {
    expect(patternToRrule({ kind: 'weekly', days: ['SU', 'MO', 'WE'], months: [] })).toBe('FREQ=WEEKLY;BYDAY=MO,WE,SU');
  });

  it('keeps rules the form cannot express as custom text', () => {
    expect(rruleToPattern('FREQ=WEEKLY;INTERVAL=2;BYDAY=TH')).toEqual({ kind: 'custom', rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TH' });
    expect(rruleToPattern('FREQ=DAILY')).toEqual({ kind: 'custom', rrule: 'FREQ=DAILY' });
  });
});

describe('times', () => {
  it('computes end times and durations, including past midnight', () => {
    expect(endTime('15:00', 105)).toBe('16:45');
    expect(endTime('22:00', 360)).toBe('04:00');
    expect(durationBetween('15:00', '16:45')).toBe(105);
    expect(durationBetween('22:00', '04:00')).toBe(360);
  });
});

describe('checkServiceForm', () => {
  const base = { startLocal: '15:00', durationMin: 60, notes: '', validFrom: null, validUntil: null };

  it('accepts a normal weekly service', () => {
    expect(checkServiceForm({ ...base, pattern: { kind: 'weekly', days: ['SA'], months: [] } })).toEqual([]);
  });

  it('explains what is missing in plain language', () => {
    expect(checkServiceForm({ ...base, pattern: { kind: 'weekly', days: [], months: [] } })).toContain('Choose at least one day.');
    expect(checkServiceForm({ ...base, startLocal: '', pattern: { kind: 'weekly', days: ['SA'], months: [] } })).toContain('Enter a start time.');
    expect(checkServiceForm({ ...base, pattern: { kind: 'none' } })[0]).toMatch(/add a note/);
    expect(checkServiceForm({ ...base, pattern: { kind: 'none' }, notes: 'By appointment' })).toEqual([]);
  });

  it('validates custom rules', () => {
    expect(checkServiceForm({ ...base, pattern: { kind: 'custom', rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TH' } })).not.toEqual([]);
    expect(
      checkServiceForm({ ...base, validFrom: '2026-10-01', pattern: { kind: 'custom', rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TH' } }),
    ).toEqual([]);
  });
});
