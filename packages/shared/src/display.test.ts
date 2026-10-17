import { describe, expect, it } from 'vitest';
import {
  describeWhen,
  formatDay,
  formatDistance,
  formatRadius,
  linkedNote,
  formatTime,
  formatTimeRange,
  isStale,
  trustBadge,
  serviceCount,
  serviceLabel,
  serviceNoun,
  verificationStateOf,
  weeklySchedule,
  type ScheduleService,
} from './display';

const svc = (over: Partial<ScheduleService>): ScheduleService => ({
  type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=SU', startLocal: '10:00:00', durationMin: 60,
  language: 'en', notes: null, isVigil: false, byAppointment: false, ...over,
});

describe('formatting', () => {
  it('formats times and ranges', () => {
    expect(formatTime('00:00')).toBe('12:00 AM');
    expect(formatTime('12:10')).toBe('12:10 PM');
    expect(formatTime('17:30:00')).toBe('5:30 PM');
    expect(formatTimeRange('15:00', '16:45')).toBe('3:00–4:45 PM');
    expect(formatTimeRange('11:30', '12:00')).toBe('11:30 AM–12:00 PM');
  });

  it('formats distances', () => {
    expect(formatDistance(12)).toBe('50 m');
    expect(formatDistance(592)).toBe('600 m');
    expect(formatDistance(1495)).toBe('1.5 km');
    expect(formatDistance(14_400)).toBe('14 km');
  });

  it('labels days relative to today', () => {
    expect(formatDay('2026-10-17', '2026-10-17')).toBe('Today');
    expect(formatDay('2026-10-18', '2026-10-17')).toBe('Tomorrow');
    expect(formatDay('2026-10-21', '2026-10-17')).toBe('Wednesday');
    expect(formatDay('2026-10-24', '2026-10-17')).toBe('Sat, Oct 24');
    expect(formatDay('2027-01-01', '2026-12-31')).toBe('Tomorrow'); // across the year boundary
  });

  it('flags stale verification dates', () => {
    const now = new Date('2026-10-15T12:00:00Z');
    expect(isStale('2026-10-11T00:00:00Z', now)).toBe(false);
    expect(isStale('2025-05-25T00:00:00Z', now)).toBe(true);
    expect(isStale(null, now)).toBe(true);
  });
});

describe('describeWhen', () => {
  const o = {
    startsAt: '2026-10-17T19:00:00Z', endsAt: '2026-10-17T20:45:00Z',
    localDate: '2026-10-17', localStart: '15:00', localEnd: '16:45', showRange: true,
  };

  it('reports in-progress windows with their end time', () => {
    expect(describeWhen(o, new Date('2026-10-17T19:30:00Z'), '2026-10-17')).toEqual({
      day: 'Today', time: '3:00–4:45 PM', status: 'Happening now · until 4:45 PM', inProgress: true,
    });
  });

  it('counts down the last hour', () => {
    expect(describeWhen(o, new Date('2026-10-17T18:35:00Z'), '2026-10-17').status).toBe('Starts in 25 min');
  });

  it('has no status further out', () => {
    expect(describeWhen({ ...o, showRange: false }, new Date('2026-10-16T12:00:00Z'), '2026-10-16')).toMatchObject({
      day: 'Tomorrow', time: '3:00 PM', status: null, inProgress: false,
    });
  });
});

