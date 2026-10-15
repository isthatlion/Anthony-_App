/**
 * Offline place lookup for "Search by postal code or area".
 *
 * Uses Canada's forward sortation areas (the first three characters of a postal code,
 * e.g. M5B) with a representative coordinate and neighbourhood names. It runs entirely
 * on the device: nothing typed is sent anywhere, and it works without location
 * permission (which Android's built-in geocoder requires).
 *
 * Data: GeoNames (https://www.geonames.org), CC BY 4.0. Attribution is shown in the app.
 */
import data from './data/ca-fsa.json';

export interface Place {
  /** What to show: "M5B 1X5", "Riverdale, East Toronto", "Mississauga". */
  label: string;
  lat: number;
  lng: number;
  /** Forward sortation areas this result covers. */
  fsas: string[];
  province: string;
}

type Row = [fsa: string, place: string, province: string, lat: number, lng: number];
const ROWS = data.rows as Row[];
const BY_FSA = new Map(ROWS.map((r) => [r[0], r]));

export const PLACES_ATTRIBUTION = 'Postal area data © GeoNames (geonames.org), CC BY 4.0';

/** Canadian FSAs never use D, F, I, O, Q, U, and never start with W or Z. */
const FSA_RE = /^([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z])(?:[ -]?(\d[ABCEGHJ-NPRSTV-Z]\d))?$/;

/** `m5b1x5` → `{ fsa: 'M5B', full: 'M5B 1X5' }`; `M5B` → `{ fsa: 'M5B', full: null }`. */
export function parsePostal(q: string): { fsa: string; full: string | null } | null {
  const m = FSA_RE.exec(q.trim().toUpperCase());
  if (!m) return null;
  return { fsa: m[1]!, full: m[2] ? `${m[1]} ${m[2]}` : null };
}

/** Looks like a postal code but is incomplete or malformed (e.g. "M5B 1X"). */
export function looksLikePostal(q: string): boolean {
  return /^[A-Za-z]\d[A-Za-z]/.test(q.trim()) && parsePostal(q) === null;
}

export function lookupPostal(q: string): Place | null {
  const p = parsePostal(q);
  if (!p) return null;
  const row = BY_FSA.get(p.fsa);
  if (!row) return null;
  return { label: p.full ?? p.fsa, lat: row[3], lng: row[4], fsas: [p.fsa], province: row[2] };
}

function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** "East Toronto (The Danforth West / Riverdale)" → ["East Toronto", "The Danforth West", "Riverdale"]. */
function namesOf(place: string): { area: string; names: string[] } {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(place);
  const area = (m ? m[1]! : place).trim();
  const parts = m ? m[2]!.split('/').map((s) => s.trim()).filter(Boolean) : [];
  return { area, names: [area, ...parts] };
}

interface Indexed {
  row: Row;
  area: string;
  names: { raw: string; norm: string; words: string[] }[];
}

const INDEX: Indexed[] = ROWS.map((row) => {
  const { area, names } = namesOf(row[1]);
  return {
    row,
    area,
    names: names.map((raw) => ({ raw, norm: norm(raw), words: norm(raw).split(' ') })),
  };
});

/**
 * Neighbourhood / town search, best first. Results covering several postal areas
 * (e.g. "Mississauga") are merged, with the average of their coordinates.
 */
export function searchPlaces(
  q: string,
  opts: { limit?: number; preferProvince?: string; near?: { lat: number; lng: number } } = {},
): Place[] {
  const { limit = 6, preferProvince = 'ON', near } = opts;
  const query = norm(q);
  if (query.length < 3) return [];
  const qWords = query.split(' ');

  const groups = new Map<string, { label: string; score: number; rows: Row[] }>();
  for (const item of INDEX) {
    for (const n of item.names) {
      let score = 0;
      if (n.norm === query) score = 100;
      else if (n.norm.startsWith(query)) score = 80;
      else if (qWords.every((w) => n.words.some((nw) => nw.startsWith(w)))) score = 60;
      if (!score) continue;
      if (item.row[2] === preferProvince) score += 10;
      const label = n.raw === item.area ? item.area : `${n.raw}, ${item.area}`;
      const key = `${label}|${item.row[2]}`;
      const g = groups.get(key) ?? { label, score, rows: [] };
      g.score = Math.max(g.score, score);
      if (!g.rows.includes(item.row)) g.rows.push(item.row);
      groups.set(key, g);
    }
  }

  const places = [...groups.values()].map((g) => ({
    score: g.score,
    place: {
      label: g.label,
      lat: Math.round((g.rows.reduce((s, r) => s + r[3], 0) / g.rows.length) * 1e4) / 1e4,
      lng: Math.round((g.rows.reduce((s, r) => s + r[4], 0) / g.rows.length) * 1e4) / 1e4,
      fsas: g.rows.map((r) => r[0]).sort(),
      province: g.rows[0]![2],
    },
  }));
  // Rough squared distance is enough for ordering ties.
  const dist = (p: Place) => (near ? (p.lat - near.lat) ** 2 + ((p.lng - near.lng) * 0.72) ** 2 : 0);
  return places
    .sort(
      (a, b) =>
        b.score - a.score ||
        dist(a.place) - dist(b.place) ||
        b.place.fsas.length - a.place.fsas.length ||
        a.place.label.localeCompare(b.place.label),
    )
    .slice(0, limit)
    .map((x) => x.place);
}
