/**
 * Platform adapters. Many parishes use the same website or bulletin platform; an adapter knows
 * where that platform keeps bulletins, so one fix helps every parish on it.
 *
 * To add one: write an object like `archtoronto` below (how to recognise the platform from a
 * URL, and where its bulletins live), add it to ADAPTERS, and run `npm run pipeline -- --dry`
 * to see which parishes it picks up. See README → "Adding a platform adapter".
 */

export interface SourceRow {
  id: string;
  kind: string;
  url: string | null;
  url_pattern: string | null;
}

export interface Adapter {
  id: string;
  label: string;
  /** True when this URL is on the platform. */
  matches(url: string): boolean;
  /**
   * The bulletin address pattern for a parish on this platform ({YYYY} {MM} {DD} = the Sunday),
   * from its stored sources or its website. Null when the adapter can't tell.
   */
  bulletinPattern(sources: SourceRow[], website: string | null): string | null;
  /** Pages that list bulletins (newest first), tried when the dated address finds nothing. */
  listingPages(sources: SourceRow[], website: string | null): string[];
  /** Which links on a listing page are bulletins. */
  isBulletinLink(href: string): boolean;
}

function host(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

/** The Archdiocese of Toronto's parish websites: {parish}.archtoronto.org, bulletins as dated PDFs. */
export const archtoronto: Adapter = {
  id: 'archtoronto',
  label: 'Archdiocese of Toronto parish sites',
  matches: (url) => /(^|\.)archtoronto\.org$/.test(host(url) ?? '') && host(url) !== 'www.archtoronto.org',
  bulletinPattern(sources, website) {
    const stored = sources.find((s) => s.kind === 'bulletin_pdf' && s.url_pattern && this.matches(s.url_pattern));
    if (stored) return stored.url_pattern;
    const site = website && this.matches(website) ? host(website) : null;
    return site ? `https://${site}/siteassets/bulletins/{YYYY}_{MM}_{DD}.pdf` : null;
  },
  // Every parish site has a bulletin page; many name files by the Sunday's title instead of its date
  // ("28th-sunday-in-ordinary-time-year-a.pdf"), so the page is the reliable way in.
  listingPages(sources, website) {
    const stored = sources.filter((s) => s.kind === 'bulletin_listing' && s.url && this.matches(s.url)).map((s) => s.url!);
    const site = website && this.matches(website) ? host(website) : null;
    return [...new Set([...stored, ...(site ? [`https://${site}/en/bulletin/`] : [])])];
  },
  isBulletinLink: (href) => /\/siteassets\/bulletins\/[^?#]+\.pdf$/i.test(href),
};

/** Any parish with a stored dated-bulletin pattern, on any platform. */
export const storedPattern: Adapter = {
  id: 'pattern',
  label: 'Stored bulletin address pattern',
  matches: () => true,
  bulletinPattern: (sources) => sources.find((s) => s.kind === 'bulletin_pdf' && s.url_pattern)?.url_pattern ?? null,
  listingPages: (sources) => sources.filter((s) => s.kind === 'bulletin_listing' && s.url).map((s) => s.url!),
  isBulletinLink: (href) => /\.pdf($|\?)/i.test(href) && /bulletin|sunday|weekly/i.test(href),
};

/** Most specific first; `storedPattern` is the fallback. */
export const ADAPTERS: Adapter[] = [archtoronto, storedPattern];

/** The adapter for a parish: the first whose platform matches its bulletin source or website. */
export function adapterFor(
  sources: SourceRow[],
  website: string | null,
): { adapter: Adapter; pattern: string | null; listings: string[] } | null {
  for (const adapter of ADAPTERS) {
    const relevant = adapter === storedPattern || [website, ...sources.map((s) => s.url ?? s.url_pattern)].some((u) => u && adapter.matches(u));
    if (!relevant) continue;
    const pattern = adapter.bulletinPattern(sources, website);
    const listings = adapter.listingPages(sources, website);
    if (pattern || listings.length) return { adapter, pattern, listings };
  }
  return null;
}

/** Which platform a URL is on (for counting how common each platform is). */
export function platformOf(url: string | null): string | null {
  if (!url) return null;
  return ADAPTERS.find((a) => a !== storedPattern && a.matches(url))?.id ?? null;
}
