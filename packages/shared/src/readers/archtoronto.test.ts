import { describe, expect, it } from 'vitest';
import { countListings, languagesOf, parseDirectoryPage, parseMassTimes } from './archtoronto';

// Shape copied from a real directory page (2026-10-15), trimmed to one parish.
const PAGE = `
<div class="col-md-6"> <a href="#" class="placemass-search-results-placename" tabindex="0" data-toggle="modal" data-target="#pdp-00200000006"> All Saints Parish, Etobicoke </a> <p class="placemass-search-results-address"> 1415 Royal York Road<br/>Etobicoke, M9P 3A7 </p> <a href="https://maps.google.com/?q=43.68427591,-79.5274211797" target="_blank" class="text-uppercase placemass-search-url">Directions</a></div>
<div class="modal fade" id="pdp-00200000006"><div class="modal-body"><a href="https://allsaintset.archtoronto.org/" target="_blank" class="placemass-search-popup-website-url text-uppercase">Website</a>
<a href="tel:4162443066" title="Contact us by phone"> (416)-244-3066 </a><a href="mailto:allsaintset@archtoronto.org">allsaintset@archtoronto.org</a>
<div class="row"> <div class="col-12"> <strong>Region:</strong> West - <strong>Zone:</strong> Etobicoke </div> </div></div></div>
<div class="modal fade" id="mtp-00200000006"><div class="modal-header">All Saints Parish (Masstimes)</div><div class="modal-body">
<div><strong>Monday</strong></div><div>8:15 AM (English)</div><div><strong>Saturday Vigil</strong></div><div>5:00 PM (English)</div>
<div><strong>Sunday</strong></div><div>8:00 AM (Italian)</div><div>9:30 AM (English)</div></div><div class="modal-footer">Close</div></div>
`;

describe('parseDirectoryPage', () => {
  it('reads a parish listing with its details and Mass times', () => {
    expect(countListings(PAGE)).toBe(1);
    const [p] = parseDirectoryPage(PAGE);
    expect(p).toMatchObject({
      ref: 'archtoronto:00200000006',
      name: 'All Saints Parish',
      city: 'Etobicoke',
      addressLine: '1415 Royal York Road',
      postalCode: 'M9P 3A7',
      website: 'https://allsaintset.archtoronto.org',
      phone: '416-244-3066',
      email: 'allsaintset@archtoronto.org',
      region: 'West',
      zone: 'Etobicoke',
      kind: 'parish',
    });
    expect(p!.lat).toBeCloseTo(43.6843, 3);
    expect(p!.massTimesText.split('\n')).toEqual([
      'Monday', '8:15 AM (English)', 'Saturday Vigil', '5:00 PM (English)', 'Sunday', '8:00 AM (Italian)', '9:30 AM (English)',
    ]);
  });

  it('returns nothing past the last page', () => {
    expect(countListings('<html><body>No results</body></html>')).toBe(0);
    expect(parseDirectoryPage('<html></html>')).toEqual([]);
  });
});

describe('parseMassTimes', () => {
  it('groups the same time across weekdays into one rule (All Saints Parish)', () => {
    const text = [
      'Monday', '8:15 AM (English)', 'Tuesday', '8:15 AM (English)', 'Wednesday', '8:30 AM (English)',
      'Thursday', '8:15 AM (English)', 'Friday', '8:15 AM (English)', 'Saturday', '8:15 AM (English)',
      'Saturday Vigil', '5:00 PM (English)', 'Sunday', '8:00 AM (Italian)', '9:30 AM (English)', '11:30 AM (English)',
    ].join('\n');
    const s = parseMassTimes(text);
    expect(s.map((x) => [x.rrule, x.startLocal, x.language, x.isVigil])).toEqual([
      ['FREQ=WEEKLY;BYDAY=MO,TU,TH,FR,SA', '08:15', 'en', false],
      ['FREQ=WEEKLY;BYDAY=SA', '17:00', 'en', true],
      ['FREQ=WEEKLY;BYDAY=SU', '08:00', 'it', false],
      ['FREQ=WEEKLY;BYDAY=SU', '09:30', 'en', false],
      ['FREQ=WEEKLY;BYDAY=SU', '11:30', 'en', false],
      ['FREQ=WEEKLY;BYDAY=WE', '08:30', 'en', false],
    ]);
    expect(s.find((x) => x.isVigil)!.durationMin).toBe(60);
    expect(s[0]!.durationMin).toBe(30);
  });

  it('keeps notes with the time they follow (Annunciation)', () => {
    const s = parseMassTimes(['Monday', '8:00 AM (English)', '(On a public holiday this Mass will be celebrated at 9 am.)',
      '12:30 PM (English)', '(On a public holiday this Mass will be cancelled.)'].join('\n'));
    expect(s.map((x) => [x.startLocal, x.notes])).toEqual([
      ['08:00', 'On a public holiday this Mass will be celebrated at 9 am.'],
      ['12:30', 'On a public holiday this Mass will be cancelled.'],
    ]);
  });

  it('reads monthly headings and non-language labels', () => {
    const s = parseMassTimes(['First Friday', '7:00 PM (English)', 'Sunday', '6:00 PM (Livestreamed Only)'].join('\n'));
    expect(s.map((x) => [x.rrule, x.language, x.notes])).toEqual([
      ['FREQ=MONTHLY;BYDAY=1FR', 'en', null],
      ['FREQ=WEEKLY;BYDAY=SU', null, 'Livestreamed Only'],
    ]);
  });

  it('turns a confession note into an untimed confession entry', () => {
    const s = parseMassTimes(['Sunday', '9:00 AM (Polish)', '(Confessions 30 minutes before each Mass.)'].join('\n'));
    expect(s.find((x) => x.type === 'CONFESSION')).toMatchObject({ rrule: null, notes: 'Confessions 30 minutes before each Mass.' });
    expect(languagesOf(s)).toEqual(['pl']);
  });

  it('handles empty text', () => {
    expect(parseMassTimes('')).toEqual([]);
  });
});
