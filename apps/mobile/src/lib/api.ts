import { t } from '@parish/shared/strings';
import type { ScheduleService } from '@parish/shared/display';
import type { ActivityKind, EventCost } from '@parish/shared/community';
import type { ServiceType } from '@parish/shared/types';
import { supabase } from './supabase';
import { withOfflineCache, type Cached } from './storage';
import type { Origin } from './location';

export type MatchStatus = 'scheduled' | 'unscheduled' | 'unlisted' | 'not_entered';
export type VerificationState = 'fresh' | 'ok' | 'stale' | 'never';

export interface NearbyParish {
  id: string;
  slug: string;
  name: string;
  address_line: string;
  city: string;
  postal_code: string | null;
  lat: number;
  lng: number;
  distance_m: number;
  phone: string | null;
  website: string | null;
  languages: string[];
  notes: string | null;
  kind: 'parish' | 'mission' | 'community' | 'chaplaincy' | 'shrine';
  rite: string;
  last_verified_at: string | null;
  verification_state: VerificationState;
  match_status: MatchStatus;
  match_notes: string | null;
  next_type: ServiceType | null;
  next_starts_at: string | null;
  next_ends_at: string | null;
  next_language: string | null;
  next_note: string | null;
  next_local_date: string | null;
  next_local_start: string | null;
  next_local_end: string | null;
  next_rite: string | null;
  next_form: 'ORDINARY' | 'EXTRAORDINARY' | null;
}

export interface UpcomingService {
  occurrence_id: number;
  service_id: string | null;
  parish_id: string;
  parish_slug: string;
  parish_name: string;
  address_line: string;
  city: string;
  phone: string | null;
  website: string | null;
  lat: number;
  lng: number;
  distance_m: number;
  type: ServiceType;
  rite: string;
  form: 'ORDINARY' | 'EXTRAORDINARY' | null;
  language: string | null;
  starts_at: string;
  ends_at: string;
  local_date: string;
  local_start: string;
  local_end: string;
  in_progress: boolean;
  note: string | null;
  service_notes: string | null;
  source_url: string | null;
  source_type: string | null;
  source_date: string | null;
  last_verified_at: string | null;
  verification_state: VerificationState;
  confidence: number | null;
  /** Set when the time is worked out from a Mass ("following the 12:10 PM Mass"). */
  linked_relation: 'before' | 'after' | null;
  linked_mass_start: string | null;
}

export interface Filters {
  type: ServiceType | null;
  language: string | null;
  /** e.g. ['BYZANTINE', 'SYRO_MALABAR', …] for Eastern liturgies; null = any. */
  rites?: string[] | null;
  /** 'EXTRAORDINARY' = Traditional Latin Mass only. */
  form?: 'EXTRAORDINARY' | null;
}

// Bump the version when a cached value's shape changes.
const key = (o: Origin, f: Filters, view: string) =>
  `v3:${view}:${o.lat.toFixed(3)},${o.lng.toFixed(3)}:${f.type ?? '*'}:${f.language ?? '*'}:${(f.rites ?? []).join('+') || '*'}:${f.form ?? '*'}`;

/**
 * Search radii, widened step by step until there are enough results. In a city the first
 * step is plenty; in a small town the nearest parishes may be 30–80 km away.
 */
export const NEARBY_RADII_KM = [25, 60, 150];
export const UPCOMING_RADII_KM = [15, 40, 100];
const ENOUGH_PARISHES = 5;
const ENOUGH_UPCOMING = 3;

export interface Widened<T> {
  rows: T[];
  radiusKm: number;
}

async function widen<T>(radii: number[], enough: number, run: (radiusKm: number) => Promise<T[]>): Promise<Widened<T>> {
  let rows: T[] = [];
  let radiusKm = radii[0]!;
  for (radiusKm of radii) {
    rows = await run(radiusKm);
    if (rows.length >= enough) break;
  }
  return { rows, radiusKm };
}

export function fetchNearby(origin: Origin, filters: Filters): Promise<Cached<Widened<NearbyParish>>> {
  return withOfflineCache(key(origin, filters, 'nearby'), () =>
    widen(NEARBY_RADII_KM, ENOUGH_PARISHES, async (radiusKm) => {
      const { data, error } = await supabase.rpc('nearby_parishes', {
        p_lat: origin.lat,
        p_lng: origin.lng,
        p_radius_km: radiusKm,
        p_types: filters.type ? [filters.type] : null,
        p_languages: filters.language ? [filters.language] : null,
        p_limit: 40,
        p_include_unlisted: true,
        p_rites: filters.rites?.length ? filters.rites : null,
        p_forms: filters.form ? [filters.form] : null,
      });
      if (error) throw error;
      return data as NearbyParish[];
    }),
  );
}

