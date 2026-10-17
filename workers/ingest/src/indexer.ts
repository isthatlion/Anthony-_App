/**
 * Directory indexer. Reads a diocese's online parish directory and saves what it can:
 * new parishes (address, contacts, map pin) and their listed Mass times.
 *
 *   npm run indexer              # waits for "Index now" requests from the admin site
 *   npm run index -- toronto     # index one diocese now (by its short name)
 *
 * Rules:
 *  - Times are saved with source_type 'diocesan_directory' and no verification date; the app
 *    shows them with a caution badge until someone checks them against the bulletin.
 *  - Parishes whose times a person entered or checked are never changed.
 *  - Nothing is deleted. Parishes that disappear from the directory are only reported.
 */
import {
  ARCHTORONTO,
  countListings,
  languagesOf,
  parseDirectoryPage,
  parseMassTimes,
  type DirectoryEntry,
  type DirectoryService,
} from '@parish/shared/readers/archtoronto';
import { connect, type Sql } from './db.js';
import { PoliteFetcher } from './fetcher.js';
import { regenerateParish } from './occurrences.js';

export interface Reader {
  id: string;
  label: string;
  hosts: string[];
  readAll(fetcher: PoliteFetcher, log: (msg: string) => void): Promise<{ entries: DirectoryEntry[]; pagesRead: number }>;
  entryUrl(name: string): string;
}

const MAX_PAGES = 40;

export const READERS: Reader[] = [
  {
    ...ARCHTORONTO,
    async readAll(fetcher, log) {
      const entries: DirectoryEntry[] = [];
      let page = 1;
      for (; page <= MAX_PAGES; page++) {
        const html = await fetcher.text(ARCHTORONTO.pageUrl(page));
        if (countListings(html) === 0) break;
        const found = parseDirectoryPage(html);
        entries.push(...found);
        log(`page ${page}: ${found.length} parishes`);
      }
      return { entries, pagesRead: page - 1 };
    },
  },
];

export function readerFor(directoryUrl: string | null): Reader | null {
  if (!directoryUrl) return null;
  try {
    const host = new URL(directoryUrl).host;
    return READERS.find((r) => r.hosts.includes(host)) ?? null;
  } catch {
    return null;
  }
}

export interface IndexSummary {
  pagesRead: number;
  parishesSeen: number;
  parishesAdded: number;
  timesAdded: number;
  timesChanged: number;
  timesUnchanged: number;
  skippedChecked: number;
  noTimesListed: number;
  missingFromDirectory: string[];
  errors: string[];
}

