/**
 * The reader's memory of a parish, as pure functions (the database side lives in workers/ingest).
 *
 * A parish's bulletin keeps the same layout week after week. So once we've read it, we keep:
 *  - the schedule "block": the exact lines the times were read from, and a fingerprint of them;
 *  - the times read there ("MASS SU 09:00", "CONFESSION SA after *" …);
 *  - whether that reading agreed with the times on file (trusted) and for how many weeks running.
 *
 * Next week: an identical block means nothing changed (the strongest evidence there is); a
 * different block is compared time by time with what we have on file.
 */
import { createHash } from 'node:crypto';
import type { ReadItem, ReadResult } from './read';
import { normalize } from './tokens';

export type Source = 'schedule' | 'intentions';

/** "MASS SU 09:00", and for times tied to a Mass, "ROSARY MO after 08:00" (or "after *"). */
export function itemKeys(items: ReadItem[], from: Source): Set<string> {
  const out = new Set<string>();
  for (const it of items) {
    if (it.from !== from || it.monthly) continue;
    for (const d of it.days) {
      if (it.relative) out.add(`${it.type} ${d} ${it.relative.relation} ${it.relative.anchor ?? '*'}`);
      else if (it.start) out.add(`${it.type} ${d} ${it.start}`);
    }
  }
  return out;
}

export interface Reading {
  /** Where the weekly times came from: the schedule section, or this week's Mass intentions. */
  from: Source | null;
  keys: Set<string>;
  /** The lines they were read from, normalized, in order. */
  block: string[];
  /** Fingerprint of the block: same fingerprint, same schedule. */
  hash: string | null;
  /** Every time read is certain (am/pm and day written out, under a heading). */
  sure: boolean;
}

/**
 * The parish's weekly schedule from a reading: the schedule section when it has Mass times,
 * else the Mass intentions when they show more of the week.
 */
export function readingOf(result: ReadResult): Reading {
  const schedule = itemKeys(result.items, 'schedule');
  const intentions = itemKeys(result.items, 'intentions');
  const massCount = (keys: Set<string>) => [...keys].filter((k) => k.startsWith('MASS ')).length;
  const from: Source | null = massCount(schedule) >= massCount(intentions) ? (schedule.size ? 'schedule' : null) : 'intentions';
  if (!from) return { from: null, keys: new Set(), block: [], hash: null, sure: false };
  const used = result.items.filter((it) => it.from === from && !it.monthly);
  const seen = new Set<string>();
  const block: string[] = [];
  for (const it of [...used].sort((a, b) => a.page - b.page || a.line - b.line)) {
    const k = `${it.page}:${it.line}`;
    if (seen.has(k)) continue;
    seen.add(k);
    block.push(normalize(it.text));
  }
  return {
    from,
    keys: from === 'schedule' ? schedule : intentions,
    block,
    hash: createHash('sha256').update(block.join('\n')).digest('hex'),
    sure: used.every((it) => it.sure),
  };
}

export interface Remembered {
  hash: string;
  keys: string[];
  trusted: boolean;
  streak: number;
}

export type Outcome =
  /** The same schedule lines as last time. */
  | 'same_as_before'
  /** Different lines (or a first reading), and the times agree with the ones on file. */
  | 'agrees'
  /** The times read differ from the ones on file. */
  | 'differs'
  /** No weekly times could be read. */
  | 'nothing_found';

export interface Decision {
  outcome: Outcome;
  /** Read in the bulletin but not on file, and on file but not in the bulletin. */
  added: string[];
  removed: string[];
  /** Service types whose times all agree with the ones on file: those may be marked as checked. */
  agreedTypes: string[];
  /** Trusted: the Mass times read here agreed with ours (or still repeat a block that did). */
  trusted: boolean;
  streak: number;
}

const typeOf = (k: string) => k.split(' ')[0]!;
const loose = (k: string) => k.replace(/ (after|before) \d\d:\d\d$/, ' $1 *');

/**
 * What a new reading means, given what we remembered and what's on file, type by type: the Mass
 * times can agree while the bulletin lists confession times we don't have. Types the bulletin
 * doesn't mention are left alone (a bulletin without confession times says nothing about them).
 */
export function decide(reading: Reading, remembered: Remembered | null, onFile: Set<string>): Decision {
  if (!reading.from || !reading.hash) {
    return { outcome: 'nothing_found', added: [], removed: [], agreedTypes: [], trusted: remembered?.trusted ?? false, streak: 0 };
  }
  const types = [...new Set([...reading.keys].map(typeOf))].sort();
  const relevant = [...onFile].filter((k) => types.includes(typeOf(k)));
  const added = [...reading.keys].filter((k) => !relevant.includes(k) && !relevant.some((r) => loose(r) === k)).sort();
  const removed = relevant.filter((k) => !reading.keys.has(k) && !reading.keys.has(loose(k))).sort();
  const agreedTypes = types.filter((t) => !added.some((k) => typeOf(k) === t) && !removed.some((k) => typeOf(k) === t));
  const massAgrees = agreedTypes.includes('MASS');

  if (remembered && remembered.hash === reading.hash) {
    const trusted = remembered.trusted || massAgrees;
    return { outcome: 'same_as_before', added, removed, agreedTypes, trusted, streak: trusted ? remembered.streak + 1 : 0 };
  }
  const outcome: Outcome = added.length || removed.length ? 'differs' : 'agrees';
  return {
    outcome, added, removed, agreedTypes, trusted: massAgrees,
    streak: massAgrees ? (remembered?.trusted ? remembered.streak : 0) + 1 : 0,
  };
}
