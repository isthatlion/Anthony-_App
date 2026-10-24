/**
 * The weekly source run (phase 1): for every active parish,
 *   1. check each stored link (status, redirects, still this parish?) and fix simple cases;
 *   2. find the newest bulletin through its platform adapter, confirm its printed date, and
 *      remember it (skipping files we've already seen);
 *   3. update the parish's source profile (platform, format, posting day, rediscovery needed?);
 *   4. read a new, current bulletin's schedule and compare it with the reader's memory and our
 *      times: an unchanged or matching schedule marks our times as checked against it; a
 *      different one is listed for review (reader/memory.ts);
 *   5. for parishes with no bulletin read in two weeks, read the parish's Mass times web page
 *      instead (reader/website.ts); its differences always go to a person.
 * One parish failing never stops the run. Ends with a summary report (Markdown), stored on the
 * run and written to reports/.
 *
 *   npm run pipeline                       all active parishes
 *   npm run pipeline -- --limit 10         the first 10 (by name)
 *   npm run pipeline -- --parish <slug>    one parish
 *   npm run pipeline -- --diocese toronto  one diocese
 *   npm run pipeline -- --recheck-dates    re-read bulletins whose date wasn't confirmed
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { connect, type Sql } from '../db.js';
import { PoliteFetcher } from '../fetcher.js';
import { adapterFor, platformOf, type SourceRow } from './adapters/index.js';
import { findByListing, findByPattern, type Found } from './bulletins.js';
import { checkLink, type ParishFacts } from './health.js';
import { rememberReading } from '../reader/memory.js';
import { regenerateParish } from '../occurrences.js';
import { readWebsite } from '../reader/website.js';

interface ParishRow extends ParishFacts {
  id: string;
  slug: string;
  website: string | null;
  timezone: string;
}

interface Profile {
  last_bulletin_date: string | null;
  last_url: string | null;
  last_hash: string | null;
  last_etag: string | null;
  last_modified: string | null;
}

type Outcome = 'ok' | 'new' | 'unchanged' | 'fixed' | 'attention' | 'failed' | 'skipped';

export interface Totals {
  parishes: number;
  failed: number;
  links: Record<string, number>;
  bulletins: Record<string, number>;
  rediscover: number;
  /** Schedule readings by outcome, and how many times on file they confirmed. */
  reading?: Record<string, number>;
  confirmed?: number;
  /** Web page readings (step 5) by outcome. */
  web?: Record<string, number>;
}

function localDate(timezone: string, now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
}

function weeksBetween(a: string, b: string): number {
  return Math.floor((Date.parse(b) - Date.parse(a)) / (7 * 86_400_000));
}

