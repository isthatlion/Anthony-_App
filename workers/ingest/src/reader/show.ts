/**
 * Prints a practice bulletin's text as the reader sees it, line by line.
 *   npm run -w @parish/ingest reader:show -- <slug> [search words]
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readPdf } from '@parish/reader/pdf';
import { CORPUS } from './corpus.js';

const [slug, ...words] = process.argv.slice(2);
const text = await readPdf(new Uint8Array(await readFile(join(CORPUS, `${slug}.pdf`))));
const re = words.length ? new RegExp(words.join('|'), 'i') : null;
text.pages.forEach((lines, p) => {
  lines.forEach((l, i) => {
    if (!re || re.test(l)) console.log(`${p + 1}:${String(i + 1).padStart(3)}  ${l}`);
  });
});
