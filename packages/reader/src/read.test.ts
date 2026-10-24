import { describe, expect, it } from 'vitest';
import { readSchedule, weeklyKeys } from './read';
import { findDays, findTimes, normalize } from './tokens';

const times = (s: string) => findTimes(normalize(s)).map((t) => (t.until ? `${t.time}-${t.until}` : t.time));

describe('times', () => {
  it('reads the usual ways of writing a time', () => {
    expect(times('8:00 a.m.')).toEqual(['08:00']);
    expect(times('12:10pm')).toEqual(['12:10']);
    expect(times('Noon')).toEqual(['12:00']);
    expect(times('7 P.M.')).toEqual(['19:00']);
  });
  it('shares am/pm across a list when that keeps the times in order', () => {
    expect(times('8:30 & 10:30 am')).toEqual(['08:30', '10:30']);
    expect(times('9, 11 & 12:30 pm')).toEqual(['09:00', '11:00', '12:30']);
    expect(times('9:00 a.m., 1:00 p.m., 7:00 p.m.')).toEqual(['09:00', '13:00', '19:00']);
  });
  it('reads ranges', () => {
    expect(times('3:30-4:30 pm')).toEqual(['15:30-16:30']);
    expect(times('8:30 a.m. to 12:00 p.m.')).toEqual(['08:30-12:00']);
    expect(times('11:30 – noon')).toEqual(['11:30-12:00']);
  });
  it('ignores numbers that are not times', () => {
    expect(times('Exodus 22:20-26')).toEqual([]);
    expect(times('Room 5')).toEqual([]);
    expect(times('$ 17,297')).toEqual([]);
    expect(times('Call 416.366.0707')).toEqual([]);
    expect(times('October 25, 2026')).toEqual([]);
  });
});

describe('days', () => {
  const days = (s: string) => findDays(normalize(s)).map((d) => d.monthly ?? d.days.join(','));
  it('reads ranges, lists and words', () => {
    expect(days('Monday to Saturday')).toEqual(['MO,TU,WE,TH,FR,SA']);
    expect(days('Mon–Fri')).toEqual(['MO,TU,WE,TH,FR']);
    expect(days('Tuesday & Thursday')).toEqual(['TU,TH']);
    expect(days('Weekdays')).toEqual(['MO,TU,WE,TH,FR']);
    expect(days('First Friday')).toEqual(['1FR']);
    expect(days('Sunday vigil')).toEqual(['SA']);
  });
});

describe('readSchedule', () => {
  it('reads a classic schedule box', () => {
    const r = readSchedule([[
      'Daily Mass Schedules',
      'Monday to Saturday 8:00 a.m.',
      'Tuesday & Thursday 7:00 p.m.',
      'Wednesday  7:00 p.m. - Italian',
      'First Friday Mass* 12:10 p.m.',
      'Sunday Mass Schedules',
      'Saturday  5:00 p.m.',
      'Sunday  9:00 a.m., 1:00 p.m., 7:00 p.m.',
      '11:00 a.m. - Italian',
      'Reconciliation/Confession',
      'Saturday  4:30 p.m. to 5:00 p.m.',
      'Holy Rosary',
      'Monday to Saturday after the 8:00 a.m.',
      'Mass',
    ]]);
    const keys = weeklyKeys(r.items);
    expect(keys).toContain('MASS MO 08:00');
    expect(keys).toContain('MASS SA 08:00');
    expect(keys).toContain('MASS TH 19:00');
    expect(keys).toContain('MASS SA 17:00');
    expect(keys).toContain('MASS SU 11:00');
    expect(keys).toContain('CONFESSION SA 16:30');
    expect(r.items.find((i) => i.type === 'MASS' && i.start === '11:00')?.language).toBe('it');
    expect(r.items.find((i) => i.monthly === '1FR')?.start).toBe('12:10');
    expect(r.items.find((i) => i.type === 'ROSARY')?.relative).toEqual({ relation: 'after', anchor: '08:00' });
  });

  it('leaves announcements and dated lines alone', () => {
    const r = readSchedule([[
      'Mass Times',
      'Saturday 5 pm, Sunday 9 & 11 am',
      'On Sunday, November 1, we celebrate the Solemnity of All Saints with Masses at 8:30 am and 11am.',
      'All Souls: Monday, November 2 at 7:00 pm',
    ]]);
    expect([...weeklyKeys(r.items)].sort()).toEqual(['MASS SA 17:00', 'MASS SU 09:00', 'MASS SU 11:00']);
  });

  it('reads one-line schedules outside a box', () => {
    const r = readSchedule([['Confessions: Saturdays 3:30–4:30 pm or by appointment']]);
    expect([...weeklyKeys(r.items)]).toEqual(['CONFESSION SA 15:30']);
  });

  it('reads Mass intentions', () => {
    const r = readSchedule([[
      'Saturday  OCT 24, 2026',
      '9:00 AM  - JOSEPH ERFE (†)',
      '-AZUCENA RAMIREZ (†)',
      '5:00PM  THERESA ROCHA (†)',
      'Sunday  OCT 25, 2026',
      '9:30 AM  FOR ALL THE INTENTIONS OF',
      '11:15AM  INTENTIONS & THANKSGIVING',
    ]]);
    expect([...weeklyKeys(r.items, 'intentions')].sort()).toEqual(['MASS SA 09:00', 'MASS SA 17:00', 'MASS SU 09:30', 'MASS SU 11:15']);
  });
});
