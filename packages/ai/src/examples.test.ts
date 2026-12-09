import { describe, expect, it } from 'vitest';
import { examplesFrom, isTestParish } from './examples';

const onFile = new Set(['MASS SA 17:00', 'MASS SU 09:00', 'MASS SU 11:00', 'CONFESSION SA 16:00']);

describe('training examples from a bulletin and the times on file', () => {
  it('labels schedule times, other times, and leaves unsure ones out', () => {
    const ex = examplesFrom('p', [[
      'Mass Times',
      'Saturday 5:00 pm',
      'Sunday 9:00 am & 11:00 am',
      'Confession: Saturday 4:00 - 4:45 pm',
      'Office hours: Monday to Friday 9:00 am - 4:00 pm',
      'Bingo Thursday 7:30 pm',
    ]], onFile);
    const at = (line: number, time: string) => ex.find((e) => e.line === line && e.time === time)?.label;
    expect(at(2, '17:00')).toEqual({ schedule: true, service: 'MASS', days: ['SA'] });
    expect(at(3, '09:00')).toEqual({ schedule: true, service: 'MASS', days: ['SU'] });
    expect(at(3, '11:00')).toEqual({ schedule: true, service: 'MASS', days: ['SU'] });
    expect(at(4, '16:00')).toEqual({ schedule: true, service: 'CONFESSION', days: ['SA'] });
    expect(at(6, '19:30')).toEqual({ schedule: false });
    // 9:00 is a Mass time on file, but not on weekdays: unsure, left out rather than guessed.
    expect(at(5, '09:00')).toBeNull();
  });

  it('doubts "not on file" when the time may be one our records lack', () => {
    const ex = examplesFrom('p', [['Sunday', '9:00 am  John Smith (†)', '10:30 am  Mary Jones (†)', 'Friday 12:10 pm and 7:00 pm', 'Choir practice Thursday 7:30 pm']],
      new Set(['MASS SU 09:00', 'MASS FR 12:10']));
    const at = (line: number, time: string) => ex.find((e) => e.line === line && e.time === time)?.label;
    expect(at(3, '10:30')).toBeNull(); // an intention: probably a Mass we don't have
    expect(at(4, '19:00')).toBeNull(); // beside a schedule time
    expect(at(5, '19:30')).toEqual({ schedule: false });
  });

  it('keeps a one-off Mass as a counter-example, at lower weight', () => {
    const ex = examplesFrom('p', [['Sunday 9:00 am', 'Monday, October 26  10:30 a.m. Oak Terrace Mass']], new Set(['MASS SU 09:00']));
    const oneOff = ex.find((e) => e.time === '10:30')!;
    expect(oneOff.label).toEqual({ schedule: false });
    expect(oneOff.weight).toBeCloseTo(1 / 3);
  });

  it('takes the day from a line above (Mass intentions)', () => {
    const ex = examplesFrom('p', [['Sunday, October 18', '9:00 am  John Smith (†)', '11:00 am  For the people']], onFile);
    expect(ex.map((e) => e.label)).toEqual([
      { schedule: true, service: 'MASS', days: ['SU'] },
      { schedule: true, service: 'MASS', days: ['SU'] },
    ]);
    expect(ex[0]!.daysFrom).toBe(1);
  });

  it('splits parishes between training and testing the same way every time', () => {
    const names = Array.from({ length: 500 }, (_, i) => `parish-${i}`);
    const test = names.filter(isTestParish).length;
    expect(test).toBeGreaterThan(70);
    expect(test).toBeLessThan(130);
    expect(isTestParish('st-pauls-basilica')).toBe(isTestParish('st-pauls-basilica'));
  });
});
