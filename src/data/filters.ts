import { mainGenre, type Genre } from "./genres";
import type { Film } from "./types";

/** Un regista o un attore, nel ruolo in cui lo si è scelto. */
export interface Person {
  role: "director" | "cast";
  name: string;
}

export interface Filters {
  /** Vuoto = tutti. Un decennio è il suo primo anno: 1970. */
  decades: ReadonlySet<number>;
  /** Vuoto = tutti. Conta il genere principale, lo stesso che dà il colore. */
  genres: ReadonlySet<Genre>;
  /** 0 = qualsiasi, anche senza voto. */
  minRating: number;
  onlyFavorites: boolean;
  showWatchlist: boolean;
  person?: Person;
}

export const NO_FILTERS: Filters = {
  decades: new Set(),
  genres: new Set(),
  minRating: 0,
  onlyFavorites: false,
  showWatchlist: true,
};

export const decadeOf = (year: number) => Math.floor(year / 10) * 10;

export function matches(film: Film, filters: Filters): boolean {
  if (film.inWatchlist && !filters.showWatchlist) return false;
  if (filters.onlyFavorites && !film.isFavorite) return false;
  if (filters.minRating > 0 && (film.rating ?? 0) < filters.minRating) return false;
  if (filters.genres.size > 0 && !filters.genres.has(mainGenre(film.genres))) return false;
  if (filters.decades.size > 0 && (film.year === null || !filters.decades.has(decadeOf(film.year)))) {
    return false;
  }
  if (filters.person && !film[filters.person.role].includes(filters.person.name)) return false;
  return true;
}

export function isFiltering(f: Filters): boolean {
  return (
    f.decades.size > 0 ||
    f.genres.size > 0 ||
    f.minRating > 0 ||
    f.onlyFavorites ||
    !f.showWatchlist ||
    f.person !== undefined
  );
}

export function toggled<T>(set: ReadonlySet<T>, value: T): Set<T> {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
}