export interface UpcomingOptions {
  /** Postgres interval text, e.g. '30 minutes', '2 hours', '7 days'. */
  horizon?: string;
  limit?: number;
}

export function fetchUpcoming(
  origin: Origin,
  filters: Filters,
  { horizon = '7 days', limit = 40 }: UpcomingOptions = {},
): Promise<Cached<Widened<UpcomingService>>> {
  return withOfflineCache(`${key(origin, filters, 'upcoming')}:${horizon}:${limit}`, () =>
    widen(UPCOMING_RADII_KM, ENOUGH_UPCOMING, async (radiusKm) => {
      const { data, error } = await supabase.rpc('upcoming_services', {
        p_lat: origin.lat,
        p_lng: origin.lng,
        p_radius_km: radiusKm,
        p_types: filters.type ? [filters.type] : null,
        p_languages: filters.language ? [filters.language] : null,
        p_limit: limit,
        p_horizon: horizon,
        p_rites: filters.rites?.length ? filters.rites : null,
        p_forms: filters.form ? [filters.form] : null,
      });
      if (error) throw error;
      return data as UpcomingService[];
    }),
  );
}

export interface Coverage {
  name: string;
  parishes: number;
}

/** Dioceses with live parishes, for the About screen. Grows automatically as data is added. */
export function fetchCoverage(): Promise<Cached<Coverage[]>> {
  return withOfflineCache('coverage', async () => {
    const { data, error } = await supabase.from('diocese').select('name, parish(count)').order('name');
    if (error) throw error;
    return (data as { name: string; parish: { count: number }[] }[])
      .map((d) => ({ name: d.name, parishes: d.parish[0]?.count ?? 0 }))
      .filter((d) => d.parishes > 0);
  });
}

export interface ParishService {
  id: string;
  type: ServiceType;
  rrule: string | null;
  start_local: string | null;
  duration_min: number;
  language: string | null;
  notes: string | null;
  is_vigil: boolean;
  by_appointment: boolean;
  source_url: string | null;
  source_type: string | null;
  source_date: string | null;
  last_verified_at: string | null;
  confidence: number | null;
  rite: string | null;
  form: 'ORDINARY' | 'EXTRAORDINARY' | null;
  season_id: string | null;
  valid_from: string | null;
  valid_until: string | null;
  /** The Mass this time is worked out from, if any. */
  anchor_service_id: string | null;
  anchor_relation: 'before' | 'after' | null;
}

export interface ParishSeason {
  id: string;
  name: string;
  occasion: string | null;
  start_date: string;
  end_date: string;
  replaces_regular: boolean;
  replaced_types: ServiceType[] | null;
}

export interface ParishException {
  id: string;
  kind: 'CANCELLED' | 'REPLACED' | 'ADDED';
  start_date: string;
  end_date: string;
  start_local: string | null;
  service_type: ServiceType | null;
  reason: string | null;
  source_url: string | null;
}

export interface ParishOccurrence {
  id: number;
  type: ServiceType;
  language: string | null;
  starts_at: string;
  ends_at: string;
  local_date: string;
  local_start: string;
  local_end: string;
  note: string | null;
}

export interface ParishDetail {
  id: string;
  slug: string;
  name: string;
  address_line: string;
  city: string;
  province: string;
  postal_code: string | null;
  lat: number;
  lng: number;
  phone: string | null;
  website: string | null;
  languages: string[];
  notes: string | null;
  rite: string;
  source_url: string | null;
  last_verified_at: string | null;
  service: ParishService[];
  schedule_exception: ParishException[];
  schedule_season: ParishSeason[];
  upcoming: ParishOccurrence[];
  sources: PublicSource[];
}

/** A link shown in a parish's Sources section (all passed the latest weekly link check). */
export interface PublicSource {
  kind: 'website' | 'website_schedule' | 'bulletin_listing' | 'bulletin';
  url: string;
  label: string | null;
  bulletin_date: string | null;
  checked_at: string | null;
}

