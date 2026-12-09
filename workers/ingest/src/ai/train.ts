/**
 * Trains Anthony's AI on this Mac and grades it, next to the rule reader, on parishes it never
 * saw while learning.
 *   npm run -w @parish/ingest ai:data     # first: the examples
 *   npm run -w @parish/ingest ai:train
 *
 * Writes the model to corpus/training/anthony-ai.bin and the report to reports/ai-train-<date>.md.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  aiKeys, AnthonyModel, dayFeatures, readWithAi, timeFeatures,
  type Answer, type DayExample, type Example, type ServiceExample,
} from '@parish/ai';
import { readSchedule, weeklyKeys } from '@parish/reader';
import { connect } from '../db.js';
import { bulletinText, CORPUS, readIndex } from '../reader/corpus.js';
import { keysOnFile, storedServices } from '../reader/records.js';

const TRAINING = join(CORPUS, '../training');
const REPORTS = join(import.meta.dirname, '../../../../reports');
type Row = Example & { split: 'train' | 'test'; ocr: boolean };

const all = (await readFile(join(TRAINING, 'examples.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as Row);
const labelled = all.filter((x) => x.label);

// Some training parishes are kept aside to choose when to stop training (never the test parishes).
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0), 2166136261);
const isCheck = (parish: string) => hash(`check:${parish}`) % 6 === 0;
const train = labelled.filter((x) => x.split === 'train' && !isCheck(x.parish));
const check = labelled.filter((x) => x.split === 'train' && isCheck(x.parish));
const test = labelled.filter((x) => x.split === 'test');

const answerOf = (x: Example): Answer => (x.label!.schedule ? x.label!.service : 'NOT');
// Rare answers (confession, adoration) count more, so they aren't drowned out by Mass.
const counts = new Map<Answer, number>();
for (const x of train) counts.set(answerOf(x), (counts.get(answerOf(x)) ?? 0) + 1);
const most = Math.max(...counts.values());
const weight = (a: Answer) => Math.min(5, Math.sqrt(most / (counts.get(a) ?? most)));
const serviceExamples = (xs: Example[]): ServiceExample[] => xs.map((x) => ({ features: timeFeatures(x), answer: answerOf(x), weight: weight(answerOf(x)) * (x.weight ?? 1) }));
const dayExamples = (xs: Example[]): DayExample[] =>
  xs.filter((x) => x.label?.schedule).flatMap((x) => x.days.map((d) => ({ features: dayFeatures(x, d), yes: (x.label as { days: string[] }).days.includes(d) })));

/** Share of examples answered right: schedule or not, and which service. */
function accuracy(model: AnthonyModel, xs: Example[]) {
  let right = 0;
  let schedRight = 0;
  for (const x of xs) {
    const p = model.answer(timeFeatures(x));
    const best = (Object.entries(p) as [Answer, number][]).sort((a, b) => b[1] - a[1])[0]![0];
    if (best === answerOf(x)) right++;
    if ((best === 'NOT') === (answerOf(x) === 'NOT')) schedRight++;
  }
  return { answer: right / xs.length, schedule: schedRight / xs.length };
}

console.log(`Training on ${train.length} examples (${new Set(train.map((x) => x.parish)).size} parishes); ` +
  `${check.length} kept aside to decide when to stop; ${test.length} for the final test.`);
const started = Date.now();
let model = new AnthonyModel(1);
let best = { epoch: 0, score: -1, bytes: model.save() };
model.trainServices(serviceExamples(train), {
  epochs: 30,
  dropout: 0.2,
  onEpoch: (epoch, loss) => {
    const a = accuracy(model, check);
    console.log(`  pass ${String(epoch).padStart(2)}: loss ${loss.toFixed(3)} · right on set-aside parishes ${(a.answer * 100).toFixed(1)}%`);
    if (a.answer > best.score) best = { epoch, score: a.answer, bytes: model.save() };
    // Stop when it hasn't improved for 5 passes (it's starting to memorize).
    return epoch - best.epoch < 5;
  },
});
model = AnthonyModel.load(best.bytes).model;
console.log(`Best after pass ${best.epoch}. Training the day network…`);
model.trainDays(dayExamples(train));

// How sure it must be: the threshold that reads the set-aside parishes' bulletins best
// (most Masses on file found, fewest times read that aren't).
const sql = connect();
const services = await storedServices(sql);
const parishes = await sql<{ id: string; slug: string; name: string; city: string }[]>`select id, slug, name, city from parish`;
await sql.end();
const byParish = new Map<string, typeof services>();
for (const s of services) byParish.set(s.parish_id, [...(byParish.get(s.parish_id) ?? []), s]);
const index = await readIndex();
const massOnFile = (parishId: string) => new Set([...keysOnFile(byParish.get(parishId) ?? [])].filter((k) => k.startsWith('MASS ') && !/ (before|after) /.test(k)));
const checkSlugs = new Set(check.map((x) => x.parish));
const checkPages: { pages: string[][]; onFile: Set<string> }[] = [];
for (const e of index) {
  if (!checkSlugs.has(e.slug)) continue;
  const onFile = massOnFile(e.parishId);
  const text = onFile.size ? await bulletinText(e, (pages) => readSchedule(pages, { parishName: e.name }).items.length) : null;
  if (text) checkPages.push({ pages: text.pages, onFile });
}
let bestF = -1;
for (const t of [0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.93, 0.95, 0.97, 0.98, 0.99]) {
  let found = 0, total = 0, read = 0;
  for (const c of checkPages) {
    const keys = new Set([...aiKeys(readWithAi(model, c.pages, { threshold: t }))].filter((k) => k.startsWith('MASS ')));
    found += [...c.onFile].filter((k) => keys.has(k)).length;
    total += c.onFile.size;
    read += keys.size;
  }
  const f = (2 * found) / (total + read);
  console.log(`  threshold ${t.toFixed(2)}: found ${found} of ${total}, read ${read} (score ${f.toFixed(3)})`);
  if (f > bestF) {
    bestF = f;
    model.threshold = Math.round(t * 100) / 100;
  }
}
console.log(`Threshold: ${model.threshold}`);
const seconds = Math.round((Date.now() - started) / 1000);

