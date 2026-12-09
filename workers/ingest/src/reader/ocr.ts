/**
 * Reads scanned bulletins (pictures of pages) with the Mac's own text recognition (Apple Vision,
 * tools/ocr/ocr.swift), on this Mac, with nothing sent anywhere.
 *
 * Each page is drawn as a picture, the text found in it is put back in reading order
 * (@parish/reader/ocr-layout) and returned in the same shape as a text PDF's, with where each
 * line sits on the page in PDF units, so highlighting on the review page works the same.
 *
 *   npm run -w @parish/ingest reader:ocr -- <slug>     # print a practice bulletin read this way
 */
import { execFile } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { ocrLines, type OcrPiece } from '@parish/reader/ocr-layout';
import { readPdf, SCANNED_CHARS_PER_PAGE, type Box, type PdfText } from '@parish/reader/pdf';
import { createIsomorphicCanvasFactory, getDocumentProxy } from 'unpdf';

const run = promisify(execFile);
const TOOL_DIR = join(import.meta.dirname, '../../../../tools/ocr');
const SOURCE = join(TOOL_DIR, 'ocr.swift');
const BINARY = join(TOOL_DIR, '.build/anthony-ocr');

/** About 1,800 pixels wide for a letter page: small print stays readable. */
const SCALE = 3;
/** At most this many pages (bulletins are 2–12; the schedule is near the front). */
const MAX_PAGES = 12;

export interface OcrText extends PdfText {
  ocr: true;
  /** How sure the text recognition was, on average over the lines (0–1). */
  confidence: number;
}

/** Builds the recognizer the first time (and after ocr.swift changes): needs Xcode's swiftc. */
async function tool(): Promise<string> {
  if (existsSync(BINARY) && statSync(BINARY).mtimeMs >= statSync(SOURCE).mtimeMs) return BINARY;
  await mkdir(join(TOOL_DIR, '.build'), { recursive: true });
  await run('xcrun', ['swiftc', '-O', SOURCE, '-o', BINARY], { maxBuffer: 1 << 24 });
  return BINARY;
}

interface VisionPage {
  file: string;
  width: number;
  height: number;
  lines: { text: string; left: number; top: number; right: number; bottom: number; confidence: number }[];
  error: string | null;
}

export async function ocrPdf(bytes: Uint8Array): Promise<OcrText> {
  const binary = await tool();
  const CanvasFactory = await createIsomorphicCanvasFactory(() => import('@napi-rs/canvas'));
  const doc = await getDocumentProxy(bytes.slice(), { CanvasFactory } as never);
  const dir = await mkdtemp(join(tmpdir(), 'anthony-ocr-'));
  try {
    const files: string[] = [];
    const sizes: { width: number; height: number }[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: SCALE });
      const drawing = new CanvasFactory().create(viewport.width, viewport.height) as {
        canvas: { encode: (format: 'png') => Promise<Buffer> };
        context: unknown;
      };
      await page.render({ canvas: drawing.canvas as never, canvasContext: drawing.context as never, viewport }).promise;
      const file = join(dir, `page-${n}.png`);
      await writeFile(file, await drawing.canvas.encode('png'));
      files.push(file);
      sizes.push({ width: base.width, height: base.height });
    }
    const { stdout } = await run(binary, files, { maxBuffer: 1 << 26 });
    const found = JSON.parse(stdout) as VisionPage[];
    const pages: string[][] = [];
    const boxes: Box[][] = [];
    let chars = 0;
    let sure = 0;
    let count = 0;
    found.forEach((vp, i) => {
      const { width, height } = sizes[i]!;
      // Fractions of the picture → pixels for the layout → PDF units (origin bottom left) for boxes.
      const pieces: OcrPiece[] = vp.lines.map((l) => ({
        text: l.text, confidence: l.confidence,
        left: l.left * vp.width, right: l.right * vp.width, top: l.top * vp.height, bottom: l.bottom * vp.height,
      }));
      const lines = ocrLines(pieces);
      pages.push(lines.map((l) => l.text));
      boxes.push(lines.map((l): Box => [
        (l.left / vp.width) * width, height - (l.bottom / vp.height) * height,
        (l.right / vp.width) * width, height - (l.top / vp.height) * height,
      ]));
      for (const l of lines) {
        chars += l.text.replace(/\s+/g, '').length;
        sure += l.confidence;
        count++;
      }
    });
    return { pages, boxes, charsPerPage: pages.length ? chars / pages.length : 0, ocr: true, confidence: count ? sure / count : 0 };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * A bulletin's text, from its pictures when it has to be: a scan (almost no text), or a PDF whose
 * text gives no schedule at all (a scan with a garbled text layer). `found` counts what the reader
 * finds in a set of pages; the pictures are kept only when they give more.
 */
export async function readBulletinText(bytes: Uint8Array, found: (pages: string[][]) => number): Promise<PdfText & { ocr?: true; confidence?: number }> {
  const pdf = await readPdf(bytes.slice());
  const scan = pdf.charsPerPage < SCANNED_CHARS_PER_PAGE;
  if (!scan && found(pdf.pages) > 0) return pdf;
  try {
    const pictures = await ocrPdf(bytes);
    if (scan || found(pictures.pages) > found(pdf.pages)) return pictures;
  } catch (e) {
    console.warn(`  Text recognition failed: ${(e as Error).message}`);
  }
  return pdf;
}

// Practice: print a corpus bulletin as read from its pictures.
if (process.argv[1]?.endsWith('ocr.ts')) {
  const { CORPUS } = await import('./corpus.js');
  const slug = process.argv[2];
  if (!slug) throw new Error('Usage: npm run -w @parish/ingest reader:ocr -- <slug>');
  const started = Date.now();
  const text = await ocrPdf(new Uint8Array(await readFile(join(CORPUS, `${slug}.pdf`))));
  text.pages.forEach((lines, p) => lines.forEach((l, i) => console.log(`${p + 1}:${String(i + 1).padStart(3)}  ${l}`)));
  console.log(`\n${text.pages.length} pages · ${Math.round((Date.now() - started) / 1000)} s · recognition confidence ${(text.confidence * 100).toFixed(0)}%`);
}