export function fetchParish(slug: string): Promise<Cached<ParishDetail>> {
  return withOfflineCache(`parish:v7:${slug}`, async () => {
    const { data, error } = await supabase
      .from('parish')
      .select(
        `id, slug, name, address_line, city, province, postal_code, lat, lng, phone, website, languages,
         notes, rite, source_url, last_verified_at,
         service ( id, type, rrule, start_local, duration_min, language, notes, is_vigil, by_appointment,
                   source_url, source_type, source_date, last_verified_at, confidence, rite, form, season_id,
                   valid_from, valid_until, anchor_service_id, anchor_relation ),
         schedule_season ( id, name, occasion, start_date, end_date, replaces_regular, replaced_types ),
         schedule_exception ( id, kind, start_date, end_date, start_local, service_type, reason, source_url )`,
      )
      .eq('slug', slug)
      .single();
    if (error) throw error;
    const now = new Date().toISOString();
    const occ = await supabase
      .from('service_occurrence')
      .select('id, type, language, starts_at, ends_at, local_date, local_start, local_end, note')
      .eq('parish_id', data.id)
      .gt('ends_at', now)
      .order('starts_at')
      .limit(6);
    if (occ.error) throw occ.error;
    // Only links that passed the latest weekly check, plus the newest dated bulletin.
    const src = await supabase
      .from('parish_public_sources')
      .select('kind, url, label, bulletin_date, checked_at')
      .eq('parish_id', data.id);
    if (src.error) throw src.error;
    return {
      ...(data as Omit<ParishDetail, 'upcoming' | 'sources'>),
      upcoming: occ.data as ParishOccurrence[],
      sources: src.data as PublicSource[],
    };
  });
}

export interface FavouriteNext {
  parish_id: string;
  type: ServiceType;
  starts_at: string;
  ends_at: string;
  local_date: string;
  local_start: string;
  local_end: string;
}

/** The next occurrence (of any type, or of `type`) for each of several parishes. */
export function fetchNextForParishes(ids: string[], type: ServiceType | null): Promise<Cached<FavouriteNext[]>> {
  return withOfflineCache(`next:${[...ids].sort().join(',')}:${type ?? '*'}`, async () => {
    if (!ids.length) return [];
    let q = supabase
      .from('service_occurrence')
      .select('parish_id, type, starts_at, ends_at, local_date, local_start, local_end')
      .in('parish_id', ids)
      .gt('ends_at', new Date().toISOString())
      .order('starts_at')
      .limit(300);
    if (type) q = q.eq('type', type);
    const { data, error } = await q;
    if (error) throw error;
    const seen = new Set<string>();
    return (data as FavouriteNext[]).filter((r) => !seen.has(r.parish_id) && seen.add(r.parish_id));
  });
}

export type ReportKind = 'wrong_time' | 'missing_time' | 'cancelled' | 'closed' | 'other';

/** Sends a correction. No account and no location: only what the user typed. */
export async function submitCorrection(r: {
  parishId: string;
  kind: ReportKind;
  message: string;
  serviceId: string | null;
  email: string | null;
}): Promise<void> {
  const { error } = await supabase.rpc('submit_correction', {
    p_parish_id: r.parishId,
    p_kind: r.kind,
    p_message: r.message,
    p_service_id: r.serviceId,
    p_contact_email: r.email,
  });
  if (error) {
    // The database's reasons map to app strings: P0001 = too many open reports, 22023 = invalid message.
    throw new Error(
      error.code === 'P0001' ? t.report.tooMany : error.code === '22023' ? t.report.tooShort : t.errors.sendReport,
    );
  }
}

export interface DayScheduleRow {
  row_kind: 'service' | 'planned' | 'cancelled';
  occurrence_id: number | null;
  parish_id: string;
  parish_slug: string;
  parish_name: string;
  address_line: string;
  city: string;
  phone: string | null;
  website: string | null;
  lat: number;
  lng: number;
  distance_m: number;
  type: ServiceType | null;
  rite: string;
  form: 'ORDINARY' | 'EXTRAORDINARY' | null;
  language: string | null;
  local_date: string;
  local_start: string | null;
  local_end: string | null;
  starts_at: string | null;
  ends_at: string | null;
  is_special: boolean;
  special_kind: 'CANCELLED' | 'REPLACED' | 'ADDED' | null;
  reason: string | null;
  occasion: string | null;
  source_url: string | null;
  source_type: string | null;
  source_date: string | null;
  last_verified_at: string | null;
  verification_state: VerificationState;
  linked_relation: 'before' | 'after' | null;
  linked_mass_start: string | null;
}

