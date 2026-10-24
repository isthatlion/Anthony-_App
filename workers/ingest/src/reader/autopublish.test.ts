import { decide, readingOf, readSchedule } from '@parish/reader';
import { describe, expect, it } from 'vitest';
import { autoPublishBlocker } from './memory.js';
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
