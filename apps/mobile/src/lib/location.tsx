import * as Location from 'expo-location';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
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

const POSTAL = /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/;

/** Postal code or address → coordinates, using the phone's own geocoder. */
export async function searchOrigin(query: string): Promise<Origin> {
  const q = query.trim();
  if (!q) throw new LocationError('Type a postal code or an address.');
  if (Platform.OS === 'web') throw new LocationError('Address search is available in the mobile app.');
  const pretty = POSTAL.test(q) ? q.toUpperCase().replace(/^(...)[ -]?(...)$/, '$1 $2') : q;
  const lookup = POSTAL.test(q) ? `${pretty}, Canada` : q.includes(',') ? q : `${q}, Ontario, Canada`;
  let results: Location.LocationGeocodedLocation[] = [];
  try {
    results = await Location.geocodeAsync(lookup);
  } catch {
    if (Platform.OS === 'android') {
      throw new LocationError(
        'On Android, searching by postal code needs location permission. Tap "Use my location" to allow it.',
      );
    }
  }
  const first = results[0];
  if (!first) throw new LocationError(`We couldn't find "${q}". Check the postal code and try again.`);
  return { lat: roundCoord(first.latitude), lng: roundCoord(first.longitude), label: pretty, source: 'search' };
}

interface OriginState {
  origin: Origin | null;
  loaded: boolean;
  busy: boolean;
  error: string | null;
  /** Resolve to true on success; on failure `error` explains why. */
  locateMe: () => Promise<boolean>;
  search: (q: string) => Promise<boolean>;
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
      search: (q: string) => apply(() => searchOrigin(q)),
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
