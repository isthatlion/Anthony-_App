import * as Location from 'expo-location';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { looksLikePostal, lookupPostal, searchPlaces, type Place } from '@parish/shared/places';
import { t } from '@parish/shared/strings';
import { readJson, removeKey, writeJson } from './storage';

/** Where results are measured from. Always rounded to ~100 m before use or storage. */
export interface Origin {
  lat: number;
  lng: number;
  label: string;
  source: 'device' | 'search';
}

const STORAGE_KEY = 'origin';

/** 3 decimal places ≈ 110 m north–south: enough for "nearby", not enough to identify a home. */
export function roundCoord(x: number): number {
  return Math.round(x * 1000) / 1000;
}

export class LocationError extends Error {}

export async function deviceOrigin(): Promise<Origin> {
  let perm = await Location.getForegroundPermissionsAsync();
  if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) {
    throw new LocationError(t.location.deniedError);
  }
  const pos =
    (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000, requiredAccuracy: 500 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return {
    lat: roundCoord(pos.coords.latitude),
    lng: roundCoord(pos.coords.longitude),
    label: t.location.yourLocation,
    source: 'device',
  };
}

/**
 * Where to rank place-name suggestions from before the user has chosen any location.
 * After that, suggestions are ranked from their last location, so this only matters on
 * first use. Set to the first diocese served.
 */
const DEFAULT_CENTRE = { lat: 43.7, lng: -79.4 };

function fromPlace(p: Place): Origin {
  return { lat: roundCoord(p.lat), lng: roundCoord(p.lng), label: p.label, source: 'search' };
}

/**
 * Street address → coordinates where the phone's own geocoder isn't available: the web version
 * (Safari has none) and Android without location permission. Uses OpenStreetMap's address search
 * (Nominatim): only the typed text is sent, never the person's location, and only when they
 * press Search (no lookups while typing, as its usage policy asks). Results lean towards `near`.
 */
async function openStreetMapGeocode(q: string, near: { lat: number; lng: number }): Promise<{ lat: number; lng: number } | null> {
  const box = [near.lng - 1.5, near.lat + 1, near.lng + 1.5, near.lat - 1].join(',');
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({
    q, format: 'jsonv2', limit: '1', countrycodes: 'ca', viewbox: box, bounded: '0', 'accept-language': 'en',
  })}`;
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const [hit] = (await res.json()) as { lat: string; lon: string }[];
    return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
  } catch {
    return null;
  }
}

async function deviceGeocoderAvailable(): Promise<boolean> {
  if (Platform.OS === 'ios') return true;
  if (Platform.OS !== 'android') return false;
  // Android's geocoder needs location permission. Check without prompting.
  const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
  return !!perm?.granted;
}

/**
 * Typed search → coordinates. Order:
 *  1. Postal code → on-device table (private, offline, no permission needed).
 *  2. Street address / intersection → the phone's own geocoder (Apple or Google), or
 *     OpenStreetMap's address search where there is none (the web version, and Android
 *     without location permission). Text without digits that names a known neighbourhood or
 *     town skips this step.
 *  3. Neighbourhood / town → on-device table.
 */
export async function searchOrigin(query: string, near: { lat: number; lng: number } = DEFAULT_CENTRE): Promise<Origin> {
  const q = query.trim();
  if (!q) throw new LocationError(t.location.emptyQuery);

  const postal = lookupPostal(q);
  if (postal) return fromPlace(postal);
  if (looksLikePostal(q)) {
    throw new LocationError(`"${q}" isn't a complete postal code. Try something like M5B 1X5.`);
  }

  const [place] = searchPlaces(q, { limit: 1, near });
  if (place && !/\d/.test(q)) return fromPlace(place);

  if (await deviceGeocoderAvailable()) {
    const lookup = /,/.test(q) ? q : `${q}, Canada`;
    const results = await Location.geocodeAsync(lookup).catch(() => []);
    const first = results[0];
    if (first) return { lat: roundCoord(first.latitude), lng: roundCoord(first.longitude), label: q, source: 'search' };
  } else {
    const hit = await openStreetMapGeocode(q, near);
    if (hit) return { lat: roundCoord(hit.lat), lng: roundCoord(hit.lng), label: q, source: 'search' };
  }

  if (place) return fromPlace(place);
  throw new LocationError(t.location.notFound(q));
}

/** An address offered while typing ("100 Main Street · Brampton, ON"). */
export interface AddressSuggestion {
  label: string;
  /** Town and province, which tell apart the same address in different places. */
  detail: string;
  lat: number;
  lng: number;
}

