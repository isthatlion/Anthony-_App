/**
 * Turns a bulletin PDF into lines of text in reading order. PDFs store words as positioned
 * fragments ("neighbo", "u", "r."), not lines; schedules depend on which time sits on which line,
 * so lines are rebuilt from positions: fragments on the same baseline join up, with a wide gap
 * kept as a double space (a table column or a dotted leader), and a new line starts when the
 * text moves down or jumps back to the left.
 */
import { getDocumentProxy } from 'unpdf';

export interface PdfText {
  pages: string[][];
  /** Characters of text per page on average: scans (pictures of pages) have almost none. */
  charsPerPage: number;
}

interface Item {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Below this many characters per page, a PDF is a scan and can't be read as text. */
export const SCANNED_CHARS_PER_PAGE = 200;

export function linesFromItems(items: Item[]): string[] {
  const lines: string[] = [];
  let line = '';
  let last: Item | null = null;
  const flush = () => {
    const t = line.replace(/\s+$/, '');
    if (t.trim()) lines.push(t.trim());
    line = '';
  };
  for (const it of items) {
    if (!it.str.trim()) {
      // A real space; zero-width ones sit inside small-caps words ("W" + "EEKDAY").
      if (it.str && it.w > 0.5 && last && !line.endsWith(' ')) line += ' ';
      continue;
    }
    const size = it.h || last?.h || 10;
    if (last) {
      const sameLine = Math.abs(it.y - last.y) < size * 0.5;
      const gap = it.x - (last.x + last.w);
      if (!sameLine || gap < -size) flush();
      else if (gap > size * 1.5) line = line.replace(/ $/, '') + '  ';
      else if (gap > size * 0.15 && !line.endsWith(' ')) line += ' ';
    }
    line += it.str;
    last = it;
  }
  flush();
  return lines;
}

export async function readPdf(bytes: Uint8Array): Promise<PdfText> {
  const pdf = await getDocumentProxy(bytes);
  const pages: string[][] = [];
  let chars = 0;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const tc = await page.getTextContent();
    const items: Item[] = [];
    for (const raw of tc.items as { str?: string; transform?: number[]; width?: number; height?: number; }[]) {
      if (raw.str === undefined || !raw.transform) continue;
      // Text can be rotated (a landscape page stored sideways): measure along the text's own
      // direction, so "along the line" and "next line" mean the same thing on every page.
      const [a, b, , , x, y] = raw.transform as [number, number, number, number, number, number];
      const angle = Math.atan2(b, a);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      items.push({ str: raw.str, x: x * cos + y * sin, y: -x * sin + y * cos, w: raw.width ?? 0, h: raw.height ?? 0 });
      chars += raw.str.replace(/\s+/g, '').length;
    }
    pages.push(linesFromItems(items));
  }
  return { pages, charsPerPage: pdf.numPages ? chars / pdf.numPages : 0 };
}
