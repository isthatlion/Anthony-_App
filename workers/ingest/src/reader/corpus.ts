/**
 * Builds the reader's practice collection: each parish's newest known bulletin, downloaded
 * politely into corpus/bulletins/ (never committed; these are the parishes' documents).
 *   npm run -w @parish/ingest reader:corpus             # parishes not downloaded yet
 *   npm run -w @parish/ingest reader:corpus -- --again  # download everything again
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { connect } from '../db.js';
import { PoliteFetcher } from '../fetcher.js';

export const CORPUS = join(import.meta.dirname, '../../../../corpus/bulletins');

export interface CorpusEntry {
  slug: string;
  parishId: string;
  name: string;
  url: string;
  bulletinDate: string | null;
  format: string;
  file: string;
  downloadedAt: string;
}

export async function readIndex(): Promise<CorpusEntry[]> {
  try {
    return JSON.parse(await readFile(join(CORPUS, 'index.json'), 'utf8')) as CorpusEntry[];
  } catch {
    return [];
  }
}

async function main() {
  const again = process.argv.includes('--again');
  const sql = connect();
  await mkdir(CORPUS, { recursive: true });
  const rows = await sql<{ slug: string; parish_id: string; name: string; url: string; bulletin_date: string | null; format: string }[]>`
    select distinct on (b.parish_id) p.slug, b.parish_id, p.name, b.url, b.bulletin_date::text, b.format
    from bulletin b join parish p on p.id = b.parish_id
    where p.is_active
    order by b.parish_id, b.bulletin_date desc nulls last, b.fetched_at desc`;
  const index = new Map((await readIndex()).map((e) => [e.slug, e]));
  const fetcher = new PoliteFetcher();
  let done = 0;
  for (const r of rows) {
    const file = `${r.slug}.pdf`;
    if (!again && index.get(r.slug)?.url === r.url && existsSync(join(CORPUS, file))) continue;
    const res = await fetcher.request(r.url, { accept: 'application/pdf' });
    if (res.status !== 200 || !res.body) {
      console.log(`  skip ${r.slug}: ${res.error ?? res.status}`);
      continue;
    }
    await writeFile(join(CORPUS, file), res.body);
    index.set(r.slug, {
      slug: r.slug, parishId: r.parish_id, name: r.name, url: r.url, bulletinDate: r.bulletin_date,
      format: r.format, file, downloadedAt: new Date().toISOString(),
    });
    await writeFile(join(CORPUS, 'index.json'), JSON.stringify([...index.values()], null, 1));
    console.log(`  ${++done} ${r.slug}`);
  }
  console.log(`${index.size} bulletins in the collection (${done} downloaded now).`);
  await sql.end();
}

if (process.argv[1]?.endsWith('corpus.ts')) await main();
