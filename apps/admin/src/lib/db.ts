import { createClient } from '@supabase/supabase-js';
import type { ActivityKind, EventCost } from '@parish/shared/community';
import type { ExceptionKind, ServiceType } from '@parish/shared/types';
import type { AccountStatus } from './auth-context';
import { siteUrl } from './site';

export type SourceType = 'bulletin' | 'website' | 'parish_dashboard' | 'user_report' | 'manual' | 'diocesan_directory';
export type Rite = 'ROMAN' | 'BYZANTINE' | 'MARONITE' | 'CHALDEAN' | 'SYRO_MALABAR' | 'SYRO_MALANKARA' | 'ARMENIAN' | 'COPTIC' | 'OTHER';
export type LiturgicalForm = 'ORDINARY' | 'EXTRAORDINARY';
export type Occasion = 'HOLY_WEEK' | 'TRIDUUM' | 'EASTER' | 'CHRISTMAS' | 'HOLY_DAY' | 'ASH_WEDNESDAY' | 'SUMMER' | 'OTHER';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configError = !url || !anonKey ? 'Not configured. From the project folder run: npm run admin' : null;

export const supabase = createClient(url ?? 'http://invalid.localhost', anonKey ?? 'missing');

export type DioceseKind = 'archdiocese' | 'diocese' | 'eparchy' | 'archeparchy' | 'exarchate' | 'ordinariate';

export interface Diocese {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  directory_url: string | null;
  kind: DioceseKind;
  rite: Rite;
  /** The archdiocese (or archeparchy) it belongs to; null at the top. */
  parent_id: string | null;
  country: string;
  /** Province or territory, e.g. 'ON'. */
  region: string | null;
  website: string | null;
}

export interface ParishRow {
  id: string;
  diocese_id: string;
  slug: string;
  name: string;
  address_line: string;
  city: string;
  province: string;
  postal_code: string | null;
  country: string;
  lat: number;
  lng: number;
  phone: string | null;
  website: string | null;
  email: string | null;
  timezone: string;
  languages: string[];
  notes: string | null;
  is_active: boolean;
  source_url: string | null;
  last_verified_at: string | null;
}

export interface ServiceRow {
  id: string;
  parish_id: string;
  type: ServiceType;
  rrule: string | null;
  start_local: string | null;
  duration_min: number;
  language: string | null;
  notes: string | null;
  is_vigil: boolean;
  by_appointment: boolean;
  valid_from: string | null;
  valid_until: string | null;
  source_url: string | null;
  source_snippet: string | null;
  last_verified_at: string | null;
  confidence: number | null;
  status: 'live' | 'pending' | 'retired';
  source_type: SourceType;
  source_date: string | null;
  rite: Rite | null;
  form: LiturgicalForm | null;
  season_id: string | null;
  /** Set when the time follows or precedes a Mass; the database then works out start and length. */
  anchor_service_id: string | null;
  anchor_relation: 'before' | 'after' | null;
  anchor_offset_min: number | null;
  end_local: string | null;
}

export interface SeasonRow {
  id: string;
  parish_id: string;
  name: string;
  occasion: Occasion | null;
  start_date: string;
  end_date: string;
  replaces_regular: boolean;
  replaced_types: ServiceType[] | null;
  notes: string | null;
  source_url: string | null;
  source_type: SourceType;
  source_date: string | null;
  last_verified_at: string | null;
}

export interface ExceptionRow {
  id: string;
  parish_id: string;
  service_id: string | null;
  kind: ExceptionKind;
  start_date: string;
  end_date: string;
  start_local: string | null;
  duration_min: number | null;
  service_type: ServiceType | null;
  language: string | null;
  reason: string | null;
  source_url: string | null;
  source_type: SourceType;
  source_date: string | null;
  last_verified_at: string | null;
  occasion: Occasion | null;
}

export interface OverviewRow {
  id: string;
  slug: string;
  name: string;
  city: string;
  province: string;
  is_active: boolean;
  phone: string | null;
  updated_at: string;
  diocese_name: string;
  diocese_slug: string;
  live_services: number;
  confession_services: number;
  oldest_verified_at: string | null;
  kind: 'parish' | 'mission' | 'community' | 'chaplaincy' | 'shrine';
  rite: Rite;
  last_verified_at: string | null;
  verification_state: 'fresh' | 'ok' | 'stale' | 'never';
  location_verified: boolean;
  region: string | null;
  zone: string | null;
  open_reports: number;
}

/** Throws a readable error from a Supabase response. */
export function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export const PARISH_COLUMNS =
  'id, diocese_id, slug, name, address_line, city, province, postal_code, country, lat, lng, phone, website, email, timezone, languages, notes, is_active, source_url, last_verified_at';

/** EWKT for a geography point (PostGIS parses it on insert/update). */
export function point(lat: number, lng: number): string {
  return `SRID=4326;POINT(${lng} ${lat})`;
}

export function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export type SourceKind = 'bulletin_pdf' | 'bulletin_listing' | 'website_schedule' | 'website' | 'diocesan_directory' | 'social';