const PROVINCE_CODES: Record<string, string> = {
  Ontario: 'ON', Quebec: 'QC', Québec: 'QC', 'British Columbia': 'BC', Alberta: 'AB', Manitoba: 'MB', Saskatchewan: 'SK',
  'Nova Scotia': 'NS', 'New Brunswick': 'NB', 'Newfoundland and Labrador': 'NL', 'Prince Edward Island': 'PE',
  Yukon: 'YT', 'Northwest Territories': 'NT', Nunavut: 'NU',
};

/**
 * Addresses (and named places) matching what's typed so far, from Photon, OpenStreetMap's
 * search-as-you-type service. Only the typed text is sent, never the person's location;
 * results lean towards `near` and are limited to Canada.
 */
export async function suggestAddresses(q: string, near: { lat: number; lng: number }, signal?: AbortSignal): Promise<AddressSuggestion[]> {
  const url = `https://photon.komoot.io/api/?${new URLSearchParams({
    q, limit: '8', lang: 'en', lat: String(roundCoord(near.lat)), lon: String(roundCoord(near.lng)), bbox: '-141,41.6,-52.6,83.2',
  })}`;
  try {
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      features: { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> }[];
    };
    const seen = new Set<string>();
    const out: AddressSuggestion[] = [];
    for (const f of data.features) {
      const p = f.properties;
      if (p.countrycode !== 'CA') continue;
      const street = p.street ? `${p.housenumber ? `${p.housenumber} ` : ''}${p.street}` : '';
      const label = p.name ?? street;
      if (!label) continue;
      const town = p.city ?? p.town ?? p.village ?? p.district ?? p.county ?? '';
      const detail = [p.name && street ? street : '', town, PROVINCE_CODES[p.state ?? ''] ?? p.state ?? ''].filter(Boolean).join(', ');
      const key = `${label}|${detail}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ label, detail, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] });
      if (out.length === 5) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** Suggestions while typing: a postal area, or matching neighbourhoods and towns. */
export function suggestPlaces(query: string, near: { lat: number; lng: number } | null): Place[] {
  const postal = lookupPostal(query);
  if (postal) return [postal];
  return searchPlaces(query, { limit: 5, near: near ?? DEFAULT_CENTRE });
}

interface OriginState {
  origin: Origin | null;
  loaded: boolean;
  busy: boolean;
  error: string | null;
  /** Resolve to true on success; on failure `error` explains why. */
  locateMe: () => Promise<boolean>;
  search: (q: string) => Promise<boolean>;
  choosePlace: (p: Place) => Promise<boolean>;
  /** An address picked from the suggestions: used exactly, no second lookup. */
  chooseAddress: (a: AddressSuggestion) => Promise<boolean>;
  clearError: () => void;
  /** Forget the saved starting point; the app asks again next time. */
  forget: () => void;
}

const Ctx = createContext<OriginState | null>(null);

export function OriginProvider({ children }: { children: ReactNode }) {
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback(async (get: () => Promise<Origin>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const o = await get();
      setOrigin(o);
      void writeJson(STORAGE_KEY, o);
      return true;
    } catch (e) {
      setError(e instanceof LocationError ? e.message : t.location.failed);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  // Restore the last origin instantly; refresh device location only if permission
  // was already granted (never prompt on launch).
  useEffect(() => {
    void (async () => {
      const saved = await readJson<Origin>(STORAGE_KEY);
      if (saved) setOrigin(saved);
      setLoaded(true);
      if (saved?.source === 'device' && Platform.OS !== 'web') {
        const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
        if (perm?.granted) {
          deviceOrigin()
            .then((o) => {
              setOrigin(o);
              void writeJson(STORAGE_KEY, o);
            })
            .catch(() => {});
        }
      }
    })();
  }, []);

  const value = useMemo<OriginState>(
    () => ({
      origin,
      loaded,
      busy,
      error,
      locateMe: () => apply(deviceOrigin),
      search: (q: string) => apply(() => searchOrigin(q, origin ?? DEFAULT_CENTRE)),
      choosePlace: (p: Place) => apply(async () => fromPlace(p)),
      chooseAddress: (a: AddressSuggestion) =>
        apply(async () => ({ lat: roundCoord(a.lat), lng: roundCoord(a.lng), label: a.detail ? `${a.label}, ${a.detail.split(', ').slice(-2).join(', ')}` : a.label, source: 'search' })),
      clearError: () => setError(null),
      forget: () => {
        setOrigin(null);
        void removeKey(STORAGE_KEY);
      },
    }),
    [origin, loaded, busy, error, apply],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOrigin(): OriginState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOrigin outside OriginProvider');
  return v;
}