export async function runWeekly(
  sql: Sql,
  opts: {
    limit?: number;
    parish?: string;
    diocese?: string;
    /** Only parishes whose newest bulletin's date wasn't confirmed; re-reads those bulletins. */
    recheckDates?: boolean;
    fetcher?: PoliteFetcher;
    now?: Date;
    log?: (m: string) => void;
  } = {},
) {
  const fetcher = opts.fetcher ?? new PoliteFetcher(Number(process.env.PIPELINE_DELAY_MS ?? 3000));
  const now = opts.now ?? new Date();
  const log = opts.log ?? console.log;
  const [setting] = await sql<{ n: number }[]>`select setting_int('rediscover_after_weeks', 2) as n`;
  const rediscoverWeeks = setting!.n;

  const parishes = await sql<ParishRow[]>`
    select p.id, p.slug, p.name, p.phone, p.address_line, p.city, p.website, p.timezone
    from parish p join diocese d on d.id = p.diocese_id
    where p.is_active
      ${opts.parish ? sql`and p.slug = ${opts.parish}` : sql``}
      ${opts.diocese ? sql`and d.slug = ${opts.diocese}` : sql``}
      ${opts.recheckDates ? sql`and exists (select 1 from bulletin b where b.parish_id = p.id and not b.date_confirmed)` : sql``}
    order by p.name
    ${opts.limit ? sql`limit ${opts.limit}` : sql``}`;

  if (opts.recheckDates) {
    // Forget the unconfirmed files so they are downloaded and read again with the current date reader.
    await sql`delete from bulletin where not date_confirmed and parish_id in ${sql(parishes.map((p) => p.id))}`;
  }
  const [run] = await sql<{ id: number }[]>`insert into pipeline_run (kind) values (${opts.recheckDates ? 'recheck' : 'weekly'}) returning id`;
  const runId = run!.id;
  const totals: Totals = { parishes: parishes.length, failed: 0, links: {}, bulletins: {}, rediscover: 0, reading: {}, confirmed: 0, web: {} };
  const towns = (await sql<{ city: string }[]>`select distinct city from parish`).map((r) => r.city);
  const bump = (bag: Record<string, number>, key: string) => (bag[key] = (bag[key] ?? 0) + 1);
  const event = (parishId: string, step: string, outcome: Outcome, message: string | null, detail: object | null = null) =>
    sql`insert into pipeline_event (run_id, parish_id, step, outcome, message, detail)
        values (${runId}, ${parishId}, ${step}, ${outcome}, ${message}, ${detail ? sql.json(detail as never) : null})`;

  log(`Run ${runId}: ${parishes.length} parishes`);
  for (const [i, p] of parishes.entries()) {
    try {
      await processParish(p);
      await readWebIfNeeded(p);
      log(`  ${i + 1}/${parishes.length} ${p.name}`);
    } catch (e) {
      totals.failed++;
      log(`  ${i + 1}/${parishes.length} ${p.name}: FAILED ${(e as Error).message}`);
      await event(p.id, 'parish', 'failed', (e as Error).message).catch(() => {});
    }
  }

  async function processParish(p: ParishRow) {
    const today = localDate(p.timezone, now);
    const sources = await sql<(SourceRow & { confirmed: boolean })[]>`
      select id, kind::text, url, url_pattern, confirmed from parish_source where parish_id = ${p.id}`;

    // 1. Links ------------------------------------------------------------------------------
    for (const s of sources.filter((x) => x.url)) {
      const check = await checkLink(fetcher, s.url!, p, {
        mustMatchParish: ['website', 'website_schedule', 'bulletin_listing'].includes(s.kind),
      });
      await sql`update parish_source set
          health = ${check.health}, http_status = ${check.status || null}, final_url = ${check.finalUrl},
          health_note = ${check.note}, health_checked_at = now(), last_checked_at = now(),
          url = coalesce(${check.fixedUrl}, url), platform = coalesce(platform, ${platformOf(s.url)})
        where id = ${s.id}`;
      bump(totals.links, check.health);
      const outcome: Outcome = check.health === 'ok' ? 'ok' : check.health === 'fixed' ? 'fixed' : 'attention';
      if (outcome !== 'ok') await event(p.id, 'link', outcome, `${s.kind}: ${check.note ?? check.health}`, { url: s.url, ...check });
    }

    // 2. Newest bulletin --------------------------------------------------------------------
    const match = adapterFor(sources, p.website);
    if (!match) {
      bump(totals.bulletins, 'no_source');
      await markRediscovery(p, 'No bulletin source known yet.');
      await event(p.id, 'bulletin', 'attention', 'No bulletin source known yet: needs discovery.');
      return;
    }
    const [profile] = await sql<Profile[]>`
      select sp.last_bulletin_date::text, b.url as last_url, b.content_hash as last_hash, b.etag as last_etag,
             b.last_modified::text as last_modified
      from source_profile sp left join bulletin b on b.id = sp.last_bulletin_id
      where sp.parish_id = ${p.id}`;
    const known = {
      url: profile?.last_url ?? null, etag: profile?.last_etag ?? null,
      lastModified: profile?.last_modified ?? null, hash: profile?.last_hash ?? null,
    };
    // The dated address first (cheapest), then the parish's bulletin page.
    const tried: string[] = [];
    let found: Found | null = null;
    let viaListing: string | null = null;
    if (match.pattern) {
      const r = await findByPattern(fetcher, match.pattern, today, known);
      tried.push(...r.tried);
      found = r.found;
    }
    for (const page of found ? [] : match.listings) {
      const r = await findByListing(fetcher, page, match.adapter.isBulletinLink, today, known);
      tried.push(...r.tried);
      if (r.found) {
        found = r.found;
        viaListing = page;
        break;
      }
    }

    // Where this bulletin came from: the dated-address source, or the listing page.
    let patternSource = match.pattern
      ? sources.find((s) => s.kind === 'bulletin_pdf' && s.url_pattern === match.pattern)
      : undefined;
    if (viaListing) {
      // The dated address was only ever a guess for this parish: forget it, remember the page.
      if (patternSource && !patternSource.confirmed) {
        await sql`delete from parish_source where id = ${patternSource.id}`;
      }
      patternSource = sources.find((s) => s.kind === 'bulletin_listing' && s.url === viaListing);
      if (!patternSource) {
        const [created] = await sql<{ id: string }[]>`
          insert into parish_source (parish_id, kind, url, label, found_by, platform, confidence, health, health_checked_at)
          values (${p.id}, 'bulletin_listing', ${viaListing}, 'Bulletins', 'adapter', ${match.adapter.id}, 0.5, 'ok', now())
          returning id`;
        patternSource = { id: created!.id, kind: 'bulletin_listing', url: viaListing, url_pattern: null, confirmed: false };
      }
    } else if (!patternSource && match.pattern) {
      const [created] = await sql<{ id: string }[]>`
        insert into parish_source (parish_id, kind, url_pattern, label, found_by, platform, confidence)
        values (${p.id}, 'bulletin_pdf', ${match.pattern}, 'Weekly bulletin', 'adapter', ${match.adapter.id}, 0.5)
        returning id`;
      patternSource = { id: created!.id, kind: 'bulletin_pdf', url: null, url_pattern: match.pattern, confirmed: false };
    }

    if (!found || !patternSource) {
      bump(totals.bulletins, 'not_found');
      const weeks = profile?.last_bulletin_date ? weeksBetween(profile.last_bulletin_date, today) : null;
      const stale = weeks === null || weeks >= rediscoverWeeks;
      if (patternSource) {
        await sql`update parish_source set health = ${stale ? 'stale' : 'ok'}, health_checked_at = now(), last_checked_at = now(),
                    health_note = ${stale ? `No bulletin found at the usual address for ${weeks === null ? 'any recent Sunday' : `${weeks} weeks`}.` : null}
                  where id = ${patternSource.id}`;
      }
      if (stale) await markRediscovery(p, 'No new bulletin at the usual address.');
      await event(p.id, 'bulletin', 'attention', `No bulletin found (tried ${tried.length} addresses, including the parish's bulletin page).`, { tried });
      return;
    }

    let bulletinId: number | null = null;
    if (found.unchanged) {
      bump(totals.bulletins, 'unchanged');
      await event(p.id, 'bulletin', 'unchanged', `Same bulletin as last week (${found.sunday}).`);
    } else {
      const [row] = await sql<{ id: number }[]>`
        insert into bulletin (parish_id, source_id, url, sunday, bulletin_date, date_confirmed, content_hash, format,
                              bytes, pages, text_chars, etag, last_modified)
        values (${p.id}, ${patternSource.id}, ${found.url}, ${found.sunday}, ${found.bulletinDate}, ${found.dateConfirmed},
                ${found.hash!}, ${found.format}, ${found.bytes}, ${found.pages}, ${found.textChars}, ${found.etag}, ${found.lastModified})
        on conflict (parish_id, content_hash) do update set fetched_at = now()
        returning id`;
      bulletinId = row!.id;
      const kind = found.dateConfirmed
        ? found.format === 'pdf_scanned' ? 'new_scanned' : 'new'
        : found.bulletinDate ? 'old_bulletin' : 'date_unreadable';
      bump(totals.bulletins, kind);
      await event(p.id, 'bulletin', kind === 'old_bulletin' ? 'attention' : 'new',
        kind === 'old_bulletin'
          ? `The newest bulletin posted is dated ${found.bulletinDate}: the parish may have stopped posting here.`
          : kind === 'date_unreadable'
            ? `New bulletin for ${found.sunday}; its date is only in images, so it will be confirmed when the bulletin is read.`
            : `New bulletin for ${found.sunday}${found.format === 'pdf_scanned' ? ' (scanned: lower confidence)' : ''}.`,
        { url: found.url, pages: found.pages, format: found.format, printed: found.bulletinDate });
    }

    // 4. Read the schedule of a new bulletin that is this week's (not an old one still posted).
    if (!found.unchanged && (found.dateConfirmed || (!viaListing && !found.bulletinDate))) {
      const r = await sql.begin((tx) => rememberReading(tx, p, {
        id: bulletinId, url: found.url, date: found.bulletinDate ?? found.sunday,
        pages: found.format === 'pdf_scanned' ? null : found.lines ?? null, boxes: found.boxes, pdf: found.file,
      }, towns));
      if (r.changed) await regenerateParish(sql, p.id, p.timezone);
      bump(totals.reading!, r.outcome);
      totals.confirmed! += r.confirmed;
      const d = r.decision;
      const message = {
        same_as_before: `Schedule unchanged in this week's bulletin${r.confirmed ? `: ${r.confirmed} times confirmed` : ''}.`,
        agrees: `This week's bulletin matches our times${r.confirmed ? `: ${r.confirmed} times confirmed` : ''}.`,
        differs: r.review === 'auto_published'
          ? `Updated automatically from this week's bulletin: ${[...(d?.added ?? []), ...(d?.removed ?? []).map((k) => `no longer ${k}`)].join('; ')}.`
          : `This week's bulletin differs from our times (${r.review === 'open' ? 'waiting for review' : r.reason}). In the bulletin, not on file: ${d?.added.join('; ') || 'none'}. On file, not in the bulletin: ${d?.removed.join('; ') || 'none'}.`,
        nothing_found: "No schedule could be read from this week's bulletin.",
        unreadable: "This week's bulletin is scanned (pictures only): not read.",
      }[r.outcome];
      await event(p.id, 'read', r.outcome === 'differs' ? 'attention' : r.outcome === 'unreadable' || r.outcome === 'nothing_found' ? 'skipped' : 'ok', message,
        { added: d?.added ?? [], removed: d?.removed ?? [], confirmed: r.confirmed });
    }

    // A pattern that just produced a correctly dated bulletin is confirmed.
    const confirmed = found.unchanged || found.dateConfirmed;
    await sql`update parish_source set health = 'ok', health_note = null, health_checked_at = now(), last_checked_at = now(),
                confirmed = confirmed or ${confirmed}, confidence = greatest(coalesce(confidence, 0), ${confirmed ? 0.95 : 0.5}),
                found_by = coalesce(found_by, 'pattern'), platform = coalesce(platform, ${match.adapter.id})
              where id = ${patternSource.id}`;

    // 3. Profile -----------------------------------------------------------------------------
    const postDow = found.lastModified ? new Date(found.lastModified).getUTCDay() : null;
    // A file at this Sunday's dated address with no readable date is taken as current until read.
    const fromDatedAddress = !viaListing && !found.bulletinDate;
    const newDate = found.unchanged
      ? profile?.last_bulletin_date ?? found.sunday
      : found.dateConfirmed || fromDatedAddress ? found.sunday : profile?.last_bulletin_date ?? null;
    const weeksOld = newDate ? weeksBetween(newDate, today) : null;
    const needsRediscovery = weeksOld === null || weeksOld >= rediscoverWeeks;
    if (needsRediscovery) totals.rediscover++;
    await sql`
      insert into source_profile (parish_id, platform, bulletin_format, usual_post_dow, last_bulletin_id, last_bulletin_date,
                                  weeks_without_new, needs_rediscovery, rediscovery_reason, updated_at)
      values (${p.id}, ${match.adapter.id}, ${found.format}, ${postDow}, ${bulletinId}, ${newDate}, ${weeksOld ?? 0},
              ${needsRediscovery}, ${needsRediscovery ? `Newest bulletin is ${weeksOld ?? '?'} weeks old.` : null}, now())
      on conflict (parish_id) do update set
        platform = excluded.platform, bulletin_format = excluded.bulletin_format,
        usual_post_dow = coalesce(excluded.usual_post_dow, source_profile.usual_post_dow),
        last_bulletin_id = coalesce(excluded.last_bulletin_id, source_profile.last_bulletin_id),
        last_bulletin_date = excluded.last_bulletin_date, weeks_without_new = excluded.weeks_without_new,
        needs_rediscovery = excluded.needs_rediscovery, rediscovery_reason = excluded.rediscovery_reason, updated_at = now()`;
  }

  // 5. No bulletin read in two weeks: the parish's Mass times web page instead.
  async function readWebIfNeeded(p: ParishRow) {
    const [recent] = await sql`select 1 from reader_profile where parish_id = ${p.id} and source = 'bulletin' and last_read_at > now() - interval '14 days'`;
    if (recent) return;
    const r = await readWebsite(sql, fetcher, p, towns);
    if (!r) {
      bump(totals.web!, 'no_page');
      return;
    }
    bump(totals.web!, r.review === 'open' ? 'to_check' : r.outcome);
    totals.confirmed! += r.confirmed;
    if (r.changed) await regenerateParish(sql, p.id, p.timezone);
    const d = r.decision;
    await event(p.id, 'web', r.review === 'open' ? 'attention' : r.outcome === 'nothing_found' ? 'skipped' : 'ok',
      r.review === 'open'
        ? `The parish's web page differs from our times (waiting for review). On the page, not on file: ${d?.added.join('; ') || 'none'}. On file, not on the page: ${d?.removed.join('; ') || 'none'}.`
        : r.outcome === 'nothing_found' ? 'No schedule on the parish’s web page.' : `The parish's web page matches our times${r.confirmed ? `: ${r.confirmed} times confirmed` : ''}.`,
      { url: r.url });
  }

  async function markRediscovery(p: ParishRow, reason: string) {
    totals.rediscover++;
    await sql`insert into source_profile (parish_id, needs_rediscovery, rediscovery_reason) values (${p.id}, true, ${reason})
              on conflict (parish_id) do update set needs_rediscovery = true, rediscovery_reason = ${reason}, updated_at = now()`;
  }

  const report = await buildReport(sql, runId, totals, now);
  await sql`update pipeline_run set finished_at = now(), status = 'done', totals = ${sql.json(totals as never)}, report = ${report}
            where id = ${runId}`;
  return { runId, totals, report };
}

