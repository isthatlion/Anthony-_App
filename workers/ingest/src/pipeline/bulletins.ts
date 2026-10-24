/**
 * Finds a parish's newest bulletin from its address pattern, downloads it, and works out whether
 * it's new (content fingerprint), what format it is, and the date printed inside it.
 */
import { createHash } from 'node:crypto';
import { bulletinCandidates, fillPattern } from '@parish/shared/sources';
import { readPdf, type Box } from '@parish/reader/pdf';
import { extractText, getDocumentProxy } from 'unpdf';
import type { PoliteFetcher } from '../fetcher.js';
import { readBulletinDate } from './bulletin-date.js';

export interface Known {
  url: string | null;
  etag: string | null;
  lastModified: string | null;
  hash: string | null;
}

export interface Found {
  url: string;
  sunday: string;
  /** True when the server said "not modified" or the file's fingerprint matches the last one. */
  unchanged: boolean;
  hash: string | null;
  format: 'pdf' | 'pdf_scanned';
  bytes: number | null;
  pages: number | null;
  textChars: number | null;
  bulletinDate: string | null;
  dateConfirmed: boolean;
  etag: string | null;
  lastModified: string | null;
  /** Plain text of the bulletin; null when unchanged. */
  text: string | null;
  /** The bulletin's lines page by page, for the schedule reader; absent when unchanged or scanned. */
  lines?: string[][] | null;
  /** Where each line sits on its page, and the file itself (kept for review when needed). */
  boxes?: Box[][] | null;
  file?: Uint8Array | null;
}

/** Below this many characters of text per page, a PDF is treated as a scan (images of pages). */
const SCANNED_CHARS_PER_PAGE = 200;
const MAX_BYTES = 40 * 1024 * 1024;

/** The Sundays to try, newest first: next Sunday (posted early), this Sunday, then two before. */
export function sundaysToTry(pattern: string, today: string): { url: string; sunday: string }[] {
  const list = bulletinCandidates(pattern, today).map((c) => ({ url: c.url, sunday: c.sunday }));
  const oldest = list[list.length - 1]!.sunday;
  const older = new Date(Date.parse(oldest) - 7 * 86_400_000).toISOString().slice(0, 10);
  list.push({ url: fillPattern(pattern, older), sunday: older });
  return list;
}

async function analyse(
  url: string,
  sunday: string,
  body: Uint8Array,
  etag: string | null,
  lastModified: string | null,
  known: Known,
  alsoAccept: string[] = [],
): Promise<Found> {
  const hash = createHash('sha256').update(body).digest('hex');
  if (hash === known.hash) {
    return { url, sunday, unchanged: true, hash, format: 'pdf', bytes: body.byteLength, pages: null, textChars: null,
      bulletinDate: null, dateConfirmed: true, etag, lastModified, text: null };
  }
  let text = '';
  let pages = 0;
  try {
    const pdf = await getDocumentProxy(new Uint8Array(body));
    const out = await extractText(pdf, { mergePages: true });
    text = out.text;
    pages = out.totalPages;
  } catch {
    // Unreadable PDF: keep it as a scan; phase 2 can still read it as images.
  }
  const scanned = !pages || text.replace(/\s+/g, '').length / pages < SCANNED_CHARS_PER_PAGE;
  let date = scanned ? { date: null as string | null, confirmed: false } : readBulletinDate(text, sunday);
  let forSunday = sunday;
  // From a listing we don't know the Sunday in advance: accept this week's or next week's.
  for (const other of alsoAccept) {
    if (date.confirmed || scanned) break;
    const d = readBulletinDate(text, other);
    if (d.confirmed) {
      date = d;
      forSunday = other;
    }
  }
  let lines: string[][] | null = null;
  let boxes: Box[][] | null = null;
  if (!scanned) {
    try {
      const read = await readPdf(new Uint8Array(body));
      lines = read.pages;
      boxes = read.boxes;
    } catch {
      lines = null;
    }
  }
  return {
    lines, boxes, file: body,
    url, sunday: forSunday, unchanged: false, hash, format: scanned ? 'pdf_scanned' : 'pdf',
    bytes: body.byteLength, pages: pages || null, textChars: text.length, bulletinDate: date.date,
    dateConfirmed: date.confirmed, etag, lastModified, text,
  };
}

function headersOf(r: { headers: Headers | null }) {
  return {
    etag: r.headers?.get('etag') ?? null,
    lastModified: r.headers?.get('last-modified') ? new Date(r.headers.get('last-modified')!).toISOString() : null,
  };
}