/** Everything near the user on the given dates (e.g. Christmas Eve, Holy Week), with specials and cancellations. */
export function fetchDaySchedule(
  origin: Origin,
  from: string,
  to: string,
  type: ServiceType | null,
): Promise<Cached<Widened<DayScheduleRow>>> {
  return withOfflineCache(`v1:day:${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}:${from}:${to}:${type ?? '*'}`, () =>
    widen(NEARBY_RADII_KM, 3, async (radiusKm) => {
      const { data, error } = await supabase.rpc('day_schedule', {
        p_lat: origin.lat,
        p_lng: origin.lng,
        p_from: from,
        p_to: to,
        p_radius_km: radiusKm,
        p_types: type ? [type] : null,
        p_limit: 300,
      });
      if (error) throw error;
      return data as DayScheduleRow[];
    }),
  );
}

/** A parish's service in the shape the schedule helpers take, including the Mass it's linked to. */
export function toScheduleService(s: ParishService, all: ParishService[]): ScheduleService {
  const mass = s.anchor_service_id ? all.find((x) => x.id === s.anchor_service_id) : undefined;
  return {
    type: s.type, rrule: s.rrule, startLocal: s.start_local, durationMin: s.duration_min,
    language: s.language, notes: s.notes, isVigil: s.is_vigil, byAppointment: s.by_appointment,
    validFrom: s.valid_from, validUntil: s.valid_until,
    linked: s.anchor_relation && mass?.start_local ? { relation: s.anchor_relation, massStart: mass.start_local } : null,
  };
}

// ── Community groups and events ─────────────────────────────────────────────

/** Where a group or event is, and the parish it belongs to. */
interface CommunityBase {
  id: string;
  kind: ActivityKind;
  description: string | null;
  language: string | null;
  location_name: string | null;
  address: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  website: string | null;
  parish_id: string;
  parish_slug: string;
  parish_name: string;
  parish_address: string;
  parish_city: string;
  /** Only on detail pages (for calendar entries). */
  parish_timezone?: string;
  lat: number;
  lng: number;
  distance_m: number | null;
}

export interface CommunityGroup extends CommunityBase {
  name: string;
  rrule: string | null;
  start_local: string | null;
  duration_min: number;
  schedule_note: string | null;
  last_verified_at: string | null;
  /** The group's sign-up page (detail pages only). */
  join_url?: string | null;
}

export interface CommunityEvent extends CommunityBase {
  title: string;
  starts_on: string;
  start_local: string | null;
  ends_on: string | null;
  end_local: string | null;
  group_id: string | null;
  group_name: string | null;
  /** Detail pages only. */
  cost?: EventCost | null;
  cost_note?: string | null;
  rsvp_url?: string | null;
  rsvp_by?: string | null;
  details?: string | null;
}

export const COMMUNITY_RADII_KM = [25, 60, 150];
const ENOUGH_COMMUNITY = 3;

export function fetchNearbyGroups(origin: Origin, kind: ActivityKind | null): Promise<Cached<Widened<CommunityGroup>>> {
  return withOfflineCache(`v1:groups:${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}:${kind ?? '*'}`, () =>
    widen(COMMUNITY_RADII_KM, ENOUGH_COMMUNITY, async (radiusKm) => {
      const { data, error } = await supabase.rpc('nearby_groups', {
        p_lat: origin.lat, p_lng: origin.lng, p_radius_km: radiusKm, p_kinds: kind ? [kind] : null,
      });
      if (error) throw error;
      return data as CommunityGroup[];
    }),
  );
}

/** Events not over yet; `from`/`to` (local dates) keep those overlapping the window. */
export function fetchNearbyEvents(
  origin: Origin,
  kind: ActivityKind | null,
  window: { from: string; to: string } | null,
): Promise<Cached<Widened<CommunityEvent>>> {
  const w = window ? `${window.from}..${window.to}` : '*';
  return withOfflineCache(`v1:events:${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}:${kind ?? '*'}:${w}`, () =>
    widen(COMMUNITY_RADII_KM, ENOUGH_COMMUNITY, async (radiusKm) => {
      const { data, error } = await supabase.rpc('nearby_events', {
        p_lat: origin.lat, p_lng: origin.lng, p_radius_km: radiusKm, p_kinds: kind ? [kind] : null,
        p_from: window?.from ?? null, p_to: window?.to ?? null,
      });
      if (error) throw error;
      return data as CommunityEvent[];
    }),
  );
}

