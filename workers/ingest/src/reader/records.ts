/**
 * The weekly times on file for a parish, in the reader's terms ("MASS SU 09:00"), so a reading
 * can be compared with them.
 */
import type { Tx } from '../db.js';

export interface StoredService {
  id: string;
  parish_id: string;
  type: string;
  rrule: string;
  start_local: string | null;
  language: string | null;
  source_type: string;
  anchor_relation: 'before' | 'after' | null;
  anchor_start: string | null;
}

/** The live, regular (not seasonal), weekly times in effect today. */
export async function storedServices(sql: Tx, parishId?: string): Promise<StoredService[]> {
  return sql<StoredService[]>`
    select s.id, s.parish_id, s.type::text, s.rrule, s.start_local::text, s.language, s.source_type::text, s.anchor_relation,
           a.start_local::text as anchor_start
    from service s left join service a on a.id = s.anchor_service_id
    where s.status = 'live' and s.season_id is null and s.rrule is not null
      and (s.valid_until is null or s.valid_until >= current_date) and (s.valid_from is null or s.valid_from <= current_date)
      ${parishId ? sql`and s.parish_id = ${parishId}` : sql``}`;
}

/** One service's keys: one per weekday it happens on. Monthly and other rules have none. */
export function serviceKeys(r: StoredService): string[] {
  const byday = /BYDAY=([A-Z,]+)/.exec(r.rrule)?.[1];
  if (!/FREQ=WEEKLY/.test(r.rrule) || !byday) return [];
  return byday.split(',').flatMap((d) => {
    if (r.anchor_relation && r.anchor_start) return [`${r.type} ${d} ${r.anchor_relation} ${r.anchor_start.slice(0, 5)}`];
    if (r.start_local) return [`${r.type} ${d} ${r.start_local.slice(0, 5)}`];
    return [];
  });
}

export function keysOnFile(rows: StoredService[]): Set<string> {
  return new Set(rows.flatMap(serviceKeys));
}
