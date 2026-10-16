import type { DirectoryEntry } from '@parish/shared/readers/archtoronto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, type Sql } from './db.js';
import { parseRobots } from './fetcher.js';
import { applyEntries, readerFor } from './indexer.js';

describe('parseRobots', () => {
  it('collects Disallow rules for * and for us', () => {
    const txt = 'User-agent: Googlebot\nDisallow: /private\n\nUser-agent: *\nDisallow: /admin\nDisallow: /search # no\n';
    expect(parseRobots(txt, 'ParishFinderIndexer')).toEqual(['/admin', '/search']);
  });
  it('allows everything when nothing applies', () => {
    expect(parseRobots('User-agent: Googlebot\nDisallow: /', 'ParishFinderIndexer')).toEqual([]);
  });
});

describe('readerFor', () => {
  it('picks the reader by the directory link', () => {
    expect(readerFor('https://www.archtoronto.org/en/contact-us/find-a-parish/')?.id).toBe('archtoronto');
    expect(readerFor('https://www.archny.org/parishes')).toBeNull();
    expect(readerFor(null)).toBeNull();
  });
});

// Integration: needs the local Supabase stack. Uses its own diocese and rolls nothing into seed data.
let sql: Sql | undefined;
const SLUG = 'zz-index-test';
const reader = { id: 'zztest', entryUrl: (n: string) => `https://example.test/?parish=${encodeURIComponent(n)}` };
let diocese: { id: string; slug: string; timezone: string; rite: string };

const entry = (over: Partial<DirectoryEntry>): DirectoryEntry => ({
  ref: 'zztest:1', name: 'St. Test', city: 'Testville', addressLine: '1 Test Rd', postalCode: 'M5B 1X5',
  lat: 43.65, lng: -79.38, website: null, phone: '416-555-0100', email: 'test@example.test', region: 'Central',
  zone: 'Downtown', kind: 'parish', massTimesText: 'Sunday\n10:00 AM (English)\nSaturday Vigil\n5:00 PM (English)', ...over,
});

async function cleanup(s: Sql) {
  await s`delete from parish where diocese_id in (select id from diocese where slug = ${SLUG})`;
  await s`delete from diocese where slug = ${SLUG}`;
}

beforeAll(async () => {
  const s = connect();
  try {
    await s`select 1`;
    sql = s;
    await cleanup(sql);
    const [d] = await sql<(typeof diocese)[]>`
      insert into diocese (slug, name, timezone) values (${SLUG}, 'Index Test', 'America/Toronto')
      returning id, slug, timezone, rite::text`;
    diocese = d!;
  } catch {
    await s.end();
  }
});

afterAll(async () => {
  if (!sql) return;
  await cleanup(sql);
  await sql.end();
});

describe('applyEntries (database)', () => {
  const services = (ref: string) =>
    sql!<{ rrule: string; start: string; source_type: string; verified: string | null }[]>`
      select s.rrule, s.start_local::text as start, s.source_type::text, s.last_verified_at::text as verified
      from service s join parish p on p.id = s.parish_id where p.directory_ref = ${ref} order by s.start_local`;

  it('adds a new parish with its directory times, unverified', async (ctx) => {
    if (!sql) return ctx.skip();
    const r = await applyEntries(sql, diocese, reader, [entry({})], '2026-10-16');
    expect(r).toMatchObject({ parishesAdded: 1, timesAdded: 2, timesChanged: 0, skippedChecked: 0 });
    expect(await services('zztest:1')).toEqual([
      { rrule: 'FREQ=WEEKLY;BYDAY=SU', start: '10:00:00', source_type: 'diocesan_directory', verified: null },
      { rrule: 'FREQ=WEEKLY;BYDAY=SA', start: '17:00:00', source_type: 'diocesan_directory', verified: null },
    ]);
    const [occ] = await sql<{ n: number }[]>`select count(*)::int as n from service_occurrence o join parish p on p.id = o.parish_id where p.directory_ref = 'zztest:1'`;
    expect(occ!.n).toBeGreaterThan(20); // upcoming dates were generated
  });

  it('leaves unchanged times alone on a second run', async (ctx) => {
    if (!sql) return ctx.skip();
    const r = await applyEntries(sql, diocese, reader, [entry({})], '2026-10-16');
    expect(r).toMatchObject({ parishesAdded: 0, timesAdded: 0, timesChanged: 0, timesUnchanged: 2 });
  });

  it('replaces directory times when the directory changes', async (ctx) => {
    if (!sql) return ctx.skip();
    const r = await applyEntries(sql, diocese, reader, [entry({ massTimesText: 'Sunday\n11:00 AM (English)' })], '2026-10-23');
    expect(r).toMatchObject({ timesChanged: 1 });
    expect((await services('zztest:1')).map((s) => s.start)).toEqual(['11:00:00']);
  });

  it('never touches a parish whose times a person checked', async (ctx) => {
    if (!sql) return ctx.skip();
    await sql`update service set source_type = 'bulletin', last_verified_at = now()
              where parish_id = (select id from parish where directory_ref = 'zztest:1')`;
    const r = await applyEntries(sql, diocese, reader, [entry({ massTimesText: 'Sunday\n7:00 AM (English)' })], '2026-10-30');
    expect(r).toMatchObject({ skippedChecked: 1, timesChanged: 0 });
    expect(await services('zztest:1')).toEqual([
      expect.objectContaining({ start: '11:00:00', source_type: 'bulletin' }),
    ]);
  });

  it('reports parishes missing from the directory without deleting them', async (ctx) => {
    if (!sql) return ctx.skip();
    const r = await applyEntries(sql, diocese, reader, [entry({ ref: 'zztest:2', name: 'St. Other' })], '2026-10-30');
    expect(r.missingFromDirectory).toEqual(['St. Test']);
    const [p] = await sql`select is_active from parish where directory_ref = 'zztest:1'`;
    expect(p!.is_active).toBe(true);
  });
});
