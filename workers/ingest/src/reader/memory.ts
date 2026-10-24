/**
 * Reads a parish's new bulletin and compares it with the reader's memory and the times on file
 * (decisions in @parish/reader's memory.ts). Records the reading, updates the memory, and when
 * the bulletin confirms our times, marks those times as checked against it, so the app shows
 * "Verified from this week's bulletin".
 *
 * Changes are never applied here: a reading that differs is recorded (with what was added and
 * removed) for the review list. Times the parish entered itself are never touched.
 */
import { decide, readingOf, readSchedule, type Decision, type Reading } from '@parish/reader';
import type { Tx } from '../db.js';
import { keysOnFile, serviceKeys, storedServices } from './records.js';

export interface ParishForReading {
  id: string;
  name: string;
  city: string;
}

export interface BulletinForReading {
  id: number | null;
  url: string;
  date: string | null;
  /** The bulletin's lines, page by page; null for a scan. */
  pages: string[][] | null;
}

export interface ReadingResult {
  outcome: Decision['outcome'] | 'unreadable';
  reading: Reading | null;
  decision: Decision | null;
  confirmed: number;
}

export async function rememberReading(
  sql: Tx,
  parish: ParishForReading,
  bulletin: BulletinForReading,
  towns: string[],
  opts: { dryRun?: boolean } = {},
): Promise<ReadingResult> {
  const log = async (r: ReadingResult) => {
    if (opts.dryRun) return r;
    await sql`
      insert into bulletin_reading (parish_id, bulletin_id, url, bulletin_date, outcome, read_from, keys, added, removed, confirmed, block_hash, details)
      values (${parish.id}, ${bulletin.id}, ${bulletin.url}, ${bulletin.date}, ${r.outcome}, ${r.reading?.from ?? null},
              ${[...(r.reading?.keys ?? [])].sort()}, ${r.decision?.added ?? []}, ${r.decision?.removed ?? []}, ${r.confirmed},
              ${r.reading?.hash ?? null}, ${r.reading ? sql.json({ block: r.reading.block }) : null})`;
    return r;
  };
  if (!bulletin.pages) return log({ outcome: 'unreadable', reading: null, decision: null, confirmed: 0 });

  const result = readSchedule(bulletin.pages, { parishName: parish.name, city: parish.city, towns });
  const reading = readingOf(result);
  const [remembered] = await sql<{ hash: string; keys: string[]; trusted: boolean; streak: number }[]>`
    select block_hash as hash, keys, trusted, streak from reader_profile where parish_id = ${parish.id}`;
  const services = await storedServices(sql, parish.id);
  const decision = decide(reading, remembered ?? null, keysOnFile(services));

  // Only types whose times all agree, only times the bulletin shows, never the parish's own entries.
  const loose = (k: string) => k.replace(/ (after|before) \d\d:\d\d$/, ' $1 *');
  const shown = (k: string) => reading.keys.has(k) || reading.keys.has(loose(k));
  const ids = services
    .filter((s) => s.source_type !== 'parish_dashboard' && decision.agreedTypes.includes(s.type))
    .filter((s) => { const ks = serviceKeys(s); return ks.length > 0 && ks.every(shown); })
    .map((s) => s.id);

  if (!opts.dryRun && reading.from && reading.hash) {
    await sql`
      insert into reader_profile (parish_id, block_hash, block, keys, read_from, trusted, streak, bulletin_id, source_url, bulletin_date)
      values (${parish.id}, ${reading.hash}, ${reading.block.join('\n')}, ${[...reading.keys].sort()}, ${reading.from},
              ${decision.trusted}, ${decision.streak}, ${bulletin.id}, ${bulletin.url}, ${bulletin.date})
      on conflict (parish_id) do update set
        learned_at = case when reader_profile.block_hash = excluded.block_hash then reader_profile.learned_at else now() end,
        block_hash = excluded.block_hash, block = excluded.block, keys = excluded.keys, read_from = excluded.read_from,
        trusted = excluded.trusted, streak = excluded.streak, bulletin_id = excluded.bulletin_id,
        source_url = excluded.source_url, bulletin_date = excluded.bulletin_date, last_read_at = now()`;
    if (ids.length) {
      await sql`
        update service set last_verified_at = now(), source_type = 'bulletin',
               source_date = coalesce(${bulletin.date}::date, current_date), source_url = ${bulletin.url}
        where id = any(${ids}::uuid[])`;
      await sql`
        insert into verification (parish_id, source_type, source_url, source_date, outcome, notes)
        values (${parish.id}, 'bulletin', ${bulletin.url}, ${bulletin.date}, 'unchanged',
                ${`Read automatically from the bulletin (${decision.outcome === 'same_as_before' ? 'same schedule as before' : 'matches our times'}).`})`;
    }
  }
  const confirmed = ids.length;
  return log({ outcome: decision.outcome, reading, decision, confirmed });
}
