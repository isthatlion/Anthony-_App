/**
 * Turns a bulletin PDF into lines of text in reading order. PDFs store words as positioned
 * fragments ("neighbo", "u", "r."), not lines; schedules depend on which time sits on which line,
 * so lines are rebuilt from positions: fragments on the same baseline join up, with a wide gap
 * kept as a double space (a table column or a dotted leader), and a new line starts when the
 * text moves down or jumps back to the left.
 */
import { getDocumentProxy } from 'unpdf';

/** A rectangle on the page in PDF units: left, bottom, right, top. */
export type Box = [number, number, number, number];

export interface PdfText {
  pages: string[][];
  /** Where each line sits on its page (same shape as `pages`), for highlighting what was read. */
  boxes: Box[][];
  /** Characters of text per page on average: scans (pictures of pages) have almost none. */
  charsPerPage: number;
}

interface Item {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The fragment's rectangle on the page, when known. */
  box?: Box;
}

const union = (a: Box | null, b: Box | undefined): Box | null =>
  !b ? a : !a ? b : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** Below this many characters per page, a PDF is a scan and can't be read as text. */
export const SCANNED_CHARS_PER_PAGE = 200;

export function linesFromItems(items: Item[]): string[] {
  return layoutLines(items).map((l) => l.text);
}

export function layoutLines(items: Item[]): { text: string; box: Box | null }[] {
  const lines: { text: string; box: Box | null }[] = [];
  let line = '';
  let box: Box | null = null;
  let last: Item | null = null;
  const flush = () => {
    const t = line.replace(/\s+$/, '');
    if (t.trim()) lines.push({ text: t.trim(), box });
    line = '';
    box = null;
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
    box = union(box, it.box);
    last = it;
  }
  flush();
  return lines;
}

export async function readPdf(bytes: Uint8Array): Promise<PdfText> {
  const pdf = await getDocumentProxy(bytes);
  const pages: string[][] = [];
  const boxes: Box[][] = [];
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
      const w = raw.width ?? 0;
      const h = raw.height ?? 0;
      // Its rectangle on the page: along the text direction by its width, across it by its height.
      const xs = [x, x + w * cos, x - h * sin, x + w * cos - h * sin];
      const ys = [y, y + w * sin, y + h * cos, y + w * sin + h * cos];
      const box: Box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      items.push({ str: raw.str, x: x * cos + y * sin, y: -x * sin + y * cos, w, h, box });
      chars += raw.str.replace(/\s+/g, '').length;
    }
    const laid = layoutLines(items);
    pages.push(laid.map((l) => l.text));
    boxes.push(laid.map((l) => l.box ?? [0, 0, 0, 0]));
  }
  return { pages, boxes, charsPerPage: pdf.numPages ? chars / pdf.numPages : 0 };
}
