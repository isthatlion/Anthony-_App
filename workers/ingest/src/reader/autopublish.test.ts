import { decide, readingOf, readSchedule } from '@parish/reader';
import { describe, expect, it } from 'vitest';
import { autoPublishBlocker, reviewFor } from './memory.js';
import { keysOnFile, type StoredService } from './records.js';

const svc = (type: string, byday: string, start: string, source_type = 'bulletin'): StoredService => ({
  id: `${type}${byday}${start}`, parish_id: 'p', type, rrule: `FREQ=WEEKLY;BYDAY=${byday}`, start_local: `${start}:00`,
  language: null, source_type, anchor_relation: null, anchor_start: null,
});
const onFile = [svc('MASS', 'SA', '17:00'), svc('MASS', 'SU', '09:00'), svc('MASS', 'SU', '11:00')];

function check(lines: string[], services = onFile, remembered: { trusted: boolean; streak: number } | null = { trusted: true, streak: 2 }) {
  const result = readSchedule([lines]);
  const reading = readingOf(result);
  const decision = decide(reading, null, keysOnFile(services));
  return autoPublishBlocker(reading, decision, result, remembered, services);
}

const moved = ['Mass Times', 'Saturday 5:30 pm', 'Sunday 9:00 am & 11:00 am'];

describe('publishing a bulletin change without a person', () => {
  it('a vigil moved by half an hour, at a parish read right two weeks running: published', () => {
    expect(check(moved)).toBeNull();
  });
  it('not before the reader has two good weeks there', () => {
    expect(check(moved, onFile, { trusted: true, streak: 1 })).toMatch(/two weeks/);
    expect(check(moved, onFile, null)).toMatch(/two weeks/);
  });
  it('never over the parish’s own entries', () => {
    expect(check(moved, [svc('MASS', 'SA', '17:00', 'parish_dashboard'), ...onFile.slice(1)])).toMatch(/parish entered/);
  });
  it('not when a Mass disappears with nothing in its place', () => {
    expect(check(['Mass Times', 'Saturday 5:00 pm', 'Sunday 9:00 am'])).toMatch(/nothing in its place/);
  });
  it('not when several times change at once', () => {
    expect(check(['Mass Times', 'Saturday 4:00 pm', 'Sunday 8:00 am, 10:00 am & 12:00 pm'])).toMatch(/More than two/);
  });
  it('not when am/pm had to be guessed', () => {
    expect(check(['Mass Times', 'Saturday 5:30', 'Sunday 9:00 am & 11:00 am'])).toMatch(/uncertain/);
  });
  it('not from Mass intentions', () => {
    expect(check(['MASS INTENTIONS', 'Saturday Oct 24', '5:30 pm John Smith †', 'Sunday Oct 25', '9:00 am For the people', '11:00 am Mary Jones †'])).toMatch(/intentions/);
  });
});

describe('when a check is needed', () => {
  const keys = new Set(['MASS SA 17:30', 'MASS SU 09:00']);
  const base = { differs: true, keys, reviewed: null, waiting: null, blocker: 'The reader hasn’t yet read this parish correctly two weeks running.', source: 'bulletin' as const };
  it('a difference nobody has looked at: a check', () => {
    expect(reviewFor(base)).toEqual({ review: 'open', reason: base.blocker });
  });
  it('the same times a person already checked: no new check, whatever the wording around them', () => {
    expect(reviewFor({ ...base, reviewed: { keys: ['MASS SU 09:00', 'MASS SA 17:30'], decision: 'dismissed' } }).review).toBe('none');
    expect(reviewFor({ ...base, reviewed: { keys: ['MASS SU 09:00', 'MASS SA 17:30'], decision: 'approved' } }).reason).toMatch(/published/);
  });
  it('but different times than were checked: a new check', () => {
    expect(reviewFor({ ...base, reviewed: { keys: ['MASS SU 09:00', 'MASS SA 17:00'], decision: 'dismissed' } }).review).toBe('open');
  });
  it('the same times as a check still waiting: no second check', () => {
    expect(reviewFor({ ...base, waiting: ['MASS SA 17:30', 'MASS SU 09:00'] })).toEqual({ review: 'none', reason: 'Same times as the check already waiting.' });
  });
  it('nothing different: nothing to check', () => {
    expect(reviewFor({ ...base, differs: false }).review).toBe('none');
  });
  it('web pages always go to a person; bulletins publish themselves when nothing blocks them', () => {
    expect(reviewFor({ ...base, blocker: null, source: 'website' }).review).toBe('open');
    expect(reviewFor({ ...base, blocker: null }).review).toBe('auto_published');
  });
});
