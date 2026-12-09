import { describe, expect, it } from 'vitest';
import type { Pattern } from './schedule-form';
import { checkEventForm, checkGroupForm, describeEventWhen, describeMeeting, eventLastDay, kindLabel, nextMeetingDate, describeCost, rsvpKind, chatPlatform } from './community';

describe('describeMeeting', () => {
  it('reads weekly meetings with their time', () => {
    expect(describeMeeting({ rrule: 'FREQ=WEEKLY;BYDAY=TU', startLocal: '19:00:00', durationMin: 90, scheduleNote: null }))
      .toBe('Every Tuesday · 7:00–8:30 PM');
    expect(describeMeeting({ rrule: 'FREQ=WEEKLY;BYDAY=WE,MO', startLocal: '10:00', durationMin: 60, scheduleNote: null }))
      .toBe('Every Mon & Wed · 10:00–11:00 AM');
  });
  it('reads monthly meetings, a season and a note', () => {
    expect(describeMeeting({ rrule: 'FREQ=MONTHLY;BYDAY=2TU', startLocal: '19:30', durationMin: 90, scheduleNote: 'Council 1234' }))
      .toBe('Second Tuesday of the month · 7:30–9:00 PM · Council 1234');
    expect(describeMeeting({ rrule: 'FREQ=WEEKLY;BYDAY=TH;BYMONTH=1,2,3,4,5,6,9,10,11,12', startLocal: '19:00', durationMin: 120, scheduleNote: null }))
      .toBe('Every Thursday · Sep–Jun · 7:00–9:00 PM');
  });
  it('falls back to the note when there are no fixed days', () => {
    expect(describeMeeting({ rrule: null, startLocal: null, durationMin: 90, scheduleNote: 'As announced in the bulletin' }))
      .toBe('As announced in the bulletin');
    expect(describeMeeting({ rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=FR', startLocal: '18:00', durationMin: 60, scheduleNote: null }))
      .toBe('Meets regularly · 6:00–7:00 PM');
  });
});

describe('describeEventWhen', () => {
  it('reads one-day events', () => {
    expect(describeEventWhen({ startsOn: '2026-12-12', startLocal: '17:00', endsOn: null, endLocal: '20:00' })).toBe('Sat, Dec 12 · 5:00–8:00 PM');
    expect(describeEventWhen({ startsOn: '2026-12-12', startLocal: '17:00', endsOn: null, endLocal: null })).toBe('Sat, Dec 12 · 5:00 PM');
    expect(describeEventWhen({ startsOn: '2026-12-12', startLocal: null, endsOn: '2026-12-12', endLocal: null })).toBe('Sat, Dec 12 · All day');
  });
  it('reads multi-day events', () => {
    expect(describeEventWhen({ startsOn: '2026-12-11', startLocal: null, endsOn: '2026-12-13', endLocal: null })).toBe('Fri, Dec 11 – Sun, Dec 13');
    expect(describeEventWhen({ startsOn: '2026-12-11', startLocal: '19:00', endsOn: '2026-12-13', endLocal: '12:00' }))
      .toBe('Fri, Dec 11, 7:00 PM – Sun, Dec 13, 12:00 PM');
    expect(eventLastDay({ startsOn: '2026-12-11', startLocal: null, endsOn: '2026-12-13', endLocal: null })).toBe('2026-12-13');
  });
});

describe('form checks', () => {
  const group = { name: 'Bible study', pattern: { kind: 'weekly', days: ['TU'], months: [] } as Pattern, startLocal: '19:00', durationMin: 90, scheduleNote: '', contactEmail: '', website: '' };
  it('accepts a complete group', () => expect(checkGroupForm(group)).toEqual([]));
  it('explains what a group is missing', () => {
    expect(checkGroupForm({ ...group, name: ' ', pattern: { kind: 'none' }, website: 'example.org', contactEmail: 'nope' })).toEqual([
      'Give the group a name.',
      'Without regular meeting days, add a note such as "Meets as announced in the bulletin".',
      'Check the email address.',
      'Enter the full web address, starting with https://',
    ]);
    expect(checkGroupForm({ ...group, pattern: { kind: 'weekly', days: [], months: [] }, startLocal: '' })).toEqual(['Choose at least one day.', 'Enter a start time.']);
  });
  const event = { title: 'Fish fry', startsOn: '2026-12-12', startLocal: '17:00', endsOn: '', endLocal: '20:00', contactEmail: '', website: '', today: '2026-12-09', isNew: true };
  it('accepts a complete event', () => expect(checkEventForm(event)).toEqual([]));
  it('explains what an event gets wrong', () => {
    expect(checkEventForm({ ...event, startsOn: '2026-12-01' })).toEqual(['That date has already passed.']);
    expect(checkEventForm({ ...event, startsOn: '2026-12-01', isNew: false })).toEqual([]);
    expect(checkEventForm({ ...event, endLocal: '16:00' })).toEqual(['The end time must be after the start time.']);
    expect(checkEventForm({ ...event, endsOn: '2026-12-11' })).toEqual(['The last day must be on or after the first day.']);
    expect(checkEventForm({ ...event, startLocal: '' })).toEqual(['Add a start time, or leave the end time empty.']);
  });
  it('labels kinds', () => expect(kindLabel('young_adults')).toBe('Young adults'));
});

describe('nextMeetingDate', () => {
  it('finds the next weekly day, today included', () => {
    // 2026-12-09 is a Wednesday.
    expect(nextMeetingDate('FREQ=WEEKLY;BYDAY=TU,TH', '2026-12-09')).toBe('2026-12-10');
    expect(nextMeetingDate('FREQ=WEEKLY;BYDAY=WE', '2026-12-09')).toBe('2026-12-09');
  });
  it('finds the second Tuesday, and the last Friday', () => {
    expect(nextMeetingDate('FREQ=MONTHLY;BYDAY=2TU', '2026-12-09')).toBe('2027-01-12');
    expect(nextMeetingDate('FREQ=MONTHLY;BYDAY=2TU', '2026-12-08')).toBe('2026-12-08');
    expect(nextMeetingDate('FREQ=MONTHLY;BYDAY=-1FR', '2026-12-09')).toBe('2026-12-25');
  });
  it('skips the months off', () => {
    expect(nextMeetingDate('FREQ=WEEKLY;BYDAY=TH;BYMONTH=1,2,3,4,5,6,9,10,11,12', '2027-07-01')).toBe('2027-09-02');
  });
  it('has nothing for no regular days', () => {
    expect(nextMeetingDate(null, '2026-12-09')).toBeNull();
  });
});

describe('describeCost and RSVP checks', () => {
  it('words each kind of cost', () => {
    expect(describeCost('free', null)).toEqual({ headline: 'Free of charge', note: null });
    expect(describeCost('donation', 'For the food bank')).toEqual({ headline: 'Donate what you are able', note: 'For the food bank' });
    expect(describeCost('price', '$10, children free')).toEqual({ headline: '$10, children free', note: null });
    expect(describeCost(null, null)).toBeNull();
  });
  it('checks the RSVP fields', () => {
    const base = { title: 'Picnic', startsOn: '2030-06-20', startLocal: '', endsOn: '', endLocal: '', contactEmail: '', website: '', today: '2030-06-01', isNew: true };
    expect(checkEventForm({ ...base, rsvp: 'https://example.org/rsvp', rsvpBy: '2030-06-15' })).toEqual([]);
    expect(checkEventForm({ ...base, rsvp: 'office@example.org' })).toEqual([]);
    expect(checkEventForm({ ...base, rsvp: 'call the office' })).toHaveLength(1);
    expect(checkEventForm({ ...base, rsvpBy: '2030-06-15' })).toHaveLength(1);
    expect(checkEventForm({ ...base, rsvp: 'https://example.org', rsvpBy: '2030-06-25' })).toHaveLength(1);
    expect(checkEventForm({ ...base, cost: 'price', costNote: ' ' })).toHaveLength(1);
    expect(rsvpKind('office@example.org')).toBe('email');
    expect(rsvpKind('https://example.org/rsvp')).toBe('web');
  });
});

describe('chatPlatform', () => {
  it('recognises chat apps from their invitation links', () => {
    expect(chatPlatform('https://chat.whatsapp.com/AbC123')).toBe('whatsapp');
    expect(chatPlatform('https://t.me/+xyz')).toBe('telegram');
    expect(chatPlatform('https://signal.group/#abc')).toBe('signal');
    expect(chatPlatform('https://discord.gg/abc')).toBe('discord');
    expect(chatPlatform('https://www.facebook.com/groups/123')).toBe('facebook');
    expect(chatPlatform('https://example.org/chat')).toBe('other');
    expect(chatPlatform('https://notwhatsapp.com.evil.example/x')).toBe('other');
  });
});
