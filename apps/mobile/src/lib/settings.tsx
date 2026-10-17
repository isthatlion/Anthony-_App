import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { formatDistance, formatRadius, type Units } from '@parish/shared/display';
import { readJson, writeJson } from './storage';

/** The results windows a search can start with. */
export type SearchWindow = 'now' | '2h' | 'today' | 'week';

/** App settings, kept on this phone only. */
export interface Settings {
  appearance: 'system' | 'light' | 'dark';
  /** null = Anthony's choice: "Today" for adoration, "This week" for everything else. */
  defaultWindow: SearchWindow | null;
  /** Language code that results start filtered to, or null for any language. */
  language: string | null;
  units: Units;
}

const DEFAULTS: Settings = { appearance: 'system', defaultWindow: null, language: null, units: 'km' };
const KEY = 'settings';

interface SettingsState {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  /** The colour scheme actually shown, after the Appearance setting. */
  scheme: 'light' | 'dark';
}

const Ctx = createContext<SettingsState | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const system = useColorScheme();

  useEffect(() => {
    void readJson<Partial<Settings>>(KEY).then((s) => s && setSettings({ ...DEFAULTS, ...s }));
  }, []);

  // On phones, also switch system-drawn parts (alerts, keyboard) to match.
  useEffect(() => {
    if (Platform.OS !== 'web') Appearance.setColorScheme?.(settings.appearance === 'system' ? 'unspecified' : settings.appearance);
  }, [settings.appearance]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((cur) => {
      const next = { ...cur, ...patch };
      void writeJson(KEY, next);
      return next;
    });
  }, []);

  const scheme = settings.appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : settings.appearance;
  const value = useMemo(() => ({ settings, update, scheme }), [settings, update, scheme]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): SettingsState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSettings outside SettingsProvider');
  return v;
}

/** Distance formatters in the user's chosen units. */
export function useDistance() {
  const { units } = useSettings().settings;
  return useMemo(
    () => ({ distance: (m: number) => formatDistance(m, units), radiusLabel: (km: number) => formatRadius(km, units) }),
    [units],
  );
}
