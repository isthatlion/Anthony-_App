/**
 * Prints a practice bulletin's text as the reader sees it, line by line.
 *   npm run -w @parish/ingest reader:show -- <slug> [search words]
 */
import { readSchedule } from '@parish/reader';
import { bulletinText, readIndex } from './corpus.js';

const [slug, ...words] = process.argv.slice(2);
const entry = (await readIndex()).find((e) => e.slug === slug);
if (!entry) throw new Error(`No practice bulletin for ${slug}`);
const text = await bulletinText(entry, (pages) => readSchedule(pages, { parishName: entry.name }).items.length);
if (!text) throw new Error(`Neither the text nor the PDF of ${slug} is kept`);
const re = words.length ? new RegExp(words.join('|'), 'i') : null;
text.pages.forEach((lines, p) => {
  lines.forEach((l, i) => {
    if (!re || re.test(l)) console.log(`${p + 1}:${String(i + 1).padStart(3)}  ${l}`);
  });
});
