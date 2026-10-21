import { describe, expect, it } from 'vitest';
import { readBulletinDate } from './bulletin-date.js';

describe('readBulletinDate', () => {
  it('confirms a bulletin that prints its Sunday', () => {
    expect(readBulletinDate('Twenty-ninth Sunday in Ordinary Time · October 18, 2026', '2026-10-18')).toEqual({ date: '2026-10-18', confirmed: true });
  });

  it('accepts the week\'s dates without a year (Mon–Sat after the Sunday)', () => {
    expect(readBulletinDate('Mass intentions: Monday, Oct. 19 … Saturday, Oct 24', '2026-10-18')).toEqual({ date: '2026-10-18', confirmed: true });
  });

  it('understands "18 October 2026" and year rollover', () => {
    expect(readBulletinDate('Sunday 18 October 2026', '2026-10-18').confirmed).toBe(true);
    expect(readBulletinDate('Week of December 28', '2027-01-03')).toEqual({ date: '2027-01-03', confirmed: true });
  });

  it('reads French, Portuguese, Spanish, Italian and Polish dates', () => {
    expect(readBulletinDate('Bulletin paroissial — 18-octobre2026', '2026-10-18').confirmed).toBe(true);
    expect(readBulletinDate('Domingo, 18 de outubro de 2026', '2026-10-18').confirmed).toBe(true);
    expect(readBulletinDate('Domingo 18 de octubre', '2026-10-18').confirmed).toBe(true);
    expect(readBulletinDate('Domenica 18 ottobre 2026', '2026-10-18').confirmed).toBe(true);
    expect(readBulletinDate('Niedziela, 18 października 2026', '2026-10-18').confirmed).toBe(true);
  });

  it('catches an old bulletin uploaded under a new name', () => {
    expect(readBulletinDate('Sunday, September 6, 2026', '2026-10-18')).toEqual({ date: '2026-09-06', confirmed: false });
  });

  it('reports nothing when there is no date', () => {
    expect(readBulletinDate('Welcome to our parish!', '2026-10-18')).toEqual({ date: null, confirmed: false });
  });
});
