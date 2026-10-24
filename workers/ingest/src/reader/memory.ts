/**
 * Reads a parish's new bulletin and compares it with the reader's memory and the times on file
 * (decisions in @parish/reader's memory.ts), then:
 *  - times that agree are marked as checked against the bulletin ("Verified from this week's
 *    bulletin"), never the parish's own entries;
 *  - a difference is published automatically only when it passes every safety rule
 *    (autoPublishBlocker below); otherwise it's opened for review on the admin verification
 *    page, with the bulletin pages it came from;
 *  - times a person already checked (published, or kept ours) need no new check while the
 *    bulletin shows the same times, whatever the wording around them; nor do the same times as a
 *    check still waiting.
 * Bulletins and parish web pages are remembered separately (`source`). Web pages are never
 * published automatically: parishes often leave them out of date.
 */
import { decide, readingOf, readSchedule, type Decision, type ReadItem, type ReadResult, type Reading } from '@parish/reader';
import type { Box } from '@parish/reader/pdf';
import { parseKey, planChanges, type Addition } from '@parish/shared/bulletin-changes';
import type { Tx } from '../db.js';
import { keysOnFile, serviceKeys, storedServices, type StoredService } from './records.js';
import { snapshotPages } from './snapshot.js';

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
  /** Where each line sits on its page, for highlighting on the verification page. */
  boxes?: Box[][] | null;
  /** The PDF itself: its schedule pages are kept for review. */
  pdf?: Uint8Array | null;
  /** A web page's lines, kept with the reading so the verification page can show them. */
  pageLines?: string[] | null;
}

export type Review = 'none' | 'open' | 'auto_published';
export type ReadingSource = 'bulletin' | 'website';

const sameTimes = (a: string[], b: Set<string>) => a.length === b.size && a.every((k) => b.has(k));

/**
 * Whether a reading that differs from our times needs a person: not when those exact times were
 * already checked, or are already waiting to be; otherwise published automatically when nothing
 * blocks it (bulletins only), else opened for review.
 */
export function reviewFor(input: {
  differs: boolean;
  keys: Set<string>;
  reviewed: { keys: string[]; decision: string | null } | null;
  waiting: string[] | null;
  blocker: string | null;
  source: ReadingSource;
}): { review: Review; reason: string | null } {
  if (!input.differs) return { review: 'none', reason: null };
  if (input.reviewed && sameTimes(input.reviewed.keys, input.keys)) {
    return { review: 'none', reason: `Same times as already checked (${input.reviewed.decision === 'approved' ? 'published' : 'our times kept'}).` };
  }
  if (input.waiting && sameTimes(input.waiting, input.keys)) return { review: 'none', reason: 'Same times as the check already waiting.' };
  if (input.source === 'website') return { review: 'open', reason: 'Times from a web page are always checked by a person.' };
  return input.blocker ? { review: 'open', reason: input.blocker } : { review: 'auto_published', reason: null };
}

export interface ReadingResult {
  outcome: Decision['outcome'] | 'unreadable';
  reading: Reading | null;
  decision: Decision | null;
  confirmed: number;
  review: Review;
  /** Why a difference wasn't published automatically (or that it was). */
  reason: string | null;
  /** Times changed: the caller regenerates the parish's upcoming times. */
  changed: boolean;
}

/** What each time read looked like, for the verification page. */
interface DetailItem {
  keys: string[];
  type: string;
  start: string | null;
  end: string | null;
  language: string | null;
  sure: boolean;
  page: number;
  line: number;
  text: string;
  box: Box | null;
}

function keysOf(it: ReadItem): string[] {
  if (it.monthly) return [];
  return it.days
    .map((d) => (it.relative ? `${it.type} ${d} ${it.relative.relation} ${it.relative.anchor ?? '*'}` : it.start ? `${it.type} ${d} ${it.start}` : ''))
    .filter(Boolean);
}

