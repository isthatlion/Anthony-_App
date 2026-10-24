/**
 * Reads parish "Mass times" web pages, for parishes whose bulletin couldn't be read in the last
 * two weeks (the weekly run does this too, as its last step).
 *   npm run -w @parish/ingest reader:web               # parishes without a readable bulletin
 *   npm run -w @parish/ingest reader:web -- --dry-run  # only show what would happen
 *   npm run -w @parish/ingest reader:web -- --parish <slug>
 */
import { connect } from '../db.js';
import { PoliteFetcher } from '../fetcher.js';
import { regenerateParish } from '../occurrences.js';
import { parishesNeedingWebsite, readWebsite } from './website.js';

const args = process.argv.slice(2);
const arg = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const dryRun = args.includes('--dry-run');
const sql = connect();
const fetcher = new PoliteFetcher(Number(process.env.PIPELINE_DELAY_MS ?? 3000));
const towns = (await sql<{ city: string }[]>`select distinct city from parish`).map((r) => r.city);
const parishes = await parishesNeedingWebsite(sql, { parish: arg('parish'), limit: arg('limit') ? Number(arg('limit')) : undefined, all: args.includes('--all') });
const tally = new Map<string, number>();
console.log(`${parishes.length} parishes to read from their web page`);
for (const p of parishes) {
  try {
    const r = await readWebsite(sql, fetcher, p, towns, { dryRun });
    const key = r ? `${r.outcome}${r.review === 'open' ? ' (to check)' : ''}` : 'no page';
    tally.set(key, (tally.get(key) ?? 0) + 1);
    if (r?.changed && !dryRun) await regenerateParish(sql, p.id, p.timezone);
    console.log(`  ${p.name}: ${key}${r?.confirmed ? `, ${r.confirmed} times confirmed` : ''}${r ? ` · ${r.url}` : ''}`);
  } catch (e) {
    tally.set('failed', (tally.get('failed') ?? 0) + 1);
    console.log(`  ${p.name}: failed (${(e as Error).message})`);
  }
}
console.log(`\n${[...tally.entries()].map(([k, v]) => `${k}: ${v}`).join(' · ')}`);
await sql.end();
