/**
 * The reader's report card: reads every practice bulletin and compares what it found with the
 * weekly times already in Anthony (the answer key). Writes reports/reader-grade-<date>.md.
 *   npm run -w @parish/ingest reader:grade
 *   npm run -w @parish/ingest reader:grade -- <slug>   # one parish, in detail
 *
 * A disagreement isn't always the reader's fault: our stored times can be out of date, which is
 * exactly what the weekly check is for. The report shows both sides so a person can tell.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { readSchedule, type ReadItem, type ReadResult } from '@parish/reader';

import { connect } from '../db.js';
import { bulletinText, CORPUS, dropPdf, readIndex } from './corpus.js';

const REPORTS = join(import.meta.dirname, '../../../../reports');
const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const DAY_NAMES: Record<string, string> = { MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat', SU: 'Sun' };

interface StoredService {
  parish_id: string;
  type: string;
  rrule: string;
  start_local: string | null;
  anchor_relation: 'before' | 'after' | null;
  anchor_start: string | null;
}

/** "MASS SU 09:00", and for times tied to a Mass, "ROSARY MO after 08:00". */
function storedKeys(rows: StoredService[]): Set<string> {
  const out = new Set<string>();
  for (const r of rows) {
    const byday = /BYDAY=([A-Z,]+)/.exec(r.rrule)?.[1];
    if (!/FREQ=WEEKLY/.test(r.rrule) || !byday) continue;
    for (const d of byday.split(',')) {
      if (r.anchor_relation && r.anchor_start) out.add(`${r.type} ${d} ${r.anchor_relation} ${r.anchor_start.slice(0, 5)}`);
      else if (r.start_local) out.add(`${r.type} ${d} ${r.start_local.slice(0, 5)}`);
    }
  }
  return out;
}

function readKeys(items: ReadItem[], from: ReadItem['from']): Set<string> {
  const out = new Set<string>();
  for (const it of items) {
    if (it.from !== from || it.monthly) continue;
    for (const d of it.days) {
      if (it.relative) out.add(`${it.type} ${d} ${it.relative.relation} ${it.relative.anchor ?? '*'}`);
      else if (it.start) out.add(`${it.type} ${d} ${it.start}`);
    }
  }
  return out;
}

/** Matches "after *" (no time given) against any stored "after HH:MM" for that type and day. */
function overlap(stored: Set<string>, read: Set<string>) {
  const found: string[] = [];
  const missed: string[] = [];
  const used = new Set<string>();
  for (const k of stored) {
    const loose = k.replace(/ (after|before) \d\d:\d\d$/, ' $1 *');
    if (read.has(k)) { found.push(k); used.add(k); }
    else if (read.has(loose)) { found.push(k); used.add(loose); }
    else missed.push(k);
  }
  const extra = [...read].filter((k) => !used.has(k));
  return { found, missed, extra };
}

const pretty = (k: string) => {
  const [type, d, ...rest] = k.split(' ');
  return `${type!.toLowerCase()} ${DAY_NAMES[d!]} ${rest.join(' ')}`;
};

function compact(keys: string[]): string {
  // "mass Sat 17:00, mass Sun 09:00…" grouped by type and time: "mass 08:00 Mon–Sat".
  const groups = new Map<string, string[]>();
  for (const k of keys) {
    const [type, d, ...rest] = k.split(' ');
    const g = `${type!.toLowerCase()} ${rest.join(' ')}`;
    groups.set(g, [...(groups.get(g) ?? []), d!]);
  }
  return [...groups.entries()]
    .map(([g, ds]) => `${g} ${ds.sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b)).map((d) => DAY_NAMES[d]).join('/')}`)
    .join('; ');
}

type Verdict = 'correct' | 'partly' | 'missed' | 'scanned' | 'no-answer-key';

