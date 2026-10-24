/**
 * Runs the practice bulletins (this week's, already downloaded by reader:corpus) through the
 * reader's memory, as the weekly run does with each new bulletin.
 *   npm run -w @parish/ingest reader:learn               # record readings, confirm matching times
 *   npm run -w @parish/ingest reader:learn -- --dry-run  # only show what would happen
 *   npm run -w @parish/ingest reader:learn -- --parish <slug>
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readPdf, SCANNED_CHARS_PER_PAGE } from '@parish/reader/pdf';
import { connect } from '../db.js';
import { CORPUS, readIndex } from './corpus.js';
import { rememberReading } from './memory.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const only = args.includes('--parish') ? args[args.indexOf('--parish') + 1] : null;

const sql = connect();
const parishes = await sql<{ id: string; slug: string; name: string; city: string }[]>`select id, slug, name, city from parish`;
const towns = [...new Set(parishes.map((p) => p.city))];
const bySlug = new Map(parishes.map((p) => [p.slug, p]));
const tally = new Map<string, number>();
let confirmed = 0;
let trusted = 0;

for (const e of await readIndex()) {
  if (only && e.slug !== only) continue;
  const parish = bySlug.get(e.slug);
  if (!parish) continue;
  const [b] = await sql<{ id: number; bulletin_date: string | null }[]>`
    select id, bulletin_date::text from bulletin where parish_id = ${parish.id} and url = ${e.url}
    order by fetched_at desc limit 1`;
  let pages: string[][] | null = null;
  try {
    const pdf = await readPdf(new Uint8Array(await readFile(join(CORPUS, e.file))));
    pages = pdf.charsPerPage >= SCANNED_CHARS_PER_PAGE ? pdf.pages : null;
  } catch {
    pages = null;
  }
  const r = await sql.begin((tx) =>
    rememberReading(tx, parish, { id: b?.id ?? null, url: e.url, date: b?.bulletin_date ?? e.bulletinDate, pages }, towns, { dryRun }));
  tally.set(r.outcome, (tally.get(r.outcome) ?? 0) + 1);
  confirmed += r.confirmed;
  if (r.decision?.trusted) trusted++;
  if (only || r.outcome === 'differs') {
    const d = r.decision;
    console.log(`${parish.name}: ${r.outcome}${r.confirmed ? `, ${r.confirmed} times confirmed` : ''}` +
      (d?.added.length ? `\n  in the bulletin, not on file: ${d.added.join('; ')}` : '') +
      (d?.removed.length ? `\n  on file, not in the bulletin: ${d.removed.join('; ')}` : ''));
  }
}
console.log(`\n${dryRun ? 'Would record' : 'Recorded'}: ${[...tally.entries()].map(([k, v]) => `${k} ${v}`).join(', ')}.` +
  ` Parishes whose Mass times match the bulletin: ${trusted}. Times confirmed against this week's bulletin: ${confirmed}.`);
await sql.end();
