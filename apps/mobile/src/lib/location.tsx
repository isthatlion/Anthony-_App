import * as Location from 'expo-location';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { looksLikePostal, lookupPostal, searchPlaces, type Place } from '@parish/shared/places';
import { readJson, writeJson } from './storage';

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
    throw new LocationError('Location is turned off for Parish Finder. You can type a postal code instead.');
  }
  const pos =
    (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000, requiredAccuracy: 500 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return {
    lat: roundCoord(pos.coords.latitude),
    lng: roundCoord(pos.coords.longitude),
    label: 'Your location',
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
 *  2. Street address / intersection → the phone's own geocoder (Apple or Google).
 *     Text without digits that names a known neighbourhood or town skips this step.
 *  3. Neighbourhood / town → on-device table.
 */
export async function searchOrigin(query: string, near: { lat: number; lng: number } = DEFAULT_CENTRE): Promise<Origin> {
  const q = query.trim();
  if (!q) throw new LocationError('Type an address, postal code or neighbourhood.');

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
  }

  if (place) return fromPlace(place);
  if (Platform.OS === 'android' && !(await deviceGeocoderAvailable())) {
    throw new LocationError(
      'To search by street address on Android, allow location access. Or type a postal code (like M5B 1X5) or a neighbourhood.',
    );
  }
  throw new LocationError(`We couldn't find "${q}". Try a postal code (like M5B 1X5) or a neighbourhood name.`);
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
  clearError: () => void;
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
      setError(e instanceof LocationError ? e.message : "Couldn't get your location. Try a postal code instead.");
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
      clearError: () => setError(null),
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