async function main() {
  const only = process.argv[2];
  const sql = connect();
  const index = (await readIndex()).filter((e) => !only || e.slug === only);
  const services = await sql<StoredService[]>`
    select s.parish_id, s.type::text, s.rrule, s.start_local::text, s.anchor_relation, a.start_local::text as anchor_start
    from service s left join service a on a.id = s.anchor_service_id
    where s.status = 'live' and s.season_id is null and s.rrule is not null
      and (s.valid_until is null or s.valid_until >= current_date) and (s.valid_from is null or s.valid_from <= current_date)`;
  const parishes = await sql<{ id: string; city: string }[]>`select id, city from parish`;
  const cityOf = new Map(parishes.map((p) => [p.id, p.city]));
  const towns = [...new Set(parishes.map((p) => p.city))];
  const byParish = new Map<string, StoredService[]>();
  for (const s of services) byParish.set(s.parish_id, [...(byParish.get(s.parish_id) ?? []), s]);

  const rows: { slug: string; name: string; verdict: Verdict; how: string; pictures: boolean; mass: ReturnType<typeof overlap>; other: ReturnType<typeof overlap>; result: ReadResult }[] = [];
  const unreadCount = new Map<string, number>();
  const sure = { total: 0, agree: 0 };
  let dropped = 0;

  for (const e of index) {
    let pdf;
    try {
      pdf = await bulletinText(e, (pages) => readSchedule(pages, { parishName: e.name, city: cityOf.get(e.parishId), towns }).items.length);
    } catch {
      continue;
    }
    if (!pdf) continue;
    const result = readSchedule(pdf.pages, { parishName: e.name, city: cityOf.get(e.parishId), towns });
    for (const u of result.unread) unreadCount.set(u.text.trim(), (unreadCount.get(u.text.trim()) ?? 0) + 1);
    const stored = storedKeys(byParish.get(e.parishId) ?? []);
    const storedMass = new Set([...stored].filter((k) => k.startsWith('MASS ')));
    const storedOther = new Set([...stored].filter((k) => !k.startsWith('MASS ')));
    const fromSchedule = readKeys(result.items, 'schedule');
    const scheduleMass = new Set([...fromSchedule].filter((k) => k.startsWith('MASS ')));
    // The schedule section is the main source; intentions stand in when they show more of the week.
    const intentionMass = readKeys(result.items, 'intentions');
    const useIntentions = intentionMass.size > scheduleMass.size;
    const readMass = useIntentions ? intentionMass : scheduleMass;
    const mass = overlap(storedMass, readMass);
    // Other services only where the answer key has them, and only what the schedule says.
    const other = overlap(storedOther, new Set([...fromSchedule].filter((k) => !k.startsWith('MASS ') && storedOther.size)));
    let verdict: Verdict;
    if (!pdf.pages.some((lines) => lines.length)) verdict = 'scanned';
    else if (!storedMass.size) verdict = 'no-answer-key';
    else if (!mass.missed.length && !mass.extra.length) verdict = 'correct';
    else if (mass.found.length) verdict = 'partly';
    else verdict = 'missed';
    // How often the reader's certain reads agree with our records (a floor: our records can be out of date).
    const sureKeys = readKeys(result.items.filter((it) => it.sure && it.type === 'MASS'), 'schedule');
    if (storedMass.size && !useIntentions) {
      sure.total += sureKeys.size;
      sure.agree += [...sureKeys].filter((k) => storedMass.has(k)).length;
    }
    const how = (useIntentions ? (readMass.size ? 'intentions' : 'nothing') : 'schedule') + (pdf.ocr ? ', read from pictures' : '');
    rows.push({ slug: e.slug, name: e.name, verdict, how, mass, other, result, pictures: pdf.ocr });
    // Checked against the times on file: the PDF itself is no longer needed, only its text.
    if (!only && (await dropPdf(e))) dropped++;
  }

  if (only) {
    const r = rows[0];
    if (!r) throw new Error(`No practice bulletin for ${only}`);
    console.log(`${r.name}: ${r.verdict} (from ${r.how})`);
    console.log(`  matched: ${compact(r.mass.found)}`);
    console.log(`  missed:  ${compact(r.mass.missed)}`);
    console.log(`  extra:   ${compact(r.mass.extra)}`);
    console.log(`  other services matched: ${compact(r.other.found)} | missed: ${compact(r.other.missed)} | extra: ${compact(r.other.extra)}`);
    for (const it of r.result.items) console.log(`  [${it.from} p${it.page}:${it.line}] ${it.type} ${it.monthly ?? it.days.join(',')} ${it.start ?? `${it.relative?.relation} ${it.relative?.anchor ?? '?'}`}${it.end ? `-${it.end}` : ''}${it.language ? ` (${it.language})` : ''}  ← ${it.text}`);
    for (const u of r.result.unread) console.log(`  unread p${u.page}:${u.line} (${u.why}): ${u.text}`);
    await sql.end();
    return;
  }

  const count = (v: Verdict) => rows.filter((r) => r.verdict === v).length;
  const graded = rows.filter((r) => r.verdict !== 'scanned' && r.verdict !== 'no-answer-key');
  const massTotals = graded.reduce((t, r) => ({ found: t.found + r.mass.found.length, missed: t.missed + r.mass.missed.length, extra: t.extra + r.mass.extra.length }), { found: 0, missed: 0, extra: 0 });
  const otherTotals = graded.reduce((t, r) => ({ found: t.found + r.other.found.length, missed: t.missed + r.other.missed.length }), { found: 0, missed: 0 });
  const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '–');
  const today = new Date().toISOString().slice(0, 10);

  const lines = [
    `# Reader report card · ${today}`,
    '',
    `${rows.length} bulletins read. Mass times compared with the times already in Anthony.`,
    '',
    '| Result | Parishes |',
    '|---|---|',
    `| All Mass times read correctly | **${count('correct')}** |`,
    `| Partly | ${count('partly')} |`,
    `| Missed | ${count('missed')} |`,
    `| Scanned, nothing readable even from the pictures | ${count('scanned')} |`,
    `| No Mass times on file to compare | ${count('no-answer-key')} |`,
    '',
    `Individual Mass times: **${massTotals.found} of ${massTotals.found + massTotals.missed} found (${pct(massTotals.found, massTotals.found + massTotals.missed)})**, ` +
      `${massTotals.extra} read that we don't have on file.`,
    `Mass times read from schedule sections and marked certain: **${pct(sure.agree, sure.total)} agree with our records** (${sure.agree} of ${sure.total}). ` +
      'The rest are either reader mistakes or times our records are missing; see "Read, not on file" below.',
    `Confession, adoration and rosary (where we have them on file): ${otherTotals.found} of ${otherTotals.found + otherTotals.missed} found (${pct(otherTotals.found, otherTotals.found + otherTotals.missed)}).`,
    '',
    `Where the times came from: schedule section ${rows.filter((r) => r.how.startsWith('schedule')).length}, ` +
      `Mass intentions only ${rows.filter((r) => r.how.startsWith('intentions')).length}, nothing found ${rows.filter((r) => r.how.startsWith('nothing')).length}.`,
    `Read from pictures (scans, or text that gave nothing): ${rows.filter((r) => r.pictures).length}` +
      (rows.some((r) => r.pictures) ? ` — ${rows.filter((r) => r.pictures).map((r) => `${r.name} (${r.verdict})`).join(', ')}.` : '.'),
    '',
    '## Not fully correct',
    '',
  ];
  for (const r of rows.filter((x) => x.verdict === 'partly' || x.verdict === 'missed').sort((a, b) => a.name.localeCompare(b.name))) {
    lines.push(`### ${r.name} — ${r.verdict} (from ${r.how}) · \`${r.slug}\``);
    if (r.mass.missed.length) lines.push(`- On file, not read: ${compact(r.mass.missed)}`);
    if (r.mass.extra.length) {
      lines.push(`- Read, not on file: ${compact(r.mass.extra)}`);
      const src = new Set<string>();
      for (const k of r.mass.extra) {
        const [, d, t] = k.split(' ');
        const it = r.result.items.find((x) => x.type === 'MASS' && x.days.includes(d as never) && x.start === t && x.from === (r.how === 'intentions' ? 'intentions' : 'schedule'));
        if (it) src.add(`p${it.page}:${it.line}${it.place ? ` [${it.place}]` : ''} \`${it.text.replace(/`/g, "'")}\``);
      }
      for (const x of src) lines.push(`  - from ${x}`);
    }
    lines.push('');
  }
  lines.push('## Schedule lines the reader couldn’t place (most common first)', '');
  for (const [t, n] of [...unreadCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)) lines.push(`- ${n}× \`${t.replace(/`/g, "'")}\``);

  await mkdir(REPORTS, { recursive: true });
  const file = join(REPORTS, `reader-grade-${today}.md`);
  await writeFile(file, lines.join('\n') + '\n');
  console.log(lines.slice(0, 18).join('\n'));
  console.log(`\nFull report: ${file}`);
  if (dropped) console.log(`${dropped} bulletin PDFs deleted after checking (their text is kept).`);
  await sql.end();
}

await main();