describe('weeklySchedule', () => {
  it('merges consecutive identical days into ranges', () => {
    const [mass] = weeklySchedule([
      svc({ rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', startLocal: '12:10' }),
      svc({ rrule: 'FREQ=WEEKLY;BYDAY=MO,FR', startLocal: '07:30' }),
      svc({ rrule: 'FREQ=WEEKLY;BYDAY=SA', startLocal: '17:00', isVigil: true }),
      svc({ rrule: 'FREQ=WEEKLY;BYDAY=SU', startLocal: '09:00' }),
      svc({ rrule: 'FREQ=WEEKLY;BYDAY=SU', startLocal: '10:30', notes: 'Coffee hour follows' }),
    ]);
    expect(mass!.rows.map((r) => [r.label, r.entries.map((e) => e.time).join(', ')])).toEqual([
      ['Monday', '7:30 AM, 12:10 PM'],
      ['Tue–Thu', '12:10 PM'],
      ['Friday', '7:30 AM, 12:10 PM'],
      ['Saturday', '5:00 PM'],
      ['Sunday', '9:00 AM, 10:30 AM'],
    ]);
    expect(mass!.rows[3]!.entries[0]!.note).toBe('Vigil');
    expect(mass!.rows[4]!.entries[1]!.note).toBe('Coffee hour follows');
  });

  it('shows confession as windows, monthly and untimed rows after weekly ones', () => {
    const sections = weeklySchedule([
      svc({ type: 'ADORATION', rrule: 'FREQ=MONTHLY;BYDAY=1FR', startLocal: '08:30', durationMin: 510 }),
      svc({ type: 'CONFESSION', rrule: 'FREQ=WEEKLY;BYDAY=SA', startLocal: '15:00', durationMin: 105 }),
      svc({ type: 'CONFESSION', rrule: null, startLocal: null, notes: 'Monday to Friday, before Mass' }),
      svc({ type: 'MASS', rrule: 'FREQ=WEEKLY;BYDAY=SA', startLocal: '10:00', language: 'pl' }),
    ]);
    expect(sections.map((s) => s.title)).toEqual(['Mass', 'Confession', 'Adoration']);
    expect(sections[0]!.rows[0]!.entries[0]!.language).toBe('pl');
    expect(sections[1]!.rows).toEqual([
      { label: 'Saturday', entries: [{ time: '3:00–4:45 PM', language: 'en', note: null }] },
      { label: 'Monday to Friday, before Mass', entries: [] },
    ]);
    expect(sections[2]!.rows).toEqual([
      { label: 'First Friday', entries: [{ time: '8:30 AM–5:00 PM', language: 'en', note: null }] },
    ]);
  });

  it('labels one-date services by their date (Christmas schedule)', () => {
    const [mass] = weeklySchedule([
      svc({ rrule: 'FREQ=DAILY', startLocal: '22:00', validFrom: '2026-12-24', validUntil: '2026-12-24' }),
      svc({ rrule: 'FREQ=DAILY', startLocal: '16:00', validFrom: '2026-12-24', validUntil: '2026-12-24' }),
      svc({ rrule: 'FREQ=DAILY', startLocal: '09:00', validFrom: '2026-12-25', validUntil: '2026-12-25' }),
    ]);
    expect(mass!.rows.map((r) => [r.label, r.entries.map((e) => e.time).join(', ')])).toEqual([
      ['Thu, Dec 24', '4:00 PM, 10:00 PM'],
      ['Fri, Dec 25', '9:00 AM'],
    ]);
  });

  it('handles DAILY, seasonal and fortnightly qualifiers', () => {
    const [s] = weeklySchedule([
      svc({ type: 'ROSARY', rrule: 'FREQ=DAILY', startLocal: '11:45' }),
      svc({ type: 'ROSARY', rrule: 'FREQ=WEEKLY;BYDAY=SA;BYMONTH=7,8', startLocal: '19:00' }),
      svc({ type: 'ROSARY', rrule: 'FREQ=MONTHLY;BYDAY=-1SU', startLocal: '14:00' }),
    ]);
    expect(s!.rows.map((r) => r.label)).toEqual(['Mon–Fri', 'Saturday', 'Sunday', 'Last Sunday']);
    expect(s!.rows[1]!.entries[1]!.note).toBe('Jul–Aug');
    expect(weeklySchedule([svc({ rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TH' })])[0]!.rows[0]!.entries[0]!.note).toBe('Every other week');
  });
});

describe('trustBadge', () => {
  const today = '2026-10-15';
  it('says "this week’s bulletin" for a recent bulletin', () => {
    expect(trustBadge({ state: 'fresh', sourceType: 'bulletin', sourceDate: '2026-10-11', verifiedAt: '2026-10-14T12:00:00Z' }, today))
      .toEqual({ text: 'Verified from this week’s bulletin', tone: 'good' });
    // next Sunday's bulletin, posted early
    expect(trustBadge({ state: 'fresh', sourceType: 'bulletin', sourceDate: '2026-10-18', verifiedAt: '2026-10-15T12:00:00Z' }, today).text)
      .toBe('Verified from this week’s bulletin');
  });

  it('names older bulletins by date', () => {
    expect(trustBadge({ state: 'ok', sourceType: 'bulletin', sourceDate: '2026-09-27', verifiedAt: '2026-09-28T12:00:00Z' }, today))
      .toEqual({ text: 'Verified from the Sep 27 bulletin', tone: 'neutral' });
  });

  it('describes other sources with the check date', () => {
    expect(trustBadge({ state: 'fresh', sourceType: 'website', sourceDate: null, verifiedAt: '2026-10-15T09:00:00Z' }, today).text)
      .toBe('Verified on the parish website, Oct 15');
    expect(trustBadge({ state: 'fresh', sourceType: 'parish_dashboard', sourceDate: null, verifiedAt: '2026-10-12T09:00:00Z' }, today).text)
      .toBe('Updated by the parish, Oct 12');
  });

  it('cautions on times taken from a diocesan directory that nobody has checked', () => {
    expect(trustBadge({ state: 'never', sourceType: 'diocesan_directory', sourceDate: '2026-10-16', verifiedAt: null }, today)).toEqual({
      text: 'From the diocesan directory (Oct 16), not yet checked against the bulletin. Call ahead to be sure.',
      tone: 'warning',
    });
  });

  it('warns when stale or never verified', () => {
    expect(trustBadge({ state: 'stale', sourceType: 'bulletin', sourceDate: '2026-08-30', verifiedAt: '2026-08-30T00:00:00Z' }, today))
      .toEqual({ text: 'Last confirmed 6 weeks ago. Call ahead to be sure.', tone: 'warning' });
    expect(trustBadge({ state: 'never', sourceType: null, sourceDate: null, verifiedAt: null }, today).tone).toBe('warning');
  });
});

describe('serviceLabel', () => {
  it('names liturgies by rite and form', () => {
    expect(serviceLabel('MASS')).toBe('Mass');
    expect(serviceLabel('MASS', 'ROMAN', 'EXTRAORDINARY')).toBe('Traditional Latin Mass');
    expect(serviceLabel('MASS', 'BYZANTINE')).toBe('Divine Liturgy');
    expect(serviceLabel('MASS', 'SYRO_MALABAR')).toBe('Holy Qurbana');
    expect(serviceLabel('CONFESSION', 'BYZANTINE')).toBe('Confession');
  });

  it('keeps Mass capitalised in running text', () => {
    expect(serviceNoun('MASS')).toBe('Mass');
    expect(serviceNoun('CONFESSION')).toBe('confession');
  });
});

describe('verificationStateOf', () => {
  it('matches the database thresholds', () => {
    const now = new Date('2026-10-17T00:00:00Z');
    expect(verificationStateOf('2026-10-10T00:00:00Z', now)).toBe('fresh');
    expect(verificationStateOf('2026-09-26T00:00:00Z', now)).toBe('ok');
    expect(verificationStateOf('2026-09-01T00:00:00Z', now)).toBe('stale');
    expect(verificationStateOf(null, now)).toBe('never');
  });
});

describe('serviceCount', () => {
  it('handles singular and plural for each service and rite', () => {
    expect(serviceCount(1, 'CONFESSION')).toBe('confession');
    expect(serviceCount(3, 'CONFESSION')).toBe('confessions');
    expect(serviceCount(2, 'MASS')).toBe('Masses');
    expect(serviceCount(2, 'MASS', 'BYZANTINE')).toBe('Divine Liturgies');
    expect(serviceCount(1, 'MASS', null, 'EXTRAORDINARY')).toBe('Traditional Latin Mass');
    expect(serviceCount(4, 'ADORATION')).toBe('adoration times');
  });
});

describe('distances in miles', () => {
  it('formats distances and radii in the chosen units', () => {
    expect(formatDistance(1609.344 * 3.42, 'mi')).toBe('3.4 mi');
    expect(formatDistance(50, 'mi')).toBe('0.1 mi');
    expect(formatDistance(1609.344 * 12.4, 'mi')).toBe('12 mi');
    expect(formatDistance(1200)).toBe('1.2 km');
    expect(formatRadius(15)).toBe('15 km');
    expect(formatRadius(15, 'mi')).toBe('9 mi');
  });
});

describe('linked times', () => {
  it('says which Mass a time follows, and that it is approximate', () => {
    expect(linkedNote({ relation: 'after', massStart: '12:10:00' })).toBe('After the 12:10 PM Mass · approximate time');
    expect(linkedNote({ relation: 'before', massStart: '18:00' })).toBe('Before the 6:00 PM Mass · approximate time');
    expect(linkedNote({ relation: null, massStart: null })).toBeNull();
  });

  it('puts the note on the weekly schedule', () => {
    const [section] = weeklySchedule([{
      type: 'ADORATION', rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', startLocal: '12:40', durationMin: 60, language: null,
      notes: null, isVigil: false, byAppointment: false, linked: { relation: 'after', massStart: '12:10' },
    }]);
    expect(section!.rows[0]).toEqual({
      label: 'Mon–Fri',
      entries: [{ time: '12:40–1:40 PM', language: null, note: 'After the 12:10 PM Mass · approximate time' }],
    });
  });
});
