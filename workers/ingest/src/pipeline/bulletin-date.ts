/**
 * Reads the date printed inside a bulletin, so we never trust a file name alone: a parish that
 * re-uploads last month's PDF under this week's name is caught here.
 */

// English, French, Portuguese, Spanish, Italian and Polish (Toronto parishes publish in all of them).
// Keys are lower-case without accents; Polish months appear in several grammatical forms.
const MONTH_NAMES: [number, string[]][] = [
  [1, ['jan', 'january', 'janvier', 'janeiro', 'enero', 'gennaio', 'stycznia', 'styczen']],
  [2, ['feb', 'february', 'fevrier', 'fev', 'fevereiro', 'febrero', 'febbraio', 'lutego', 'luty']],
  [3, ['mar', 'march', 'mars', 'marco', 'marzo', 'marca', 'marzec']],
  [4, ['apr', 'april', 'avril', 'abril', 'aprile', 'kwietnia', 'kwiecien']],
  [5, ['may', 'mai', 'maio', 'mayo', 'maggio', 'maja', 'maj']],
  [6, ['jun', 'june', 'juin', 'junho', 'junio', 'giugno', 'czerwca', 'czerwiec']],
  [7, ['jul', 'july', 'juillet', 'julho', 'julio', 'luglio', 'lipca', 'lipiec']],
  [8, ['aug', 'august', 'aout', 'agosto', 'sierpnia', 'sierpien']],
  [9, ['sep', 'sept', 'september', 'septembre', 'setembro', 'septiembre', 'settembre', 'wrzesnia', 'wrzesien']],
  [10, ['oct', 'october', 'octobre', 'outubro', 'octubre', 'ottobre', 'pazdziernika', 'pazdziernik']],
  [11, ['nov', 'november', 'novembre', 'novembro', 'noviembre', 'listopada', 'listopad']],
  [12, ['dec', 'december', 'decembre', 'dezembro', 'diciembre', 'dicembre', 'grudnia', 'grudzien']],
];
const MONTHS: Record<string, number> = Object.fromEntries(MONTH_NAMES.flatMap(([n, names]) => names.map((w) => [w, n])));
// Longest first, so "september" wins over "sep".
const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');

/** Lower-case and strip accents ("août" → "aout", "października" → "pazdziernika"). */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').toLowerCase();
}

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
  const folded = fold(text);
  const month = `(${MONTH_RE})\\.?`;
  // "October 18, 2026", "Oct. 18th"
  for (const m of folded.matchAll(new RegExp(`\\b${month}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d\\d))?\\b`, 'g'))) {
    add(MONTHS[m[1]!]!, Number(m[2]), m[3] ? Number(m[3]) : null);
  }
  // "18 October 2026", "18-octobre2026", "18 de outubro de 2026", "18. października 2026"
  for (const m of folded.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|er|\\.)?[\\s-]*(?:de[\\s-]+)?${month}(?:[\\s,-]*(?:de[\\s-]+)?(20\\d\\d))?\\b`, 'g'))) {
    add(MONTHS[m[2]!]!, Number(m[1]), m[3] ? Number(m[3]) : null);
  }
  // ISO dates: "2026-10-18"
  for (const m of folded.matchAll(/\b(20\d\d)-(\d{2})-(\d{2})\b/g)) add(Number(m[2]), Number(m[3]), Number(m[1]));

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
