import { describe, expect, it } from 'vitest';
import { planChanges, type ServiceForChange } from './bulletin-changes';

const svc = (id: string, type: string, byday: string, start: string, language: string | null = null): ServiceForChange =>
  ({ id, type, rrule: `FREQ=WEEKLY;BYDAY=${byday}`, start_local: `${start}:00`, language });

describe('planChanges', () => {
  const services = [
    svc('vigil', 'MASS', 'SA', '17:00'),
    svc('weekday', 'MASS', 'MO,TU,WE,TH,FR', '08:00'),
    svc('sunday', 'MASS', 'SU', '09:00'),
  ];

  it('a moved vigil: the old one is retired and a new one added', () => {
    expect(planChanges(services, [{ key: 'MASS SA 17:30', line: 'Saturday 5:30 pm' }], ['MASS SA 17:00'])).toEqual({
      update: [], retire: ['vigil'], skipped: [],
      insert: [{ type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=SA', start_local: '17:30', duration_min: 60, language: null, is_vigil: true, source_snippet: 'Saturday 5:30 pm' }],
    });
  });

  it('a day taken out of a weekday Mass, and a day added to the Sunday time', () => {
    const plan = planChanges(services, [{ key: 'MASS SA 09:00' }], ['MASS WE 08:00']);
    expect(plan.update).toEqual([
      { id: 'weekday', rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,TH,FR' },
      { id: 'sunday', rrule: 'FREQ=WEEKLY;BYDAY=SA,SU' },
    ]);
    expect(plan.insert).toEqual([]);
  });

  it('new times of the same kind share one rule; a given end sets the length', () => {
    const plan = planChanges(services, [
      { key: 'CONFESSION SA 16:00', durationMin: 45 }, { key: 'CONFESSION WE 16:00', durationMin: 45 },
    ], []);
    expect(plan.insert).toEqual([{ type: 'CONFESSION', rrule: 'FREQ=WEEKLY;BYDAY=WE,SA', start_local: '16:00', duration_min: 45, language: null, is_vigil: false, source_snippet: null }]);
  });

  it('a different language is a different Mass', () => {
    const plan = planChanges([svc('it', 'MASS', 'SU', '11:00', 'it')], [{ key: 'MASS SA 11:00', language: null }], []);
    expect(plan.update).toEqual([]);
    expect(plan.insert[0]).toMatchObject({ rrule: 'FREQ=WEEKLY;BYDAY=SA', language: null });
  });

  it('times tied to a Mass, and times not on file, are left for the parish page', () => {
    expect(planChanges(services, [{ key: 'ROSARY MO after 08:00' }], ['MASS SU 12:00']).skipped).toEqual(['MASS SU 12:00', 'ROSARY MO after 08:00']);
  });
});
