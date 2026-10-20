import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { readJson, writeJson } from './storage';

/** Shown again only after the app has been away (closed or in the background) this long. */
export const WELCOME_AFTER_MS = 4 * 60 * 60 * 1000;
const KEY = 'lastSeenAt';

/**
 * Whether to show the welcome screen: on opening the app, and on coming back to it, when it
 * hasn't been used for WELCOME_AFTER_MS. Quick checks during the day skip it.
 * `dismiss` hides it; the time the app was last used is saved whenever it goes to the background.
 */
export function useWelcome(): { show: boolean; decided: boolean; dismiss: () => void } {
  const [show, setShow] = useState(false);
  // False until the saved time is read, so the app can keep the splash up instead of flashing.
  const [decided, setDecided] = useState(false);

  useEffect(() => {
    let awaySince: number | null = null;
    void readJson<number>(KEY).then((last) => {
      if (last === null || Date.now() - last >= WELCOME_AFTER_MS) setShow(true);
      setDecided(true);
      void writeJson(KEY, Date.now());
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (awaySince !== null && Date.now() - awaySince >= WELCOME_AFTER_MS) setShow(true);
        awaySince = null;
        void writeJson(KEY, Date.now());
      } else if (awaySince === null) {
        awaySince = Date.now();
        void writeJson(KEY, awaySince);
      }
    });
    return () => sub.remove();
  }, []);

  return { show, decided, dismiss: () => setShow(false) };
}
