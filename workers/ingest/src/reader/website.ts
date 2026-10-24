/**
 * Reading a parish's "Mass times" web page, for parishes whose bulletin can't be read (scanned,
 * no schedule in it, none posted, or none known). Same reader and memory as bulletins
 * (source 'website'), but its differences always go to a person: parish web pages are often
 * left out of date.
 *
 * Which page: a schedule page we already know (parish_source 'website_schedule'); else, on the
 * Archdiocese of Toronto's parish sites, the standard "Parish information" page, which lists the
 * Mass schedule; else the first "Mass times"-type link on the parish's home page (remembered
 * for next time); else the home page itself.
 */
import { htmlLines } from '@parish/reader';
import type { Sql } from '../db.js';
import type { PoliteFetcher } from '../fetcher.js';
import { rememberReading, type ParishForReading, type ReadingResult } from './memory.js';

const SCHEDULE_LINK = /mass\s*(times|schedule)|liturg(y|ies)|weekend\s*masses|horaire|horario|orario|services\s*&?\s*times|worship/i;

export interface WebParish extends ParishForReading {
  website: string | null;
}

async function page(fetcher: PoliteFetcher, url: string): Promise<{ url: string; html: string } | null> {
  const r = await fetcher.request(url, { accept: 'text/html' });
  const type = r.headers?.get('content-type') ?? '';
  if (r.status !== 200 || !r.body || !type.includes('html')) return null;
  return { url: r.url, html: new TextDecoder().decode(r.body) };
}

/** The parish's schedule page and its HTML, or null when the site can't be read. */
export async function schedulePage(sql: Sql, fetcher: PoliteFetcher, parish: WebParish): Promise<{ url: string; html: string; found: boolean } | null> {
  const [known] = await sql<{ url: string }[]>`
    select coalesce(final_url, url) as url from parish_source
    where parish_id = ${parish.id} and kind = 'website_schedule' and url is not null and health in ('ok', 'fixed', 'unchecked')
    order by is_primary desc, created_at limit 1`;
  if (known) {
    const p = await page(fetcher, known.url);
    if (p) return { ...p, found: false };
  }
  if (!parish.website) return null;
  const home = new URL(parish.website);
  if (home.hostname.endsWith('archtoronto.org')) {
    const p = await page(fetcher, `${home.origin}/en/contact-us/parish-information/`);
    if (p && /mass\s+schedule/i.test(p.html)) return { ...p, found: true };
  }
  const h = await page(fetcher, parish.website);
  if (!h) return null;
  const link = [...h.html.matchAll(/<a\b[^>]*href="([^"#]+)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ href: m[1]!.replace(/&amp;/g, '&'), text: m[2]!.replace(/<[^>]+>/g, ' ').trim() }))
    .find((l) => SCHEDULE_LINK.test(l.text) || SCHEDULE_LINK.test(l.href));
  if (link) {
    const p = await page(fetcher, new URL(link.href, h.url).toString());
    if (p) return { ...p, found: true };
  }
  return { ...h, found: false };
}

/** Parishes to read from their web page: no bulletin read with times in the last two weeks. */
export async function parishesNeedingWebsite(sql: Sql, opts: { parish?: string; all?: boolean; limit?: number } = {}) {
  return sql<(WebParish & { slug: string; timezone: string })[]>`
    select p.id, p.slug, p.name, p.city, p.website, p.timezone from parish p
    where p.is_active
      ${opts.parish ? sql`and p.slug = ${opts.parish}` : sql``}
      ${opts.all || opts.parish ? sql`` : sql`and not exists (
        select 1 from reader_profile rp where rp.parish_id = p.id and rp.source = 'bulletin' and rp.last_read_at > now() - interval '14 days')`}
    order by p.name
    ${opts.limit ? sql`limit ${opts.limit}` : sql``}`;
}

/** Reads the parish's schedule page and records the reading (see memory.ts). */
export async function readWebsite(
  sql: Sql,
  fetcher: PoliteFetcher,
  parish: WebParish,
  towns: string[],
  opts: { dryRun?: boolean } = {},
): Promise<(ReadingResult & { url: string }) | null> {
  const p = await schedulePage(sql, fetcher, parish);
  if (!p) return null;
  if (p.found && !opts.dryRun) {
    // Remember the page so next week goes straight to it.
    await sql`
      insert into parish_source (parish_id, kind, url, label, found_by, platform, confidence, health, health_checked_at)
      select ${parish.id}, 'website_schedule', ${p.url}, 'Mass times page', 'reader',
             ${new URL(p.url).hostname.endsWith('archtoronto.org') ? 'archtoronto' : null}, 0.7, 'ok', now()
      where not exists (select 1 from parish_source where parish_id = ${parish.id} and kind = 'website_schedule')`;
  }
  const lines = htmlLines(p.html);
  const r = await sql.begin((tx) => rememberReading(tx, parish, {
    id: null, url: p.url, date: new Date().toISOString().slice(0, 10), pages: [lines], pageLines: lines,
  }, towns, { dryRun: opts.dryRun, source: 'website' }));
  return { ...r, url: p.url };
}
