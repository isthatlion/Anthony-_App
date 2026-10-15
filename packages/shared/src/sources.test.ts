import { describe, expect, it } from 'vitest';
import { bulletinCandidates, fillPattern } from './sources.js';

const P = 'https://holynameto.archtoronto.org/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf';

describe('bulletin links', () => {
  it('fills padded and unpadded placeholders', () => {
    expect(fillPattern(P, '2026-10-04')).toBe('https://holynameto.archtoronto.org/siteassets/bulletins/2026_10_04.pdf');
    expect(fillPattern('x/{M}-{D}-{YYYY}', '2026-03-01')).toBe('x/3-1-2026');
  });

  it('offers next Sunday from Wednesday on, then recent Sundays', () => {
    // Thu 2026-10-15
    expect(bulletinCandidates(P, '2026-10-15').map((c) => [c.label, c.sunday])).toEqual([
      ['This coming Sunday', '2026-10-18'],
      ['Last Sunday', '2026-10-11'],
      ['The Sunday before', '2026-10-04'],
    ]);
  });

  it('starts with last Sunday early in the week', () => {
    expect(bulletinCandidates(P, '2026-10-13').map((c) => c.sunday)).toEqual(['2026-10-11', '2026-10-04']);
  });

  it('handles Sunday itself and month/year boundaries', () => {
    expect(bulletinCandidates(P, '2027-01-03').map((c) => c.sunday)).toEqual(['2027-01-03', '2026-12-27']);
    expect(bulletinCandidates(P, '2026-11-04')[0]!.url).toContain('2026_11_08');
  });
});
