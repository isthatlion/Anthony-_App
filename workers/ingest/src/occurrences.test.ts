import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, type Sql } from './db.js';
import { regenerateParish, windowFor } from './occurrences.js';

describe('windowFor', () => {
  it('uses the parish-local date, not UTC', () => {
    // 2026-10-31T02:00Z is still Friday Oct 30 in Toronto.
    expect(windowFor('America/Toronto', new Date('2026-10-31T02:00:00Z'))).toEqual({
      fromDate: '2026-10-29',
      toDate: '2027-02-27',
    });
  });
});

// Integration: needs the local Supabase stack (`npm run db:start`). Skipped otherwise.
let sql: Sql | undefined;
const SLUG = 'zz-occurrence-test';

beforeAll(async () => {
  const s = connect();
  try {
    await s`select 1`;
    sql = s;
  } catch {
    await s.end();
  }
});

afterAll(async () => {
  if (!sql) return;
  await sql`delete from parish where slug = ${SLUG}`;
  await sql.end();
});

describe('regenerateParish (database)', () => {
  it('writes occurrences with exceptions applied, and replaces them on re-run', async (ctx) => {
    if (!sql) return ctx.skip();
    await sql`delete from parish where slug = ${SLUG}`;
    const [p] = await sql<{ id: string }[]>`
      insert into parish (diocese_id, slug, name, address_line, city, province, timezone, location)
      select id, ${SLUG}, 'Test', '1 Test St', 'Toronto', 'ON', 'America/Toronto', 'SRID=4326;POINT(-79.38 43.65)'
      from diocese limit 1
      returning id`;
    const [s] = await sql<{ id: string }[]>`
      insert into service (parish_id, type, rrule, start_local, duration_min, language)
      values (${p!.id}, 'CONFESSION', 'FREQ=WEEKLY;BYDAY=SA', '15:30', 60, 'en') returning id`;
    await sql`
      insert into schedule_exception (parish_id, service_id, kind, start_date, end_date)
      values (${p!.id}, ${s!.id}, 'CANCELLED', '2026-11-07', '2026-11-07')`;

    const now = new Date('2026-10-20T12:00:00Z');
    const n1 = await regenerateParish(sql, p!.id, 'America/Toronto', now);
    const n2 = await regenerateParish(sql, p!.id, 'America/Toronto', now);
    expect(n2).toBe(n1);

    const rows = await sql<{ starts_at: Date }[]>`
      select starts_at from service_occurrence where parish_id = ${p!.id} order by starts_at limit 3`;
    expect(rows.map((r) => r.starts_at.toISOString())).toEqual([
      '2026-10-24T19:30:00.000Z',
      '2026-10-31T19:30:00.000Z',
      '2026-11-14T20:30:00.000Z', // Nov 7 cancelled; EST after Nov 1
    ]);
    const [row] = await sql<{ count: number }[]>`
      select count(*)::int from service_occurrence where parish_id = ${p!.id}`;
    expect(row!.count).toBe(n1); // re-run replaced rather than duplicated
  });
});
