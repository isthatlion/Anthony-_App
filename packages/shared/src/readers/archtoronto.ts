/**
 * Reader for the Archdiocese of Toronto's "Find a Parish" directory
 * (https://www.archtoronto.org/en/contact-us/find-a-parish/?page=N).
 *
 * The directory is a paginated list. Each parish has a details panel (website, phone, email,
 * region/zone) and a "Masstimes" panel listing weekly Mass times under day headings. It lists
 * Mass only; confession and adoration times live in parish bulletins.
 *
 * Pure functions (HTML/text in, data out) so they can be tested against real samples; fetching
 * politely and saving to the database happen in workers/ingest.
 */
import type { ServiceType } from '../types';
import { LANGUAGE_CODES } from './languages';

export const ARCHTORONTO = {
  id: 'archtoronto',
  label: 'Archdiocese of Toronto directory',
  hosts: ['www.archtoronto.org', 'archtoronto.org'],
  pageUrl: (page: number) => `https://www.archtoronto.org/en/contact-us/find-a-parish/?page=${page}`,
  entryUrl: (name: string) => `https://www.archtoronto.org/en/contact-us/find-a-parish/?parish=${encodeURIComponent(name)}`,
};

export interface DirectoryEntry {
  /** Stable id within the directory, e.g. 'archtoronto:00200000006'. */
  ref: string;
  name: string;
  city: string;
  addressLine: string;
  postalCode: string | null;
  lat: number;
  lng: number;
  website: string | null;
  phone: string | null;
  email: string | null;
  region: string | null;
  zone: string | null;
  kind: 'parish' | 'mission' | 'community';
  massTimesText: string;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&#39;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ' };

function decode(s: string): string {
  return s
    .replace(/&(amp|#39|quot|lt|gt|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)));
}

function clean(html: string): string {
  return decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function validUrl(u: string | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.host.includes('.') ? u.replace(/\/$/, '') : null;
  } catch {
    return null;
  }
}

/** Number of parish listings on a page; 0 means past the last page. */
export function countListings(html: string): number {
  return (html.match(/class="placemass-search-results-placename"/g) ?? []).length;
}

/** Parses every parish on one directory page. */
export function parseDirectoryPage(html: string): DirectoryEntry[] {
  const out: DirectoryEntry[] = [];
  const listing =
    /<a href="#" class="placemass-search-results-placename"[^>]*data-target="#pdp-(\d+)">([\s\S]*?)<\/a>\s*<p class="placemass-search-results-address">([\s\S]*?)<\/p>\s*<a href="https:\/\/maps\.google\.com\/\?q=([-\d.]+),([-\d.]+)"/g;
  for (const m of html.matchAll(listing)) {
    const [, pid, rawName, rawAddress, lat, lng] = m as unknown as [string, string, string, string, string, string];
    const full = clean(rawName);
    const [street = '', cityLine = ''] = rawAddress.split(/<br\s*\/?>/i).map(clean);
    const cm = /^(.*?),\s*([A-Z]\d[A-Z])\s?(\d[A-Z]\d)?\s*$/.exec(cityLine);
    const city = (cm ? cm[1]! : cityLine.replace(/,\s*$/, '')).trim();
    const postalCode = cm && cm[3] ? `${cm[2]} ${cm[3]}` : null;
    const name = full.endsWith(`, ${city}`) ? full.slice(0, -(city.length + 2)) : full.replace(/,\s*[^,]+$/, '');

    const d = html.indexOf(`id="pdp-${pid}"`);
    const details = d >= 0 ? html.slice(d, d + 12000) : '';
    const website = /href="([^"]+)"[^>]*class="placemass-search-popup-website-url/.exec(details)?.[1];
    const tel = /href="tel:([^"]+)"/.exec(details)?.[1] ?? null;
    const email = /href="mailto:([^"]+)"/.exec(details)?.[1] ?? null;
    const rz = /<strong>Region:<\/strong>\s*([^<-]+?)\s*-\s*<strong>Zone:<\/strong>\s*([^<]+?)\s*<\/div>/.exec(details);

    const t = html.indexOf(`id="mtp-${pid}"`);
    let massTimesText = '';
    if (t >= 0) {
      let body = html.slice(t, t + 12000);
      body = body.slice(Math.max(0, body.indexOf('modal-body')));
      const footer = body.indexOf('modal-footer');
      body = footer >= 0 ? body.slice(0, footer) : body.slice(0, 6000);
      massTimesText = body
        .replace(/<(br|\/div|\/p|\/li)[^>]*>/gi, '\n')
        .split('\n')
        .map(clean)
        .filter((l) => l && !l.startsWith('modal-body') && l !== '"' && l !== '>' && !l.startsWith('<'))
        .join('\n');
    }

    const lower = full.toLowerCase();
    out.push({
      ref: `${ARCHTORONTO.id}:${pid}`,
      name,
      city,
      addressLine: street,
      postalCode,
      lat: Number(lat),
      lng: Number(lng),
      website: validUrl(website),
      phone: tel && tel.length === 10 ? `${tel.slice(0, 3)}-${tel.slice(3, 6)}-${tel.slice(6)}` : tel,
      email,
      region: rz?.[1]?.trim() ?? null,
      zone: rz?.[2]?.trim() ?? null,
      kind: lower.includes('community') || lower.includes('chaplaincy') || street.toLowerCase().startsWith('c/o')
        ? 'community'
        : lower.includes('mission') ? 'mission' : 'parish',
      massTimesText,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Mass-time text → services

export interface DirectoryService {
  type: ServiceType;
  /** null for untimed entries such as "Confessions 30 minutes before each Mass". */
  rrule: string | null;
  startLocal: string | null;
  durationMin: number;
  language: string | null;
  notes: string | null;
  isVigil: boolean;
}

const DAYS: Record<string, string> = {
  monday: 'MO', tuesday: 'TU', wednesday: 'WE', thursday: 'TH', friday: 'FR', saturday: 'SA', sunday: 'SU',
};
const ORDINALS: Record<string, string> = { first: '1', second: '2', third: '3', fourth: '4', fifth: '5', last: '-1' };
const DAY_ORDER = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

type Heading = { kind: 'weekly'; day: string; vigil: boolean } | { kind: 'monthly'; byday: string };

function parseHeading(line: string): Heading | null {
  const l = line.toLowerCase().trim();
  if (l === 'saturday vigil') return { kind: 'weekly', day: 'SA', vigil: true };
  if (DAYS[l]) return { kind: 'weekly', day: DAYS[l]!, vigil: false };
  const m = /^(first|second|third|fourth|fifth|last)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/.exec(l);
  if (m) return { kind: 'monthly', byday: `${ORDINALS[m[1]!]}${DAYS[m[2]!]}` };
  return null;
}

function to24h(h: number, m: number, ampm: string): string {
  const hh = (h % 12) + (ampm.toUpperCase() === 'PM' ? 12 : 0);
  return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface RawTime {
  heading: Heading;
  start: string;
  language: string | null;
  notes: string[];
}

/**
 * Turns the directory's Mass-time text into services. Times that repeat on several days with
 * the same language and notes become one weekly rule (e.g. Mon–Fri 8:15 AM).
 */
export function parseMassTimes(text: string): DirectoryService[] {
  const raw: RawTime[] = [];
  const untimed: string[] = [];
  let heading: Heading | null = null;

  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const h = parseHeading(line);
    if (h) {
      heading = h;
      continue;
    }
    const tm = /^(\d{1,2}):(\d{2})\s*(AM|PM)\b\s*(?:\((.*)\))?\s*$/i.exec(line);
    if (tm && heading) {
      const label = (tm[4] ?? '').trim();
      const language = LANGUAGE_CODES[label] ?? null;
      raw.push({
        heading,
        start: to24h(Number(tm[1]), Number(tm[2]), tm[3]!),
        language: language ?? (label ? null : 'en'),
        notes: language || !label ? [] : [label],
      });
      continue;
    }
    const note = /^\((.*)\)$/.exec(line)?.[1]?.trim().replace(/\s+\)$/, ')');
    if (note) {
      if (/confession/i.test(note) && !/^\d/.test(note)) {
        if (!untimed.includes(note)) untimed.push(note);
      } else if (raw.length) {
        raw[raw.length - 1]!.notes.push(note.replace(/\s+$/, ''));
      }
    }
  }

  // Group identical weekly times across days.
  const groups = new Map<string, { days: Set<string>; t: RawTime }>();
  const out: DirectoryService[] = [];
  for (const t of raw) {
    if (t.heading.kind === 'monthly') {
      out.push({
        type: 'MASS', rrule: `FREQ=MONTHLY;BYDAY=${t.heading.byday}`, startLocal: t.start, durationMin: 60,
        language: t.language, notes: t.notes.join(' ') || null, isVigil: false,
      });
      continue;
    }
    const key = JSON.stringify([t.start, t.language, t.notes, t.heading.vigil]);
    const g = groups.get(key) ?? { days: new Set<string>(), t };
    g.days.add(t.heading.day);
    groups.set(key, g);
  }
  for (const { days, t } of groups.values()) {
    const sorted = DAY_ORDER.filter((d) => days.has(d));
    const weekend = t.heading.kind === 'weekly' && (t.heading.vigil || sorted.includes('SU'));
    out.push({
      type: 'MASS',
      rrule: `FREQ=WEEKLY;BYDAY=${sorted.join(',')}`,
      startLocal: t.start,
      durationMin: weekend ? 60 : 30,
      language: t.language,
      notes: t.notes.join(' ') || null,
      isVigil: t.heading.kind === 'weekly' && t.heading.vigil,
    });
  }
  for (const note of untimed) {
    out.push({ type: 'CONFESSION', rrule: null, startLocal: null, durationMin: 30, language: null, notes: note, isVigil: false });
  }
  return out.sort((a, b) => (a.rrule ?? '~').localeCompare(b.rrule ?? '~') || (a.startLocal ?? '').localeCompare(b.startLocal ?? ''));
}

/** Languages mentioned in the Mass times, English first. */
export function languagesOf(services: DirectoryService[]): string[] {
  const set = new Set(services.map((s) => s.language).filter((l): l is string => !!l));
  return [...set].sort((a, b) => (a === 'en' ? -1 : b === 'en' ? 1 : a.localeCompare(b)));
}