// ---- The final test, on parishes neither network has seen -------------------------------------

const ex = accuracy(model, test);
const dayTest = dayExamples(test);
const dayRight = dayTest.filter((d) => (model.day(d.features) >= 0.5) === d.yes).length / dayTest.length;

// Whole bulletins: what each reader would say the parish's weekly Masses are, against the times on file.
const towns = [...new Set(parishes.map((p) => p.city))];
const testSlugs = new Set(all.filter((x) => x.split === 'test').map((x) => x.parish));

interface Score { found: number; total: number; extra: number; exact: number; parishes: number }
const score = (): Score => ({ found: 0, total: 0, extra: 0, exact: 0, parishes: 0 });
const ai = score();
const rules = score();
const both = score();
const add = (s: Score, read: Set<string>, onFile: Set<string>) => {
  const found = [...onFile].filter((k) => read.has(k)).length;
  const extra = [...read].filter((k) => !onFile.has(k)).length;
  s.found += found;
  s.total += onFile.size;
  s.extra += extra;
  s.parishes++;
  if (found === onFile.size && !extra) s.exact++;
};
const lines: string[] = [];
for (const e of index) {
  if (!testSlugs.has(e.slug)) continue;
  const onFile = massOnFile(e.parishId);
  if (!onFile.size) continue;
  const text = await bulletinText(e, (pages) => readSchedule(pages, { parishName: e.name }).items.length);
  if (!text) continue;
  const p = parishes.find((x) => x.id === e.parishId);
  const r = readSchedule(text.pages, { parishName: e.name, city: p?.city, towns });
  // As the report card does: the schedule section, or this week's intentions when they show more.
  const fromSchedule = new Set([...weeklyKeys(r.items, 'schedule')].filter((k) => k.startsWith('MASS ')));
  const fromIntentions = new Set([...weeklyKeys(r.items, 'intentions')].filter((k) => k.startsWith('MASS ')));
  const ruleKeys = fromIntentions.size > fromSchedule.size ? fromIntentions : fromSchedule;
  const aiRead = new Set([...aiKeys(readWithAi(model, text.pages))].filter((k) => k.startsWith('MASS ')));
  const agreed = new Set([...aiRead].filter((k) => ruleKeys.has(k)));
  add(ai, aiRead, onFile);
  add(rules, ruleKeys, onFile);
  add(both, agreed, onFile);
  const miss = (s: Set<string>) => [...onFile].filter((k) => !s.has(k)).length;
  const extra = (s: Set<string>) => [...s].filter((k) => !onFile.has(k)).length;
  lines.push(`| ${e.name} | ${onFile.size} | ${onFile.size - miss(aiRead)} · ${extra(aiRead)} extra | ${onFile.size - miss(ruleKeys)} · ${extra(ruleKeys)} extra |`);
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');
const row = (name: string, s: Score) => `| ${name} | ${s.found} of ${s.total} (${pct(s.found, s.total)}) | ${s.extra} | ${s.exact} of ${s.parishes} |`;
const date = new Date().toISOString().slice(0, 10);
const report = [
  `# Anthony's AI · first training · ${date}`,
  '',
  `Trained on this Mac in ${seconds} s: ${train.length} examples from ${new Set(train.map((x) => x.parish)).size} parishes ` +
    `(best after ${best.epoch} passes, threshold ${model.threshold}). Tested on **${testSlugs.size} parishes it never saw** while learning.`,
  '',
  '## Single times (test parishes)',
  '',
  `- Schedule time or not: **${(ex.schedule * 100).toFixed(1)}%** right (${test.length} times).`,
  `- Schedule time or not, and which service: ${(ex.answer * 100).toFixed(1)}% right.`,
  `- Which days go with a time: ${(dayRight * 100).toFixed(1)}% right (${dayTest.length} day choices).`,
  '',
  '## Whole bulletins: the weekly Masses (test parishes)',
  '',
  '| Reader | Mass times on file found | Read but not on file | Parishes exactly right |',
  '|---|---|---|---|',
  row("Anthony's AI", ai),
  row('Rule reader', rules),
  row('Both agree (what would be trusted)', both),
  '',
  '"Read but not on file" is partly mistakes and partly times our records lack: those are what a person checks.',
  '',
  '| Parish | Masses on file | AI found | Rule reader found |',
  '|---|---|---|---|',
  ...lines,
  '',
];
await writeFile(join(TRAINING, 'anthony-ai.bin'), model.save({ trainedAt: new Date().toISOString(), examples: train.length, bestPass: best.epoch }));
const file = join(REPORTS, `ai-train-${date}.md`);
await writeFile(file, report.join('\n'));
console.log('\n' + report.slice(0, 20).join('\n'));
console.log(`\nModel: ${join(TRAINING, 'anthony-ai.bin')}\nReport: ${file}`);
