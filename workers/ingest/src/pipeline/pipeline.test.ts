import { describe, expect, it } from 'vitest';
import { siteKey } from '../fetcher.js';
import { adapterFor, archtoronto, platformOf } from './adapters/index.js';
import { recentSundays, sundaysToTry } from './bulletins.js';
import { pageMatchesParish } from './health.js';

const stMichaels = { name: "St. Michael's Cathedral Basilica", phone: '416-364-0234', address_line: '65 Bond Street', city: 'Toronto' };

describe('pageMatchesParish', () => {
  it('recognises the parish by its phone, its street address, or its name together with its city', () => {
    expect(pageMatchesParish('<h1>Welcome to St. Michael’s Cathedral, Toronto</h1>', stMichaels)).toBe(true);
    expect(pageMatchesParish('<h1>Welcome to St. Michael’s Cathedral</h1>', stMichaels)).toBe(false);
    expect(pageMatchesParish('Call us: (416) 364-0234', stMichaels)).toBe(true);
    expect(pageMatchesParish('We are at 65 Bond St.', stMichaels)).toBe(true);
  });

  it('rejects a page about a different parish with a similar generic name', () => {
    expect(pageMatchesParish("St. Mary's Parish, Barrie — 705-555-0199", { name: "St. Mary's Parish", phone: '416-703-2930', address_line: '130 Bathurst Street', city: 'Toronto' })).toBe(false);
    expect(pageMatchesParish('This domain is for sale', stMichaels)).toBe(false);
  });
});

describe('platform adapters', () => {
  it('works out an archtoronto.org parish’s bulletin address and page from its website', () => {
    const m = adapterFor([], 'https://canadianmartyrsto.archtoronto.org');
    expect(m?.adapter.id).toBe('archtoronto');
    expect(m?.pattern).toBe('https://canadianmartyrsto.archtoronto.org/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf');
    expect(m?.listings).toEqual(['https://canadianmartyrsto.archtoronto.org/en/bulletin/']);
  });

  it('treats the archdiocese’s own site as a directory, not a parish platform', () => {
    expect(archtoronto.matches('https://www.archtoronto.org/en/parishes/')).toBe(false);
    expect(platformOf('https://lourdes.to')).toBeNull();
  });

  it('recognises bulletin links whatever they are named', () => {
    expect(archtoronto.isBulletinLink('/siteassets/bulletins/28th-sunday-in-ordinary-time-year-a.pdf')).toBe(true);
    expect(archtoronto.isBulletinLink('/siteassets/media/files/mass-intentions/oct-12-18.pdf')).toBe(false);
  });

  it('uses a stored pattern for parishes on other platforms', () => {
    const m = adapterFor([{ id: '1', kind: 'bulletin_pdf', url: null, url_pattern: 'https://lourdes.to/b/{YYYY}{MM}{DD}.pdf' }], 'https://lourdes.to');
    expect(m?.adapter.id).toBe('pattern');
  });
});

describe('which Sundays to look for', () => {
  it('tries next Sunday from Wednesday on (posted early), then back three weeks', () => {
    expect(sundaysToTry('{YYYY}-{MM}-{DD}', '2026-10-22').map((c) => c.sunday)).toEqual(['2026-10-25', '2026-10-18', '2026-10-11', '2026-10-04']);
    expect(sundaysToTry('{YYYY}-{MM}-{DD}', '2026-10-20').map((c) => c.sunday)).toEqual(['2026-10-18', '2026-10-11', '2026-10-04']);
    expect(recentSundays('2026-10-20')).toEqual(['2026-10-18', '2026-10-25']);
  });
});

describe('politeness', () => {
  it('treats every *.archtoronto.org parish site as one server', () => {
    expect(siteKey('stmichaelscathedral.archtoronto.org')).toBe(siteKey('www.archtoronto.org'));
  });
});
