import { t } from '@parish/shared/strings';
import type { ScheduleService } from '@parish/shared/display';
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
