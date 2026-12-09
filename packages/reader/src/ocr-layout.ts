/**
 * Puts the text found in a page picture (by the Mac's text recognition) back into reading order,
 * as lines like the ones a text PDF gives, so the reader reads a scan the same way.
 *
 * Bulletins have columns, boxes and headings across the page. Text recognition returns pieces of
 * lines with their position. Reading order comes from the white space between them: the page is
 * cut along wide gaps, first down the page between columns, otherwise across it between
 * sections, and again inside each part, until each part is a single block of rows
 * (a recursive "XY-cut"). Inside a block, pieces on the same row join up into one line, a wide
 * gap kept as a double space, as with text PDFs.
 */

export interface OcrPiece {
  text: string;
  /** Pixels from the picture's left and top edges. */
  left: number;
  top: number;
  right: number;
  bottom: number;
  confidence: number;
}

export interface OcrLine {
  text: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** The least sure piece on the line (0–1). */
  confidence: number;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};

/** Splits pieces where nothing covers a band of at least `minGap` along one axis. */
function splitAlong(pieces: OcrPiece[], axis: 'x' | 'y', minGap: number): OcrPiece[][] {
  const lo = (p: OcrPiece) => (axis === 'x' ? p.left : p.top);
  const hi = (p: OcrPiece) => (axis === 'x' ? p.right : p.bottom);
  const sorted = [...pieces].sort((a, b) => lo(a) - lo(b));
  const parts: OcrPiece[][] = [];
  let current: OcrPiece[] = [];
  let reach = -Infinity;
  for (const p of sorted) {
    if (current.length && lo(p) - reach >= minGap) {
      parts.push(current);
      current = [];
    }
    current.push(p);
    reach = Math.max(reach, hi(p));
  }
  if (current.length) parts.push(current);
  return parts;
}

/** Rows of a single block, top to bottom, each row's pieces left to right. */
function rows(pieces: OcrPiece[], height: number): OcrLine[] {
  const sorted = [...pieces].sort((a, b) => (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2);
  const out: OcrPiece[][] = [];
  for (const p of sorted) {
    const row = out[out.length - 1];
    const mid = (p.top + p.bottom) / 2;
    // Same row: its middle lies within the row's first piece's height.
    if (row && mid > row[0]!.top && mid < row[0]!.bottom) row.push(p);
    else out.push([p]);
  }
  return out.map((row) => {
    row.sort((a, b) => a.left - b.left);
    let text = '';
    row.forEach((p, i) => {
      if (i) text += p.left - row[i - 1]!.right > height * 1.5 ? '  ' : ' ';
      text += p.text.trim();
    });
    return {
      text,
      left: Math.min(...row.map((p) => p.left)),
      top: Math.min(...row.map((p) => p.top)),
      right: Math.max(...row.map((p) => p.right)),
      bottom: Math.max(...row.map((p) => p.bottom)),
      confidence: Math.min(...row.map((p) => p.confidence)),
    };
  });
}

/**
 * A table ("Sunday ……… 9:00 am") rather than columns of text: the label column is narrow (a page
 * column takes about half the width) and holds no times, and most labels have a cell on the same
 * row to their right.
 * Its rows are read across.
 */
function isTable(cols: OcrPiece[][], set: OcrPiece[]): boolean {
  const [left, right] = cols as [OcrPiece[], OcrPiece[]];
  const span = (ps: OcrPiece[]) => Math.max(...ps.map((p) => p.right)) - Math.min(...ps.map((p) => p.left));
  if (span(left) > span(set) * 0.3) return false;
  // Labels on the left, times on the right; a grid of cells each with its own time is read cell by cell.
  if (left.some((p) => /\d[:.h]\d\d|\d\s?[ap]\.?m\b/i.test(p.text))) return false;
  // A schedule beside a column of text is not a table: table cells are short on both sides.
  if (median(right.map((p) => p.right - p.left)) > span(set) * 0.4) return false;
  const sameRow = (a: OcrPiece) => right.some((b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > (a.bottom - a.top) * 0.5);
  return left.filter(sameRow).length >= left.length * 0.6;
}

/**
 * The pieces in the way of a column gap, when they are few and all near the top: lifting them
 * out leaves columns that can be split.
 */
function headingAcross(set: OcrPiece[], h: number): OcrPiece[] | null {
  const lo = Math.min(...set.map((p) => p.left));
  const hi = Math.max(...set.map((p) => p.right));
  const top = Math.min(...set.map((p) => p.top));
  const bottom = Math.max(...set.map((p) => p.bottom));
  let best: OcrPiece[] | null = null;
  // Candidate gaps: just right of each piece, in the middle 70% of the width.
  for (const p of set) {
    const x = p.right + h * 0.2;
    if (x < lo + (hi - lo) * 0.15 || x > hi - (hi - lo) * 0.15) continue;
    const crossing = set.filter((q) => q.left < x && q.right > x);
    if (!crossing.length || crossing.length > set.length * 0.15) continue;
    // All in the top quarter, above everything else they share rows with.
    const crossBottom = Math.max(...crossing.map((q) => q.bottom));
    if (crossBottom > top + (bottom - top) * 0.25) continue;
    const rest = set.filter((q) => !crossing.includes(q));
    // Alone on its row (not the title of one box beside another box's title)…
    if (rest.some((q) => crossing.some((c) => Math.min(q.bottom, c.bottom) - Math.max(q.top, c.top) > 0))) continue;
    // …and above everything beneath it, not beside it.
    if (rest.some((q) => q.top < crossBottom - h * 0.3 && crossing.some((c) => q.left < c.right && q.right > c.left))) continue;
    if (splitAlong(rest, 'x', h * 0.15).length < 2) continue;
    if (!best || crossing.length < best.length) best = crossing;
  }
  return best;
}

export function ocrLines(pieces: OcrPiece[]): OcrLine[] {
  const usable = pieces.filter((p) => p.text.trim() && p.bottom > p.top && p.right > p.left);
  if (!usable.length) return [];
  const h = median(usable.map((p) => p.bottom - p.top)) || 10;
  const cut = (set: OcrPiece[], depth: number): OcrLine[] => {
    if (set.length > 1 && depth < 24) {
      // A heading centred over columns ("Mass Times" over a grid of days): read it first.
      const over = headingAcross(set, h);
      if (over) return [...rows(over, h), ...cut(set.filter((p) => !over.includes(p)), depth + 1)];
      // Columns first (a gutter: justified columns can sit a sixth of a line apart; gaps between words are covered by the lines above and below), then sections (a gap taller than a line).
      const cols = splitAlong(set, 'x', h * 0.15);
      if (cols.length > 1 && !isTable(cols, set)) return cols.flatMap((c) => cut(c, depth + 1));
      const bands = splitAlong(set, 'y', h * 0.9);
      if (bands.length > 1) return bands.flatMap((b) => cut(b, depth + 1));
    }
    return rows(set, h);
  };
  return cut(usable, 0);
}