function details(result: ReadResult, reading: Reading, boxes: Box[][] | null | undefined): DetailItem[] {
  return result.items
    .filter((it) => it.from === reading.from)
    .map((it) => ({
      keys: keysOf(it), type: it.type, start: it.start, end: it.end ?? null, language: it.language ?? null, sure: it.sure,
      page: it.page, line: it.line, text: it.text, box: boxes?.[it.page - 1]?.[it.line - 1] ?? null,
    }));
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const typeOf = (k: string) => k.split(' ')[0]!;

/**
 * Why this difference can't be published automatically, or null when it can. The rules agreed
 * for publishing without a person: read from a schedule section, every time certain, every line
 * understood, the reader right at this parish the previous two weeks, the parish's own entries
 * untouched, sensible times, a Sunday Mass still there, at most two times added and two removed,
 * and nothing removed without a replacement on the same day.
 */
export function autoPublishBlocker(
  reading: Reading,
  decision: Decision,
  result: ReadResult,
  remembered: { trusted: boolean; streak: number } | null,
  services: StoredService[],
): string | null {
  if (reading.from !== 'schedule') return 'Read from this week’s Mass intentions, not a schedule section.';
  if (!reading.sure) return 'Some times in the bulletin were uncertain (am/pm or day guessed).';
  if (!remembered?.trusted || remembered.streak < 2) return 'The reader hasn’t yet read this parish correctly two weeks running.';
  const changed = [...decision.added, ...decision.removed];
  if (changed.some((k) => !parseKey(k))) return 'A change involves a time tied to a Mass.';
  const types = new Set(changed.map(typeOf));
  if (services.some((s) => types.has(s.type) && s.source_type === 'parish_dashboard')) return 'The parish entered these times itself.';
  if ([...types].some((t) => !services.some((s) => s.type === t))) return 'New kind of service for this parish.';
  if (decision.added.length > 2 || decision.removed.length > 2) return 'More than two times changed at once.';
  for (const r of decision.removed) {
    const k = parseKey(r)!;
    if (!decision.added.some((a) => parseKey(a)?.type === k.type && parseKey(a)?.day === k.day)) return `${r} would be removed with nothing in its place.`;
  }
  if (decision.added.some((a) => { const t = minutes(parseKey(a)!.time); return t < 6 * 60 || t > 22 * 60; })) return 'A time outside 6 am – 10 pm.';
  const keys = [...reading.keys];
  if (keys.some((k) => k.startsWith('MASS')) && !keys.some((k) => /^MASS (SU|SA (1[5-9]|2\d))/.test(k))) return 'No Sunday Mass in the reading.';
  // Every line of the schedule understood: nothing unread among the lines the times came from.
  const used = result.items.filter((it) => it.from === 'schedule');
  for (const u of result.unread) {
    const near = used.filter((it) => it.page === u.page);
    if (near.length && u.line >= Math.min(...near.map((x) => x.line)) && u.line <= Math.max(...near.map((x) => x.line))) {
      return `A line in the schedule couldn’t be read: “${u.text.trim()}”.`;
    }
  }
  return null;
}

export async function rememberReading(
  sql: Tx,
  parish: ParishForReading,
  bulletin: BulletinForReading,
  towns: string[],
  opts: { dryRun?: boolean; source?: ReadingSource } = {},
): Promise<ReadingResult> {
  const source = opts.source ?? 'bulletin';
  const log = async (r: ReadingResult, items: DetailItem[] = []) => {
    if (opts.dryRun) return r;
    if (r.review === 'open' || r.review === 'auto_published') {
      // A newer reading replaces any still waiting.
      await sql`delete from reading_page where reading_id in (select id from bulletin_reading where parish_id = ${parish.id} and source = ${source} and review = 'open')`;
      await sql`update bulletin_reading set review = 'superseded' where parish_id = ${parish.id} and source = ${source} and review = 'open'`;
    }
    const [row] = await sql<{ id: number }[]>`
      insert into bulletin_reading (parish_id, source, bulletin_id, url, bulletin_date, outcome, read_from, keys, added, removed, confirmed,
                                    block_hash, details, review, auto_reason)
      values (${parish.id}, ${source}, ${bulletin.id}, ${bulletin.url}, ${bulletin.date}, ${r.outcome}, ${r.reading?.from ?? null},
              ${[...(r.reading?.keys ?? [])].sort()}, ${r.decision?.added ?? []}, ${r.decision?.removed ?? []}, ${r.confirmed},
              ${r.reading?.hash ?? null}, ${r.reading ? sql.json({ block: r.reading.block, items: items as never, ...(bulletin.pageLines ? { page: bulletin.pageLines } : {}) }) : null},
              ${r.review}, ${r.reason})
      returning id`;
    if (r.review === 'open' && bulletin.pdf && items.length) {
      // Pictures of the pages the times came from, for the verification page.
      const pages = [...new Set(items.map((it) => it.page))].sort((a, b) => a - b).slice(0, 4);
      try {
        const shots = await snapshotPages(bulletin.pdf, pages.map((page) => ({
          page, lines: items.filter((it) => it.page === page).map((it) => ({ line: it.line, box: it.box })),
        })));
        for (const s of shots) {
          await sql`insert into reading_page (reading_id, page, width, height, image, lines)
                    values (${row!.id}, ${s.page}, ${s.width}, ${s.height}, ${s.jpeg}, ${sql.json(s.lines)})`;
        }
      } catch {
        // No pictures: the verification page links to the bulletin instead.
      }
    }
    return r;
  };
  if (!bulletin.pages) {
    return log({ outcome: 'unreadable', reading: null, decision: null, confirmed: 0, review: 'none', reason: null, changed: false });
  }

  const result = readSchedule(bulletin.pages, { parishName: parish.name, city: parish.city, towns });
  const reading = readingOf(result);
  const items = reading.from ? details(result, reading, bulletin.boxes) : [];
  const [remembered] = await sql<{ hash: string; keys: string[]; trusted: boolean; streak: number; reviewed_keys: string[] | null; reviewed_decision: string | null }[]>`
    select block_hash as hash, keys, trusted, streak, reviewed_keys, reviewed_decision
    from reader_profile where parish_id = ${parish.id} and source = ${source}`;
  const [waiting] = await sql<{ keys: string[] }[]>`
    select keys from bulletin_reading where parish_id = ${parish.id} and source = ${source} and review = 'open'
    order by read_at desc limit 1`;
  let services = await storedServices(sql, parish.id);
  const decision = decide(reading, remembered ?? null, keysOnFile(services));

  // Review or publish the differences.
  const differs = decision.added.length > 0 || decision.removed.length > 0;
  let { review, reason } = reviewFor({
    differs, keys: reading.keys, source,
    reviewed: remembered?.reviewed_keys ? { keys: remembered.reviewed_keys, decision: remembered.reviewed_decision } : null,
    waiting: waiting?.keys ?? null,
    blocker: differs ? autoPublishBlocker(reading, decision, result, remembered ?? null, services) : null,
  });
  let changed = false;

  if (review === 'auto_published' && !opts.dryRun) {
    const additions: Addition[] = decision.added.map((key) => {
      const it = items.find((x) => x.keys.includes(key));
      return {
        key, language: it?.language ?? null, line: it?.text ?? null,
        durationMin: it?.end && it.start ? Math.max(5, minutes(it.end) - minutes(it.start)) : null,
      };
    });
    const plan = planChanges(services, additions, decision.removed);
    for (const u of plan.update) await sql`update service set rrule = ${u.rrule} where id = ${u.id}`;
    if (plan.retire.length) await sql`update service set status = 'retired' where id = any(${plan.retire}::uuid[])`;
    for (const n of plan.insert) {
      await sql`
        insert into service (parish_id, type, rrule, start_local, duration_min, language, is_vigil, source_type, source_date,
                             source_url, source_snippet, last_verified_at, confidence)
        values (${parish.id}, ${n.type}, ${n.rrule}, ${n.start_local}, ${n.duration_min}, ${n.language}, ${n.is_vigil}, 'bulletin',
                coalesce(${bulletin.date}::date, current_date), ${bulletin.url}, ${n.source_snippet}, now(), 0.9)`;
    }
    changed = true;
    reason = 'Published automatically: passed every safety rule.';
    services = await storedServices(sql, parish.id);
  }

  // Mark the times the bulletin shows as checked: types that agree (all of them, once published).
  const agreed = review === 'auto_published' ? [...new Set([...reading.keys].map(typeOf))] : decision.agreedTypes;
  const loose = (k: string) => k.replace(/ (after|before) \d\d:\d\d$/, ' $1 *');
  const shown = (k: string) => reading.keys.has(k) || reading.keys.has(loose(k));
  const ids = services
    .filter((s) => s.source_type !== 'parish_dashboard' && agreed.includes(s.type))
    .filter((s) => { const ks = serviceKeys(s); return ks.length > 0 && ks.every(shown); })
    .map((s) => s.id);

  if (!opts.dryRun && reading.from && reading.hash) {
    const trusted = review === 'auto_published' ? true : decision.trusted;
    const streak = review === 'auto_published' ? (remembered?.streak ?? 0) + 1 : decision.streak;
    await sql`
      insert into reader_profile (parish_id, source, block_hash, block, keys, read_from, trusted, streak, bulletin_id, source_url, bulletin_date)
      values (${parish.id}, ${source}, ${reading.hash}, ${reading.block.join('\n')}, ${[...reading.keys].sort()}, ${reading.from},
              ${trusted}, ${streak}, ${bulletin.id}, ${bulletin.url}, ${bulletin.date})
      on conflict (parish_id, source) do update set
        learned_at = case when reader_profile.block_hash = excluded.block_hash then reader_profile.learned_at else now() end,
        block_hash = excluded.block_hash, block = excluded.block, keys = excluded.keys, read_from = excluded.read_from,
        trusted = excluded.trusted, streak = excluded.streak, bulletin_id = excluded.bulletin_id,
        source_url = excluded.source_url, bulletin_date = excluded.bulletin_date, last_read_at = now()`;
    if (ids.length) {
      await sql`
        update service set last_verified_at = now(), source_type = ${source}::source_type,
               source_date = coalesce(${bulletin.date}::date, current_date), source_url = ${bulletin.url}
        where id = any(${ids}::uuid[])`;
      const what = source === 'website' ? 'the parish website' : 'the bulletin';
      const note = changed
        ? `Updated automatically from ${what}: ${[...decision.added, ...decision.removed.map((r) => `no longer ${r}`)].join('; ')}.`
        : `Read automatically from ${what} (${decision.outcome === 'same_as_before' ? 'same schedule as before' : 'matches our times'}).`;
      await sql`
        insert into verification (parish_id, source_type, source_url, source_date, outcome, notes)
        values (${parish.id}, ${source}::source_type, ${bulletin.url}, ${bulletin.date}, ${changed ? 'updated' : 'unchanged'}, ${note})`;
    }
  }
  return log({ outcome: decision.outcome, reading, decision, confirmed: ids.length, review, reason, changed }, items);
}
