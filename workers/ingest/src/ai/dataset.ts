/**
 * Builds Anthony's AI training set from the practice bulletins (their kept text) and the times on
 * file, and writes a summary with samples of each kind of example.
 *   npm run -w @parish/ingest ai:data
 *
 * Output (never committed; it quotes parishes' bulletins): corpus/training/examples.jsonl, one
 * example per line, and reports/ai-data-<date>.md.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { examplesFrom, isTestParish, type Example } from '@parish/ai';
import { readSchedule } from '@parish/reader';
import { connect } from '../db.js';
import { bulletinText, CORPUS, readIndex } from '../reader/corpus.js';
import { keysOnFile, storedServices } from '../reader/records.js';

const TRAINING = join(CORPUS, '../training');
const REPORTS = join(import.meta.dirname, '../../../../reports');

const sql = connect();
const services = await storedServices(sql);
const byParish = new Map<string, typeof services>();
for (const s of services) byParish.set(s.parish_id, [...(byParish.get(s.parish_id) ?? []), s]);

const all: (Example & { split: 'train' | 'test'; ocr: boolean })[] = [];
let bulletins = 0;
let noAnswerKey = 0;
for (const e of await readIndex()) {
  const onFile = keysOnFile(byParish.get(e.parishId) ?? []);
  if (!onFile.size) {
    noAnswerKey++;
    continue;
  }
  const text = await bulletinText(e, (pages) => readSchedule(pages, { parishName: e.name }).items.length);
  if (!text) continue;
  bulletins++;
  const split = isTestParish(e.slug) ? 'test' : 'train';
  for (const ex of examplesFrom(e.slug, text.pages, onFile)) all.push({ ...ex, split, ocr: text.ocr });
}
await sql.end();

await mkdir(TRAINING, { recursive: true });
await writeFile(join(TRAINING, 'examples.jsonl'), all.map((x) => JSON.stringify(x)).join('\n') + '\n');

// Summary.
const labelled = all.filter((x) => x.label);
const yes = labelled.filter((x) => x.label!.schedule);
const no = labelled.filter((x) => !x.label!.schedule);
const count = <T>(xs: T[], key: (x: T) => string) => {
  const m = new Map<string, number>();
  for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const sample = (xs: typeof all, n: number) => {
  // Spread over parishes: every k-th example.
  const step = Math.max(1, Math.floor(xs.length / n));
  return xs.filter((_, i) => i % step === 0).slice(0, n);
};
const show = (x: (typeof all)[number]) => {
  const l = x.label;
  const what = !l ? 'unsure' : l.schedule ? `${l.service} ${l.days.join('/')} ${x.time}` : `not a schedule time (${x.time})`;
  return `- \`${x.text.trim().slice(0, 90)}\` → **${what}**${x.daysFrom ? ` (days from ${x.daysFrom} line${x.daysFrom > 1 ? 's' : ''} up)` : ''} · ${x.parish}`;
};
const date = new Date().toISOString().slice(0, 10);
const report = [
  `# Anthony's AI · training set · ${date}`,
  '',
  `From ${bulletins} practice bulletins (${noAnswerKey} parishes left out: no times on file to learn from).`,
  'Every time printed in a bulletin is one example. The answer comes from the parish\'s times on file, never from the rule reader.',
  '',
  '| | Examples | Training | Testing |',
  '|---|---|---|---|',
  ...[['Schedule times', yes], ['Not schedule times', no], ['Unsure (left out)', all.filter((x) => !x.label)]].map(
    ([name, xs]) => `| ${name as string} | ${(xs as typeof all).length} | ${(xs as typeof all).filter((x) => x.split === 'train').length} | ${(xs as typeof all).filter((x) => x.split === 'test').length} |`),
  `| **All** | **${all.length}** | ${all.filter((x) => x.split === 'train').length} | ${all.filter((x) => x.split === 'test').length} |`,
  '',
  `Parishes: ${new Set(all.filter((x) => x.split === 'train').map((x) => x.parish)).size} for training, ` +
    `${new Set(all.filter((x) => x.split === 'test').map((x) => x.parish)).size} kept aside for testing (the AI never sees them while it learns).`,
  `Read from pictures: ${all.filter((x) => x.ocr).length} examples.`,
  '',
  `Schedule times by service: ${count(yes, (x) => (x.label as { service: string }).service).map(([k, v]) => `${k.toLowerCase()} ${v}`).join(', ')}.`,
  `Where their days were: on the same line ${yes.filter((x) => !x.daysFrom).length}, on a line above ${yes.filter((x) => x.daysFrom).length}.`,
  '',
  '## Samples: schedule times',
  ...sample(yes, 15).map(show),
  '',
  '## Samples: not schedule times',
  ...sample(no, 15).map(show),
  '',
  '## Samples: unsure (left out)',
  ...sample(all.filter((x) => !x.label), 8).map(show),
  '',
];
await mkdir(REPORTS, { recursive: true });
const file = join(REPORTS, `ai-data-${date}.md`);
await writeFile(file, report.join('\n'));
console.log(report.slice(0, 18).join('\n'));
console.log(`\nExamples: ${join(TRAINING, 'examples.jsonl')}\nSummary: ${file}`);
