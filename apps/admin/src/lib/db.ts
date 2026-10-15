import { createClient } from '@supabase/supabase-js';
import type { ExceptionKind, ServiceType } from '@parish/shared/types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configError = !url || !anonKey ? 'Not configured. From the project folder run: npm run admin' : null;

export const supabase = createClient(url ?? 'http://invalid.localhost', anonKey ?? 'missing');

export interface Diocese {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  directory_url: string | null;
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
