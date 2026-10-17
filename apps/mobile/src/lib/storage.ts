import AsyncStorage from '@react-native-async-storage/async-storage';

/** JSON helpers that never throw: storage can be unavailable or full. */
export async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Non-fatal: the app works without persistence.
  }
}

export interface Cached<T> {
  data: T;
  /** Set when the network failed and this is the last saved copy. */
  savedAt: number | null;
}

/**
 * Runs `fetcher` and saves the result for offline use. If the network fails, returns the
 * last saved copy (with its timestamp) so the app still shows something useful.
 */
export async function withOfflineCache<T>(key: string, fetcher: () => Promise<T>): Promise<Cached<T>> {
  const cacheKey = `cache:${key}`;
  try {
    const data = await fetcher();
    void writeJson(cacheKey, { data, at: Date.now() });
    return { data, savedAt: null };
  } catch (e) {
    const saved = await readJson<{ data: T; at: number }>(cacheKey);
    if (saved) return { data: saved.data, savedAt: saved.at };
    throw e;
  }
}

/** Removes every stored key starting with `prefix` (e.g. all offline copies). Never throws. */
export async function removeKeysWithPrefix(prefix: string): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  } catch {
    // Non-fatal.
  }
}

export async function removeKey(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // Non-fatal.
  }
}
