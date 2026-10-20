/**
 * Weekly link check for a stored source: does it still answer, where does it lead, and is it
 * still this parish's page? Simple cases fix themselves (http→https, a permanent redirect within
 * the same site); everything else is flagged for an admin.
 */
import { siteKey, type FetchResult, type PoliteFetcher } from '../fetcher.js';

export interface ParishFacts {
  name: string;
  phone: string | null;
  address_line: string;
  city: string;
}

export type Health = 'ok' | 'fixed' | 'broken' | 'moved' | 'not_parish';

export interface LinkCheck {
  health: Health;
  status: number;
  finalUrl: string;
  /** Set when health is 'fixed': the URL to store instead. */
  fixedUrl: string | null;
  note: string | null;
}

const GENERIC = new Set([
  'st', 'ste', 'saint', 'saints', 'sts', 'the', 'of', 'and', 'parish', 'church', 'catholic', 'roman', 'our', 'lady',
  'holy', 'blessed', 'mission', 'chapel', 'community', 'shrine', 'basilica', 'cathedral', 'centre', 'center', 'toronto',
]);

function words(s: string): string[] {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
}

/**
 * Whether a page is about this parish. Its phone number or street address is enough on its own;
 * its name only counts together with its city, because names repeat ("St. Mary's" in Toronto and
 * in Barrie).
 */
export function pageMatchesParish(text: string, parish: ParishFacts): boolean {
  const page = ` ${words(text).join(' ')} `;
  const digits = (parish.phone ?? '').replace(/\D/g, '').slice(-7);
  if (digits.length === 7 && text.replace(/\D/g, '').includes(digits)) return true;
  const [num, ...street] = words(parish.address_line);
  if (num && /^\d+$/.test(num) && street[0] && page.includes(` ${num} ${street[0]} `)) return true;
  const distinctive = words(parish.name).filter((w) => w.length > 2 && !GENERIC.has(w));
  const nameMatches = distinctive.length > 0 && distinctive.every((w) => page.includes(` ${w} `));
  const cityMatches = page.includes(` ${words(parish.city).join(' ')} `);
  return nameMatches && cityMatches;
}

function sameSite(a: string, b: string): boolean {
  return siteKey(new URL(a).host) === siteKey(new URL(b).host);
}

const PERMANENT = new Set([301, 308]);

function textOf(r: FetchResult): string {
  return r.body ? new TextDecoder().decode(r.body) : '';
}

export async function checkLink(
  fetcher: PoliteFetcher,
  url: string,
  parish: ParishFacts,
  opts: { mustMatchParish: boolean },
): Promise<LinkCheck> {
  // Prefer https: if an http:// link also works over https, store that instead.
  let r = await fetcher.request(url, { accept: 'text/html' });
  let tried = url;
  if (url.startsWith('http://')) {
    const secure = await fetcher.request(url.replace(/^http:/, 'https:'), { accept: 'text/html' });
    if (secure.status >= 200 && secure.status < 300) {
      r = secure;
      tried = url.replace(/^http:/, 'https:');
    }
  }
  if (r.error) return { health: 'broken', status: 0, finalUrl: r.url, fixedUrl: null, note: r.error };
  if (r.status === 404 || r.status === 410) return { health: 'broken', status: r.status, finalUrl: r.url, fixedUrl: null, note: 'The page no longer exists (404).' };
  if (r.status >= 400) return { health: 'broken', status: r.status, finalUrl: r.url, fixedUrl: null, note: `The site answered with an error (${r.status}).` };

  let fixedUrl: string | null = tried !== url ? tried : null;
  if (r.hops.length) {
    if (!sameSite(url, r.url)) {
      return { health: 'moved', status: r.status, finalUrl: r.url, fixedUrl: null, note: `Now goes to a different site: ${new URL(r.url).host}.` };
    }
    // Every hop permanent and within the same site: safe to remember the new address.
    if (r.hops.every((h) => PERMANENT.has(h.status))) fixedUrl = r.url;
  }

  const type = r.headers?.get('content-type') ?? '';
  if (opts.mustMatchParish && type.includes('html') && !pageMatchesParish(textOf(r), parish)) {
    return { health: 'not_parish', status: r.status, finalUrl: r.url, fixedUrl: null, note: 'The page no longer mentions this parish (name, phone or address).' };
  }
  return { health: fixedUrl ? 'fixed' : 'ok', status: r.status, finalUrl: r.url, fixedUrl, note: fixedUrl ? `Updated to ${fixedUrl}` : null };
}
