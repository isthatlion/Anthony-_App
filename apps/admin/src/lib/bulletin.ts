import { parseKey, planChanges, WEEKDAYS, type Addition } from '@parish/shared/bulletin-changes';
import { must, supabase, type ServiceRow } from './db';
import { regenerateParish } from './regenerate';

/** One time the reader found, with the bulletin line it came from (bulletin_reading.details.items). */
export interface ReadingItem {
  keys: string[];
  type: string;
  start: string | null;
  end: string | null;
  language: string | null;
  sure: boolean;
  page: number;
  line: number;
  text: string;
}

export interface ReadingRow {
  id: number;
  parish_id: string;
  url: string | null;
  bulletin_date: string | null;
  read_at: string;
  outcome: string;
  read_from: 'schedule' | 'intentions' | null;
  keys: string[];
  added: string[];
  removed: string[];
  review: 'none' | 'open' | 'approved' | 'dismissed' | 'auto_published' | 'superseded';
  auto_reason: string | null;
  review_note: string | null;
  reviewed_at: string | null;
  details: { block: string[]; items?: ReadingItem[]; page?: string[] } | null;
  /** Read from the weekly bulletin, or from the parish's Mass times web page. */
  source?: 'bulletin' | 'website';
  parish?: { name: string; city: string; timezone: string };
}

export interface PagePicture {
  page: number;
  width: number;
  height: number;
  url: string;
  lines: Record<string, [number, number, number, number]>;
}

/** The stored page pictures as image URLs the browser can show. */
export async function loadPictures(readingId: number): Promise<PagePicture[]> {
  const rows = must(await supabase.from('reading_page').select('page, width, height, image, lines').eq('reading_id', readingId).order('page')) as
    { page: number; width: number; height: number; image: string; lines: PagePicture['lines'] }[];
  return rows.map((r) => {
    // bytea arrives as "\x" followed by hex.
    const hex = r.image.replace(/^\\x/, '');
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return { page: r.page, width: r.width, height: r.height, lines: r.lines, url: URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })) };
  });
}

/** A weekly service's keys ("MASS SU 09:00"), one per day; none for monthly or untimed ones. */
export function serviceKeys(s: Pick<ServiceRow, 'type' | 'rrule' | 'start_local'>): string[] {
  const byday = s.rrule && /FREQ=WEEKLY/.test(s.rrule) ? /BYDAY=([A-Z,]+)/.exec(s.rrule)?.[1] : null;
  if (!byday || !s.start_local) return [];
  return byday.split(',').map((d) => `${s.type} ${d} ${s.start_local!.slice(0, 5)}`);
}

export const DAY_NAMES: Record<string, string> = { MO: 'Monday', TU: 'Tuesday', WE: 'Wednesday', TH: 'Thursday', FR: 'Friday', SA: 'Saturday', SU: 'Sunday' };

/** For sorting rows: day of the week, then time. */
export function keyOrder(key: string): string {
  const [, day, ...rest] = key.split(' ');
  return `${WEEKDAYS.indexOf(day as never)}${rest.join(' ')}`;
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * Publishes an admin's decision on a reading: applies the chosen additions and removals (the
 * same edits the weekly run makes), marks the parish's times the bulletin shows as checked
 * against it, records the check, closes the reading and refreshes the upcoming times the app
 * shows. Returns how many upcoming times the app now has for the parish.
 */
export async function publishReading(reading: ReadingRow, add: string[], remove: string[], note: string | null): Promise<number> {
  const items = reading.details?.items ?? [];
  const services = must(await supabase.from('service').select('*').eq('parish_id', reading.parish_id).eq('status', 'live').is('season_id', null)) as ServiceRow[];

  const additions: Addition[] = add.map((key) => {
    const it = items.find((x) => x.keys.includes(key));
    return {
      key, language: it?.language ?? null, line: it?.text ?? null,
      durationMin: it?.end && it.start ? Math.max(5, minutes(it.end) - minutes(it.start)) : null,
    };
  });
  const plan = planChanges(services, additions, remove);
  const source = { source_type: 'bulletin' as const, source_date: reading.bulletin_date, source_url: reading.url, last_verified_at: new Date().toISOString() };
  for (const u of plan.update) must(await supabase.from('service').update({ rrule: u.rrule, ...source }).eq('id', u.id));
  if (plan.retire.length) must(await supabase.from('service').update({ status: 'retired' }).in('id', plan.retire));
  if (plan.insert.length) {
    must(await supabase.from('service').insert(plan.insert.map((n) => ({ ...n, parish_id: reading.parish_id, confidence: 0.95, ...source }))));
  }

  // Everything else the bulletin shows, and still on file, is now checked against it.
  const shown = new Set([...reading.keys.filter((k) => parseKey(k)), ...add]);
  const confirmed = services
    .filter((s) => !plan.retire.includes(s.id) && s.source_type !== 'parish_dashboard')
    .filter((s) => { const ks = serviceKeys(s); return ks.length > 0 && ks.every((k) => shown.has(k)); })
    .map((s) => s.id);
  if (confirmed.length) must(await supabase.from('service').update(source).in('id', confirmed));

  const changes = [...add.map((k) => `added ${k}`), ...remove.map((k) => `removed ${k}`)];
  must(await supabase.from('verification').insert({
    parish_id: reading.parish_id, source_type: 'bulletin', source_url: reading.url, source_date: reading.bulletin_date,
    outcome: changes.length ? 'updated' : 'unchanged',
    notes: `Checked against the bulletin on the verification page${changes.length ? `: ${changes.join('; ')}` : ''}.${note ? ` ${note}` : ''}`,
  }));
  must(await supabase.rpc('admin_review_reading', { p_reading_id: reading.id, p_decision: 'approved', p_note: note }));
  return regenerateParish(reading.parish_id, reading.parish?.timezone ?? 'America/Toronto');
}