export interface SourceRow {
  id: string;
  parish_id: string;
  kind: SourceKind;
  url: string | null;
  url_pattern: string | null;
  label: string | null;
  is_primary: boolean;
  confirmed: boolean;
  notes: string | null;
  last_checked_at: string | null;
  /** Weekly link check (see workers/ingest/src/pipeline). */
  health: SourceHealth;
  health_note: string | null;
  health_checked_at: string | null;
  final_url: string | null;
  platform: string | null;
  found_by: string | null;
  confidence: number | null;
}

export type SourceHealth = 'unchecked' | 'ok' | 'fixed' | 'broken' | 'moved' | 'not_parish' | 'stale';

export interface PipelineRun {
  id: number;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'done' | 'failed';
  totals: {
    parishes?: number;
    failed?: number;
    links?: Record<string, number>;
    bulletins?: Record<string, number>;
    rediscover?: number;
  };
  report: string | null;
}

export interface QueueRow {
  id: string;
  slug: string;
  name: string;
  city: string;
  kind: string;
  rite: Rite;
  region: string | null;
  zone: string | null;
  diocese_name: string;
  last_verified_at: string | null;
  verification_state: 'fresh' | 'ok' | 'stale' | 'never';
  has_times: boolean;
  open_reports: number;
  primary_source_id: string | null;
  priority: number;
  reason: string;
}

export interface ReportRow {
  id: string;
  parish_id: string;
  service_id: string | null;
  kind: 'wrong_time' | 'missing_time' | 'cancelled' | 'closed' | 'other';
  message: string;
  contact_email: string | null;
  status: 'new' | 'accepted' | 'rejected' | 'duplicate';
  moderator_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface CoverageRow {
  diocese_id: string;
  diocese_name: string;
  diocese_rite: Rite;
  parishes: number;
  with_times: number;
  with_confirmed_source: number;
  verified_7d: number;
  verified_30d: number;
  unverified: number;
  pin_unchecked: number;
}

/** Current time as ISO text, for timestamps written from event handlers. */
export function nowIso(): string {
  return new Date().toISOString();
}

export type ParishRole = 'pastor' | 'parish_secretary' | 'office_staff' | 'volunteer' | 'other';

export interface AccountRow {
  id: string;
  user_id: string | null;
  email: string;
  full_name: string | null;
  phone: string | null;
  parish_role: ParishRole | null;
  role: 'admin' | 'parish_manager' | 'organizer';
  status: Exclude<AccountStatus, 'none'>;
  status_reason: string | null;
  status_changed_at: string;
  may_reapply: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface InviteRow {
  id: string;
  account_id: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
}

/** The link someone opens to accept an invite (shown to the admin once; emailed from phase 4). */
export function inviteLink(token: string): string {
  return siteUrl(`invite/${token}`);
}

/** A parish group (Knights of Columbus, Bible study…): meets regularly. */
export interface GroupRow {
  id: string;
  /** A parish's own group; or, for an organizer's group, the parish it's connected to (if any). */
  parish_id: string | null;
  /** 'parish': run by the parish's managers. 'organizer': run by organizer accounts, with its own place. */
  run_by: 'parish' | 'organizer';
  name: string;
  /** The main type (= kinds[0]); kept in step by the database. */
  kind: ActivityKind;
  /** Every type, main first (1 to 5). The app lists the group under each. */
  kinds: ActivityKind[];
  description: string | null;
  rrule: string | null;
  start_local: string | null;
  duration_min: number;
  schedule_note: string | null;
  language: string | null;
  location_name: string | null;
  address: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  website: string | null;
  join_url: string | null;
  /** Invitation link to the group's chat (WhatsApp, Telegram…). */
  chat_url: string | null;
  /** The group's own logo in the group-logos bucket, or null for its type's symbol. */
  logo_path: string | null;
  /** The group's banner (3:1) in the group-logos bucket, across the top of its page; null for none. */
  banner_path: string | null;
  /** Shown in the app's Groups tab. False: only by link, its events, or its parish's page. */
  in_feed: boolean;
  city: string | null;
  /** Map pin (organizer groups). Write it as EWKT; read lat/lng. */
  location?: string | null;
  lat?: number | null;
  lng?: number | null;
  status: 'live' | 'pending' | 'retired';
  last_verified_at: string | null;
}

/** An organizer asking a parish to list their group on its page. */
export interface ConnectionRow {
  id: string;
  group_id: string;
  parish_id: string;
  message: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'withdrawn';
  decision_note: string | null;
  decided_at: string | null;
  created_at: string;
}

/** A point for a geography column. */
export const pinEwkt = (lat: number, lng: number) => `SRID=4326;POINT(${lng} ${lat})`;

/** A parish event (a retreat, a fish fry): has a date. Dates and times are parish-local. */
export interface EventRow {
  id: string;
  /** A parish's event; null for an organizer group's event. */
  parish_id: string | null;
  group_id: string | null;
  title: string;
  kind: ActivityKind;
  description: string | null;
  starts_on: string;
  start_local: string | null;
  ends_on: string | null;
  end_local: string | null;
  language: string | null;
  location_name: string | null;
  address: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  website: string | null;
  cost: EventCost | null;
  cost_note: string | null;
  rsvp_url: string | null;
  rsvp_by: string | null;
  details: string | null;
  city: string | null;
  location?: string | null;
  lat?: number | null;
  lng?: number | null;
  status: 'live' | 'pending' | 'retired';
}
