import { describe, expect, it } from 'vitest';
import { easterSunday, liturgicalYear, upcomingFeasts } from './liturgical.js';

describe('easterSunday', () => {
  it.each([
    [2024, '2024-03-31'],
    [2025, '2025-04-20'],
    [2026, '2026-04-05'],
    [2027, '2027-03-28'],
    [2028, '2028-04-16'],
    [2038, '2038-04-25'], // latest possible date class
    [2285, '2285-03-22'], // earliest possible date
  ])('%i → %s', (year, date) => {
    expect(easterSunday(year)).toBe(date);
  });
});

describe('liturgicalYear (Canada)', () => {
  const y2027 = Object.fromEntries(liturgicalYear(2027).map((f) => [f.id.replace('2027-', ''), f]));

  it('places the movable days around Easter 2027', () => {
    expect(y2027['ash-wednesday']!.date).toBe('2027-02-10');
    expect(y2027['holy-week']).toMatchObject({ date: '2027-03-21', endDate: '2027-03-27' });
    expect(y2027['good-friday']!.date).toBe('2027-03-26');
    expect(y2027['pentecost']!.date).toBe('2027-05-16');
  });

  it('moves the Ascension, Epiphany and Corpus Christi to Sundays', () => {
    expect(y2027['ascension']!.date).toBe('2027-05-09');
    expect(y2027['epiphany']!.date).toBe('2027-01-03');
    expect(y2027['corpus-christi']!.date).toBe('2027-05-30');
    for (const f of [y2027['ascension']!, y2027['epiphany']!, y2027['corpus-christi']!]) {
      expect(new Date(`${f.date}T12:00:00Z`).getUTCDay()).toBe(0);
    }
  });

  it('has exactly two holy days of obligation besides Sundays', () => {
    expect(liturgicalYear(2027).filter((f) => f.obligation).map((f) => f.name)).toEqual(['Mary, Mother of God', 'Christmas']);
  });
});

describe('upcomingFeasts', () => {
  it('starts with the next feast and crosses into the new year', () => {
    const list = upcomingFeasts('2026-10-15', 120);
    expect(list.map((f) => f.name)).toEqual([
      'All Saints', 'All Souls', 'The Immaculate Conception', 'Christmas Eve', 'Christmas',
      'Mary, Mother of God', 'The Epiphany of the Lord', 'Ash Wednesday', // Feb 10, 2027: day 118
    ]);
  });

  it('keeps Holy Week listed while it is under way', () => {
    expect(upcomingFeasts('2027-03-24', 10)[0]!.name).toBe('Holy Week');
  });
});
