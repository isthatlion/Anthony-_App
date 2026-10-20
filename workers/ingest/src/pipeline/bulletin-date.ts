/**
 * Reads the date printed inside a bulletin, so we never trust a file name alone: a parish that
 * re-uploads last month's PDF under this week's name is caught here.
 */

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};

function iso(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null; // e.g. February 31
  return dt.toISOString().slice(0, 10);
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

export interface BulletinDate {
  /** The bulletin's own date (the Sunday it is for), or null if none could be read. */
  date: string | null;
  /** True when the printed date matches the Sunday we were looking for (within the week). */
  confirmed: boolean;
}

/**
 * Finds dates like "October 18, 2026", "Oct. 18", "18 October 2026" and picks the one closest to
 * the expected Sunday. Dates without a year take the year that puts them nearest that Sunday.
 */
export function readBulletinDate(text: string, sunday: string): BulletinDate {
  const year = Number(sunday.slice(0, 4));
  const found: { date: string; withYear: boolean }[] = [];
  const month = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
  for (const m of text.matchAll(new RegExp(`\\b${month}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d\\d))?\\b`, 'gi'))) {
    add(MONTHS[m[1]!.toLowerCase()]!, Number(m[2]), m[3] ? Number(m[3]) : null);
  }
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${month}(?:,?\\s+(20\\d\\d))?\\b`, 'gi'))) {
    add(MONTHS[m[2]!.toLowerCase()]!, Number(m[1]), m[3] ? Number(m[3]) : null);
  }

  function add(mo: number, d: number, y: number | null) {
    if (y) {
      const date = iso(y, mo, d);
      if (date) found.push({ date, withYear: true });
      return;
    }
    // No year printed: pick the year (this, last or next) closest to the Sunday we expect.
    const options = [year - 1, year, year + 1].map((yy) => iso(yy, mo, d)).filter((x): x is string => !!x);
    const best = options.sort((a, b) => Math.abs(dayDiff(a, sunday)) - Math.abs(dayDiff(b, sunday)))[0];
    if (best) found.push({ date: best, withYear: false });
  }

  if (!found.length) return { date: null, confirmed: false };
  // The Sunday itself, printed with its year, is the strongest sign; otherwise the closest date.
  const exact = found.find((f) => f.date === sunday);
  if (exact) return { date: sunday, confirmed: true };
  const closest = [...found].sort(
    (a, b) => Math.abs(dayDiff(a.date, sunday)) - Math.abs(dayDiff(b.date, sunday)) || Number(b.withYear) - Number(a.withYear),
  )[0]!;
  const gap = Math.abs(dayDiff(closest.date, sunday));
  // Bulletins print the week's dates (Mon–Sat after the Sunday, or the Saturday vigil before it).
  return { date: gap <= 7 ? sunday : closest.date, confirmed: gap <= 7 };
}
