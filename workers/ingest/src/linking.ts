/**
 * Turns times written relative to a Mass into linked services the schedule can show:
 *  - a time stored only as text ("Monday to Friday, following the 12:10 PM Mass") becomes one
 *    linked service per Mass it applies to, and the text-only row is retired;
 *  - a Mass note naming another service ("Adoration after this Mass until 10:30 am") gains a
 *    linked service; the note stays on the Mass.
 * Runs inside each parish's regeneration, so new text is picked up by the nightly job, after a
 * reset, and after "Index now". Safe to run repeatedly: existing links are never duplicated.
 */
import { linkMassNote, linkUntimedText, type LinkedTime, type MassForLinking, type ServiceType } from '@parish/shared';
import type { Tx } from './db.js';

interface Row {
  id: string; type: ServiceType; rrule: string | null; start_local: string | null; notes: string | null;
  anchor_service_id: string | null; anchor_relation: string | null; season_id: string | null;
  source_type: string; source_date: string | null; source_url: string | null; last_verified_at: string | null;
  confidence: string | null;
}

export async function linkParishTimes(tx: Tx, parishId: string): Promise<number> {
  const rows = await tx<Row[]>`
    select id, type::text, rrule, start_local::text, notes, anchor_service_id, anchor_relation, season_id,
           source_type::text, source_date::text, source_url, last_verified_at::text, confidence::text
    from service where parish_id = ${parishId} and status = 'live'`;
  const masses = rows.filter((r) => r.type === 'MASS' && r.rrule && r.start_local && !r.anchor_service_id);
  const forLinking = (season: string | null): MassForLinking[] =>
    masses.filter((m) => m.season_id === season).map((m) => ({ key: m.id, rrule: m.rrule!, startLocal: m.start_local! }));
  const linked = rows.filter((r) => r.anchor_service_id);
  const existing = (l: LinkedTime) =>
    linked.find((r) => r.anchor_service_id === l.massKey && r.type === l.type && r.anchor_relation === l.relation && r.rrule === l.rrule);

  let added = 0;
  const insert = async (l: LinkedTime, from: Row) => {
    const found = existing(l);
    if (found) {
      // Already linked: keep it in step with the wording (the reader may have improved since).
      if (found.id) {
        await tx`update service set anchor_offset_min = ${l.offsetMin}, end_local = ${l.endLocal}
                 where id = ${found.id} and source_snippet = ${l.text}
                   and (anchor_offset_min is distinct from ${l.offsetMin} or end_local is distinct from ${l.endLocal}::time)`;
      }
      return;
    }
    await tx`insert into service (parish_id, type, rrule, anchor_service_id, anchor_relation, anchor_offset_min, end_local,
               source_type, source_date, source_url, source_snippet, last_verified_at, confidence, season_id, status)
             values (${parishId}, ${l.type}::service_type, ${l.rrule}, ${l.massKey}, ${l.relation}, ${l.offsetMin}, ${l.endLocal},
               ${from.source_type}::source_type, ${from.source_date}, ${from.source_url}, ${l.text},
               ${from.last_verified_at}, ${from.confidence}, ${from.season_id}, 'live')`;
    linked.push({ ...from, id: '', type: l.type, rrule: l.rrule, anchor_service_id: l.massKey, anchor_relation: l.relation });
    added++;
  };

  for (const r of rows.filter((x) => !x.rrule && x.notes && x.type !== 'MASS')) {
    const links = linkUntimedText(r.type, r.notes!, forLinking(r.season_id));
    if (!links.length) continue;
    for (const l of links) await insert(l, r);
    await tx`update service set status = 'retired' where id = ${r.id}`;
  }
  for (const m of masses.filter((x) => x.notes)) {
    for (const l of linkMassNote({ key: m.id, rrule: m.rrule!, startLocal: m.start_local! }, m.notes!)) await insert(l, m);
  }
  return added;
}