/** The weekly summary: what changed, what failed, what needs review. */
export async function buildReport(sql: Sql, runId: number, totals: Totals, now: Date): Promise<string> {
  const attention = await sql<{ name: string; step: string; message: string }[]>`
    select p.name, e.step, e.message from pipeline_event e join parish p on p.id = e.parish_id
    where e.run_id = ${runId} and e.outcome in ('attention', 'failed') and e.step not in ('read', 'web') order by e.step, p.name`;
  const differs = await sql<{ name: string; message: string }[]>`
    select p.name, e.message from pipeline_event e join parish p on p.id = e.parish_id
    where e.run_id = ${runId} and e.step = 'read' and e.outcome = 'attention' order by p.name`;
  const fixed = await sql<{ name: string; message: string }[]>`
    select p.name, e.message from pipeline_event e join parish p on p.id = e.parish_id
    where e.run_id = ${runId} and e.outcome = 'fixed' order by p.name`;
  const n = (bag: Record<string, number>, k: string) => bag[k] ?? 0;
  const lines = [
    `# Weekly source run — ${now.toISOString().slice(0, 10)}`,
    '',
    `**${totals.parishes} parishes** checked · ${totals.failed} failed`,
    '',
    '## Bulletins',
    `- New this week: ${n(totals.bulletins, 'new') + n(totals.bulletins, 'new_scanned')}` +
      (n(totals.bulletins, 'new_scanned') ? ` (${n(totals.bulletins, 'new_scanned')} scanned)` : ''),
    `- Same as last week: ${n(totals.bulletins, 'unchanged')}`,
    `- Date only in images (to confirm when read): ${n(totals.bulletins, 'date_unreadable')}`,
    `- Newest posted bulletin is old: ${n(totals.bulletins, 'old_bulletin')}`,
    `- Not found at the usual address: ${n(totals.bulletins, 'not_found')}`,
    `- No bulletin source known: ${n(totals.bulletins, 'no_source')}`,
    `- Parishes needing a new source: ${totals.rediscover}`,
    '',
    '## Links',
    `- OK: ${n(totals.links, 'ok')} · fixed automatically: ${n(totals.links, 'fixed')}`,
    `- Broken: ${n(totals.links, 'broken')} · moved to another site: ${n(totals.links, 'moved')} · no longer about the parish: ${n(totals.links, 'not_parish')}`,
    '',
  ];
  if (totals.reading) {
    const r = totals.reading;
    lines.push(
      '## Reading the schedules',
      `- Unchanged since last time: ${n(r, 'same_as_before')} · matches our times: ${n(r, 'agrees')}`,
      `- Differs from our times (see below): ${n(r, 'differs')}`,
      `- Nothing readable: ${n(r, 'nothing_found')} · scanned, not read: ${n(r, 'unreadable')}`,
      `- Times on file confirmed against this week's bulletin: ${totals.confirmed ?? 0}`,
      '',
    );
    if (differs.length) lines.push('### Bulletins that differ from our times', ...differs.map((d) => `- **${d.name}**: ${d.message}`), '');
  }
  if (totals.web && Object.keys(totals.web).length) {
    const w = totals.web;
    lines.push(
      '## Parish web pages (no readable bulletin)',
      `- Matches our times: ${n(w, 'agrees') + n(w, 'same_as_before')} · waiting for review: ${n(w, 'to_check')}`,
      `- No schedule on the page: ${n(w, 'nothing_found')} · no page found: ${n(w, 'no_page')}`,
      '',
    );
  }
  if (fixed.length) lines.push('## Fixed automatically', ...fixed.map((f) => `- ${f.name}: ${f.message}`), '');
  lines.push('## Needs your review', ...(attention.length ? attention.map((a) => `- **${a.name}** (${a.step}): ${a.message}`) : ['- Nothing.']), '');
  return lines.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const arg = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const sql = connect();
  try {
    const { runId, report } = await runWeekly(sql, {
      limit: arg('limit') ? Number(arg('limit')) : undefined,
      parish: arg('parish'),
      diocese: arg('diocese'),
      recheckDates: args.includes('--recheck-dates'),
    });
    const dir = new URL('../../../../reports/', import.meta.url);
    mkdirSync(dir, { recursive: true });
    const file = new URL(`weekly-${new Date().toISOString().slice(0, 10)}-run${runId}.md`, dir);
    writeFileSync(file, report);
    console.log(`\n${report}\nSaved to ${file.pathname}`);
  } finally {
    await sql.end();
  }
}