/** Tries the dated address for recent Sundays, newest first. */
export async function findByPattern(
  fetcher: PoliteFetcher,
  pattern: string,
  today: string,
  known: Known,
): Promise<{ found: Found | null; tried: string[] }> {
  const tried: string[] = [];
  for (const c of sundaysToTry(pattern, today)) {
    tried.push(c.url);
    const conditional: Record<string, string> = {};
    if (known.url === c.url && known.etag) conditional['If-None-Match'] = known.etag;
    if (known.url === c.url && known.lastModified) conditional['If-Modified-Since'] = new Date(known.lastModified).toUTCString();
    const r = await fetcher.request(c.url, { headers: conditional, accept: 'application/pdf' });
    const { etag, lastModified } = headersOf(r);
    if (r.status === 304) {
      return {
        found: { url: c.url, sunday: c.sunday, unchanged: true, hash: known.hash, format: 'pdf', bytes: null, pages: null, textChars: null,
          bulletinDate: null, dateConfirmed: true, etag: etag ?? known.etag, lastModified: lastModified ?? known.lastModified, text: null },
        tried,
      };
    }
    const type = r.headers?.get('content-type') ?? '';
    if (r.status !== 200 || !r.body || !type.includes('pdf') || r.body.byteLength > MAX_BYTES) continue;
    return { found: await analyse(c.url, c.sunday, r.body, etag, lastModified, known), tried };
  }
  return { found: null, tried };
}

/** The Sundays a bulletin found on a listing page might be for: last Sunday, then next Sunday. */
export function recentSundays(today: string): string[] {
  const d = new Date(`${today}T00:00:00Z`);
  const last = new Date(d.getTime() - d.getUTCDay() * 86_400_000).toISOString().slice(0, 10);
  const next = new Date(Date.parse(last) + 7 * 86_400_000).toISOString().slice(0, 10);
  return [last, next];
}

/**
 * Reads a bulletin listing page and returns the newest bulletin on it, judged by the date printed
 * inside (file names vary: "28th-sunday-in-ordinary-time-year-a.pdf"). Checks up to 3 links.
 */
export async function findByListing(
  fetcher: PoliteFetcher,
  page: string,
  isBulletinLink: (href: string) => boolean,
  today: string,
  known: Known,
): Promise<{ found: Found | null; tried: string[]; links: number }> {
  const r = await fetcher.request(page, { accept: 'text/html' });
  if (r.status !== 200 || !r.body) return { found: null, tried: [page], links: 0 };
  const html = new TextDecoder().decode(r.body);
  const links = [
    ...new Set(
      [...html.matchAll(/href="([^"]+)"/gi)]
        .map((m) => m[1]!.replace(/&amp;/g, '&'))
        .filter(isBulletinLink)
        .map((h) => new URL(h, r.url).toString()),
    ),
  ].slice(0, 3);
  const [last, next] = recentSundays(today) as [string, string];
  const tried = [page];
  let best: Found | null = null;
  for (const url of links) {
    tried.push(url);
    if (known.url === url && known.hash) {
      // Same file as last time: a conditional request avoids downloading it again.
      const c = await fetcher.request(url, {
        headers: { ...(known.etag ? { 'If-None-Match': known.etag } : {}) },
        accept: 'application/pdf',
      });
      if (c.status === 304) {
        return { found: { url, sunday: last, unchanged: true, hash: known.hash, format: 'pdf', bytes: null, pages: null, textChars: null,
          bulletinDate: null, dateConfirmed: true, etag: known.etag, lastModified: known.lastModified, text: null }, tried, links: links.length };
      }
      if (c.status !== 200 || !c.body) continue;
      const f = await analyse(url, last, c.body, headersOf(c).etag, headersOf(c).lastModified, known, [next]);
      if (f.unchanged || f.dateConfirmed) return { found: f, tried, links: links.length };
      best ??= f;
      continue;
    }
    const d = await fetcher.request(url, { accept: 'application/pdf' });
    if (d.status !== 200 || !d.body || !(d.headers?.get('content-type') ?? '').includes('pdf') || d.body.byteLength > MAX_BYTES) continue;
    const f = await analyse(url, last, d.body, headersOf(d).etag, headersOf(d).lastModified, known, [next]);
    if (f.unchanged || f.dateConfirmed) return { found: f, tried, links: links.length };
    best ??= f; // newest-looking file, but its date didn't match: report it rather than nothing
  }
  return { found: best, tried, links: links.length };
}