const PARISH_FIELDS = 'parish ( slug, name, address_line, city, lat, lng, timezone )';
type WithParish = { parish: { slug: string; name: string; address_line: string; city: string; lat: number; lng: number; timezone: string } };

function flattenParish<T extends WithParish & { parish_id: string }>(row: T) {
  const { parish, ...rest } = row;
  return {
    ...rest,
    parish_slug: parish.slug, parish_name: parish.name, parish_address: parish.address_line, parish_city: parish.city,
    parish_timezone: parish.timezone,
    lat: parish.lat, lng: parish.lng, distance_m: null,
  };
}

const GROUP_COLUMNS = `id, parish_id, name, kind, description, rrule, start_local, duration_min, schedule_note, language,
  location_name, address, contact_name, contact_email, contact_phone, website, join_url, last_verified_at`;
const EVENT_COLUMNS = `id, parish_id, group_id, title, kind, description, starts_on, start_local, ends_on, end_local, language,
  location_name, address, contact_name, contact_email, contact_phone, website, cost, cost_note, rsvp_url, rsvp_by, details,
  parish_group ( name )`;

type EventRowRaw = Omit<CommunityEvent, keyof CommunityBase | 'group_name'> &
  Pick<CommunityBase, 'id' | 'kind' | 'description' | 'language' | 'location_name' | 'address' | 'contact_name' | 'contact_email' | 'contact_phone' | 'website' | 'parish_id'> &
  WithParish & { parish_group: { name: string } | null };

function toEvent(row: EventRowRaw): CommunityEvent {
  const { parish_group, ...rest } = row;
  return { ...flattenParish(rest), group_name: parish_group?.name ?? null } as CommunityEvent;
}

/** A group with its upcoming events. */
export function fetchGroup(id: string): Promise<Cached<{ group: CommunityGroup; events: CommunityEvent[] }>> {
  return withOfflineCache(`v3:group:${id}`, async () => {
    const { data, error } = await supabase.from('parish_group').select(`${GROUP_COLUMNS}, ${PARISH_FIELDS}`).eq('id', id).single();
    if (error) throw error;
    const ev = await supabase
      .from('parish_event')
      .select(`${EVENT_COLUMNS}, ${PARISH_FIELDS}`)
      .eq('group_id', id)
      .order('starts_on')
      .order('start_local', { nullsFirst: true })
      .limit(20);
    if (ev.error) throw ev.error;
    return {
      group: flattenParish(data as unknown as CommunityGroup & WithParish) as CommunityGroup,
      events: (ev.data as unknown as EventRowRaw[]).map(toEvent),
    };
  });
}

export function fetchEvent(id: string): Promise<Cached<CommunityEvent>> {
  return withOfflineCache(`v3:event:${id}`, async () => {
    const { data, error } = await supabase.from('parish_event').select(`${EVENT_COLUMNS}, ${PARISH_FIELDS}`).eq('id', id).single();
    if (error) throw error;
    return toEvent(data as unknown as EventRowRaw);
  });
}

/** A parish's own groups and events, for its page. */
export function fetchParishCommunity(parishId: string): Promise<Cached<{ groups: CommunityGroup[]; events: CommunityEvent[] }>> {
  return withOfflineCache(`v3:parish-community:${parishId}`, () => loadParishCommunity(parishId));
}

async function loadParishCommunity(parishId: string): Promise<{ groups: CommunityGroup[]; events: CommunityEvent[] }> {
  const [g, e] = await Promise.all([
    supabase.from('parish_group').select(`${GROUP_COLUMNS}, ${PARISH_FIELDS}`).eq('parish_id', parishId).order('name'),
    supabase
      .from('parish_event')
      .select(`${EVENT_COLUMNS}, ${PARISH_FIELDS}`)
      .eq('parish_id', parishId)
      .order('starts_on')
      .order('start_local', { nullsFirst: true })
      .limit(20),
  ]);
  if (g.error) throw g.error;
  if (e.error) throw e.error;
  return {
    groups: (g.data as unknown as (CommunityGroup & WithParish)[]).map((r) => flattenParish(r) as CommunityGroup),
    events: (e.data as unknown as EventRowRaw[]).map(toEvent),
  };
}
