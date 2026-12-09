import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CommunityEvent, CommunityGroup } from './api';
import { readJson, writeJson } from './storage';

/**
 * Groups and events saved on this device only. A copy of each is kept, so the Saved page works
 * offline; opening one loads it fresh.
 */
interface SavedCommunity {
  groups: CommunityGroup[];
  events: CommunityEvent[];
}

const KEY = 'saved-community:v1';

interface State extends SavedCommunity {
  isSavedGroup: (id: string) => boolean;
  isSavedEvent: (id: string) => boolean;
  toggleGroup: (g: CommunityGroup) => void;
  toggleEvent: (e: CommunityEvent) => void;
  clearAll: () => void;
}

const Ctx = createContext<State | null>(null);

export function SavedCommunityProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<SavedCommunity>({ groups: [], events: [] });

  useEffect(() => {
    void readJson<SavedCommunity>(KEY).then((s) => s && setSaved(s));
  }, []);

  const update = useCallback((fn: (cur: SavedCommunity) => SavedCommunity) => {
    setSaved((cur) => {
      const next = fn(cur);
      void writeJson(KEY, next);
      return next;
    });
  }, []);

  const toggleGroup = useCallback(
    (g: CommunityGroup) =>
      update((cur) => ({
        ...cur,
        groups: cur.groups.some((x) => x.id === g.id) ? cur.groups.filter((x) => x.id !== g.id) : [...cur.groups, g],
      })),
    [update],
  );
  const toggleEvent = useCallback(
    (e: CommunityEvent) =>
      update((cur) => ({
        ...cur,
        events: cur.events.some((x) => x.id === e.id) ? cur.events.filter((x) => x.id !== e.id) : [...cur.events, e],
      })),
    [update],
  );
  const clearAll = useCallback(() => update(() => ({ groups: [], events: [] })), [update]);

  const value = useMemo<State>(
    () => ({
      ...saved,
      isSavedGroup: (id) => saved.groups.some((g) => g.id === id),
      isSavedEvent: (id) => saved.events.some((e) => e.id === id),
      toggleGroup,
      toggleEvent,
      clearAll,
    }),
    [saved, toggleGroup, toggleEvent, clearAll],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSavedCommunity(): State {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSavedCommunity outside SavedCommunityProvider');
  return v;
}