function slugify(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

const signature = (s: { type: string; rrule: string | null; start: string | null; language: string | null; notes: string | null; vigil: boolean }[]) =>
  JSON.stringify(s.map((x) => [x.type, x.rrule, x.start?.slice(0, 5) ?? null, x.language, x.notes, x.vigil]).sort());

interface DioceseRow {
  id: string;
  slug: string;
  timezone: string;
  rite: string;
}

/**
 * Saves directory entries for one diocese. Separate from fetching so it can be tested
 * against a database without the network.
 */
export async function applyEntries(
  sql: Sql,
  diocese: DioceseRow,
  reader: Pick<Reader, 'id' | 'entryUrl'>,
  entries: DirectoryEntry[],
  today = new Date().toISOString().slice(0, 10),
): Promise<Omit<IndexSummary, 'pagesRead' | 'errors'>> {
  const s = { parishesSeen: entries.length, parishesAdded: 0, timesAdded: 0, timesChanged: 0, timesUnchanged: 0, skippedChecked: 0, noTimesListed: 0, missingFromDirectory: [] as string[] };
  const changed: { id: string; timezone: string }[] = [];

  for (const e of entries) {
    const services: DirectoryService[] = parseMassTimes(e.massTimesText);
    const sourceUrl = reader.entryUrl(e.name);

    await sql.begin(async (tx) => {
      let [parish] = await tx<{ id: string; timezone: string }[]>`select id, timezone from parish where directory_ref = ${e.ref}`;
      if (!parish) {
        let slug = slugify(`${e.name} ${e.city}`);
        for (let n = 2; (await tx`select 1 from parish where slug = ${slug}`).length; n++) slug = `${slugify(`${e.name} ${e.city}`)}-${n}`;
        [parish] = await tx<{ id: string; timezone: string }[]>`
          insert into parish (diocese_id, directory_ref, slug, name, kind, rite, address_line, city, province, postal_code,
            location, phone, website, email, timezone, languages, region, zone, directory_masstimes, source_url, location_verified)
          values (${diocese.id}, ${e.ref}, ${slug}, ${e.name}, ${e.kind}, ${diocese.rite}, ${e.addressLine}, ${e.city}, 'ON',
            ${e.postalCode}, ${`SRID=4326;POINT(${e.lng} ${e.lat})`}, ${e.phone}, ${e.website}, ${e.email}, ${diocese.timezone},
            ${languagesOf(services)}, ${e.region}, ${e.zone}, ${e.massTimesText || null}, ${sourceUrl}, true)
          returning id, timezone`;
        const sources: [string, string | null, string | null, string, boolean][] = [];
        if (e.website) sources.push(['website', e.website, null, 'Parish website', true]);
        if (e.website && new URL(e.website).host.endsWith('.archtoronto.org')) {
          sources.push(['bulletin_pdf', null, `https://${new URL(e.website).host}/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf`,
            'Weekly bulletin (usual archdiocesan address; check it opens)', false]);
        }
        sources.push(['diocesan_directory', sourceUrl, null, `${reader.id === 'archtoronto' ? 'Archdiocese of Toronto' : 'Diocesan'} directory entry`, false]);
        for (const [kind, url, pattern, label, primary] of sources) {
          await tx`insert into parish_source (parish_id, kind, url, url_pattern, label, is_primary)
                   values (${parish!.id}, ${kind}::source_kind, ${url}, ${pattern}, ${label}, ${primary})`;
        }
        s.parishesAdded++;
      } else {
        // Directory metadata only; names, addresses and phones may have been corrected by hand.
        await tx`update parish set region = ${e.region}, zone = ${e.zone}, email = coalesce(email, ${e.email}),
                 directory_masstimes = ${e.massTimesText || null}, kind = ${e.kind} where id = ${parish.id}`;
      }

      if (!services.length) {
        s.noTimesListed++;
        return;
      }
      const [checked] = await tx`select 1 from service where parish_id = ${parish!.id} and status = 'live'
                                 and source_type <> 'diocesan_directory' limit 1`;
      if (checked) {
        s.skippedChecked++;
        return;
      }
      const existing = await tx<{ type: string; rrule: string | null; start: string | null; language: string | null; notes: string | null; vigil: boolean }[]>`
        select type::text, rrule, start_local::text as start, language, notes, is_vigil as vigil
        from service where parish_id = ${parish!.id} and source_type = 'diocesan_directory'
          -- Linked times are made from these rows, and text-only rows they replaced are retired.
          and anchor_service_id is null and (status = 'live' or (status = 'retired' and rrule is null))`;
      const incoming = services.map((x) => ({ type: x.type, rrule: x.rrule, start: x.startLocal, language: x.language, notes: x.notes, vigil: x.isVigil }));
      if (existing.length && signature(existing) === signature(incoming)) {
        s.timesUnchanged += services.length;
        return;
      }
      await tx`delete from service where parish_id = ${parish!.id} and source_type = 'diocesan_directory'`;
      for (const x of services) {
        await tx`insert into service (parish_id, type, rrule, start_local, duration_min, language, notes, is_vigil,
                   source_type, source_date, source_url, source_snippet, confidence, last_verified_at, status)
                 values (${parish!.id}, ${x.type}::service_type, ${x.rrule}, ${x.startLocal}, ${x.durationMin}, ${x.language},
                   ${x.notes}, ${x.isVigil}, 'diocesan_directory', ${today}, ${sourceUrl}, ${e.massTimesText.slice(0, 500)},
                   0.6, null, 'live')`;
      }
      if (existing.length) s.timesChanged += services.length;
      else s.timesAdded += services.length;
      changed.push(parish!);
    });
  }

  const seen = entries.map((e) => e.ref);
  const missing = await sql<{ name: string }[]>`
    select name from parish where diocese_id = ${diocese.id} and directory_ref like ${`${reader.id}:%`}
      and is_active and not (directory_ref = any(${seen})) order by name`;
  s.missingFromDirectory = missing.map((m) => m.name);

  for (const p of changed) await regenerateParish(sql, p.id, p.timezone);
  return s;
}

/** Runs one queued indexing job (claimed atomically, so two indexers never run the same job). */
export async function runIndex(sql: Sql, runId: number, fetcher = new PoliteFetcher(), log = console.log): Promise<void> {
  const [run] = await sql<{ id: number; diocese_id: string }[]>`
    update directory_index_run set status = 'running', started_at = now()
    where id = ${runId} and status = 'queued' returning id, diocese_id`;
  if (!run) return;
  try {
    const [diocese] = await sql<(DioceseRow & { name: string; directory_url: string | null })[]>`
      select id, slug, name, timezone, rite::text, directory_url from diocese where id = ${run.diocese_id}`;
    const reader = readerFor(diocese!.directory_url);
    if (!reader) {
      throw new Error(
        `There's no reader for ${diocese!.directory_url ?? 'this diocese (no directory link)'} yet. ` +
          'Each diocese’s directory is built differently, so a reader has to be written for it.',
      );
    }
    log(`Indexing ${diocese!.name} with the ${reader.label} reader…`);
    const { entries, pagesRead } = await reader.readAll(fetcher, log);
    const result = await applyEntries(sql, diocese!, reader, entries);
    const summary: IndexSummary = { pagesRead, ...result, errors: [] };
    await sql`update directory_index_run set status = 'done', finished_at = now(), summary = ${sql.json(summary as never)} where id = ${run.id}`;
    log(`Done: ${JSON.stringify(summary)}`);
  } catch (e) {
    const message = (e as Error).message;
    await sql`update directory_index_run set status = 'failed', finished_at = now(), error = ${message} where id = ${run.id}`;
    log(`Failed: ${message}`);
  }
}

async function processQueued(sql: Sql) {
  const queued = await sql<{ id: number }[]>`select id from directory_index_run where status = 'queued' order by requested_at`;
  for (const r of queued) await runIndex(sql, r.id);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sql = connect();
  const slug = process.argv[2];
  if (slug) {
    const [d] = await sql<{ id: string }[]>`select id from diocese where slug = ${slug}`;
    if (!d) {
      console.error(`No diocese with short name "${slug}".`);
      process.exit(1);
    }
    const [run] = await sql<{ id: number }[]>`insert into directory_index_run (diocese_id) values (${d.id}) returning id`;
    await runIndex(sql, run!.id);
    await sql.end();
  } else {
    console.log('Indexer waiting for "Index now" requests (Ctrl+C to stop)…');
    await processQueued(sql);
    await sql.listen('directory_index', () => void processQueued(sql));
    setInterval(() => void processQueued(sql), 60_000); // in case a notification is missed
  }
}
