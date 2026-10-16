import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { checkSavedChanges, forgetSnapshot } from './changes';
import { readJson, writeJson } from './storage';

/** Saved on this device only. */
export interface Favourite {
  id: string;
  slug: string;
  name: string;
  address_line: string;
  city: string;
  phone: string | null;
  lat: number;
  lng: number;
}

const KEY = 'favourites';

interface FavState {
  favourites: Favourite[];
  isFavourite: (slug: string) => boolean;
  toggle: (p: Favourite) => void;
}

const Ctx = createContext<FavState | null>(null);

export function FavouritesProvider({ children }: { children: ReactNode }) {
  const [favourites, setFavourites] = useState<Favourite[]>([]);

  useEffect(() => {
    void readJson<Favourite[]>(KEY).then((f) => f && setFavourites(f));
  }, []);

  const toggle = useCallback((p: Favourite) => {
    setFavourites((cur) => {
      const adding = !cur.some((f) => f.slug === p.slug);
      const next = adding ? [...cur, p] : cur.filter((f) => f.slug !== p.slug);
      void writeJson(KEY, next);
      // Record what the schedule looks like now, so later changes can be pointed out.
      if (adding) void checkSavedChanges([p]);
      else void forgetSnapshot(p.slug);
      return next;
    });
  }, []);

  const value = useMemo<FavState>(
    () => ({ favourites, toggle, isFavourite: (slug) => favourites.some((f) => f.slug === slug) }),
    [favourites, toggle],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFavourites(): FavState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useFavourites outside FavouritesProvider');
  return v;
}
