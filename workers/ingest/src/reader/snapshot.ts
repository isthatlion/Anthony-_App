/**
 * Pictures of the bulletin pages a reading came from, for the admin verification page: each
 * page as a JPEG, with where every schedule line sits on the picture (so the page can highlight
 * them). Pictures rather than the PDF itself: small enough to keep in the database while a
 * reading waits for review, and shown the same way whatever the parish's PDF looks like inside.
 */
import type { Box } from '@parish/reader/pdf';
import { createIsomorphicCanvasFactory, getDocumentProxy } from 'unpdf';

export interface PageSnapshot {
  page: number;
  width: number;
  height: number;
  jpeg: Buffer;
  /** Line number → its rectangle on the picture, in pixels: left, top, right, bottom. */
  lines: Record<string, [number, number, number, number]>;
}

/** About 1,000 pixels wide for a letter page: readable, and around 150–300 KB each. */
const SCALE = 1.6;

export async function snapshotPages(pdf: Uint8Array, wanted: { page: number; lines: { line: number; box: Box | null }[] }[]): Promise<PageSnapshot[]> {
  const CanvasFactory = await createIsomorphicCanvasFactory(() => import('@napi-rs/canvas'));
  const doc = await getDocumentProxy(pdf.slice(), { CanvasFactory } as never);
  const out: PageSnapshot[] = [];
  for (const w of wanted) {
    const page = await doc.getPage(w.page);
    const viewport = page.getViewport({ scale: SCALE });
    const drawing = new CanvasFactory().create(viewport.width, viewport.height) as {
      canvas: { encode: (format: 'jpeg', quality: number) => Promise<Buffer> };
      context: unknown;
    };
    await page.render({ canvas: drawing.canvas as never, canvasContext: drawing.context as never, viewport }).promise;
    const lines: PageSnapshot['lines'] = {};
    for (const l of w.lines) {
      if (!l.box) continue;
      const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(l.box);
      lines[String(l.line)] = [Math.round(Math.min(x1, x2)), Math.round(Math.min(y1, y2)), Math.round(Math.max(x1, x2)), Math.round(Math.max(y1, y2))];
    }
    out.push({ page: w.page, width: Math.round(viewport.width), height: Math.round(viewport.height), jpeg: await drawing.canvas.encode('jpeg', 72), lines });
  }
  return out;
}
