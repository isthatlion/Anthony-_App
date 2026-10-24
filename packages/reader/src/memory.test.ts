import { describe, expect, it } from 'vitest';
import { decide, readingOf, type Remembered } from './memory';
import { readSchedule } from './read';

const read = (lines: string[]) => readingOf(readSchedule([lines]));
const box = ['Mass Times', 'Saturday 5:00 pm', 'Sunday 9:00 & 11:00 am', 'Confessions: Saturday 4:00-4:45 pm'];
const onFile = new Set(['MASS SA 17:00', 'MASS SU 09:00', 'MASS SU 11:00', 'CONFESSION SA 16:00', 'ADORATION FR 19:00']);

describe('the reader’s memory', () => {
  it('keeps the lines it read and a fingerprint of them', () => {
    const r = read(['Welcome!', ...box, 'Bingo Friday 7 pm']);
    expect(r.from).toBe('schedule');
    expect(r.block).toEqual(['saturday 5:00 pm', 'sunday 9:00 & 11:00 am', 'confessions: saturday 4:00-4:45 pm']);
    expect(r.hash).toBe(read(box).hash); // announcements around it don't matter
  });

  it('a first reading that matches the times on file is trusted (adoration it doesn’t mention is left alone)', () => {
    const d = decide(read(box), null, onFile);
    expect(d).toMatchObject({ outcome: 'agrees', agreedTypes: ['CONFESSION', 'MASS'], trusted: true, streak: 1, added: [], removed: [] });
  });

  it('the same lines next week: confirmed again, and the streak grows', () => {
    const r = read(box);
    const before: Remembered = { hash: r.hash!, keys: [...r.keys], trusted: true, streak: 1 };
    expect(decide(r, before, onFile)).toMatchObject({ outcome: 'same_as_before', agreedTypes: ['CONFESSION', 'MASS'], streak: 2 });
  });

  it('a changed time is reported, not confirmed, and resets trust', () => {
    const r = read(['Mass Times', 'Saturday 5:30 pm', 'Sunday 9:00 & 11:00 am', 'Confessions: Saturday 4:00-4:45 pm']);
    const d = decide(r, { hash: 'old', keys: [], trusted: true, streak: 3 }, onFile);
    expect(d).toMatchObject({ outcome: 'differs', agreedTypes: ['CONFESSION'], trusted: false, streak: 0, added: ['MASS SA 17:30'], removed: ['MASS SA 17:00'] });
  });

  it('unchanged lines that never agreed stay unconfirmed, until the times on file are corrected', () => {
    const r = read(box);
    const before: Remembered = { hash: r.hash!, keys: [...r.keys], trusted: false, streak: 0 };
    expect(decide(r, before, new Set(['MASS SA 16:00']))).toMatchObject({ outcome: 'same_as_before', trusted: false, agreedTypes: [] });
    expect(decide(r, before, onFile)).toMatchObject({ outcome: 'same_as_before', trusted: true, agreedTypes: ['CONFESSION', 'MASS'] });
  });

  it('Mass times can agree while the bulletin lists confession times we don’t have', () => {
    const d = decide(read([...box.slice(0, 3), 'Confessions: Saturday 3:30-4:30 pm']), null, onFile);
    expect(d).toMatchObject({ outcome: 'differs', agreedTypes: ['MASS'], trusted: true, added: ['CONFESSION SA 15:30'], removed: ['CONFESSION SA 16:00'] });
  });

  it('nothing readable', () => {
    expect(decide(read(['Welcome to our parish!']), null, onFile)).toMatchObject({ outcome: 'nothing_found', agreedTypes: [] });
  });
});
