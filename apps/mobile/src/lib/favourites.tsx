import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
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
      const next = cur.some((f) => f.slug === p.slug) ? cur.filter((f) => f.slug !== p.slug) : [...cur, p];
      void writeJson(KEY, next);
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
