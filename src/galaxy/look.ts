import type { Film } from "../data/types";

/** Quanto è grande e luminosa la stella di un film. */
export function starLook(film: Pick<Film, "rating" | "isFavorite" | "inWatchlist">) {
  if (film.inWatchlist) return { size: 3.4, light: 0.5 };
  if (film.isFavorite) return { size: 26, light: 1.25 };
  if (film.rating === undefined) return { size: 5.2, light: 0.62 };
  const t = (film.rating - 0.5) / 4.5;
  return { size: 3.4 + 9.5 * t ** 2, light: 0.3 + 0.8 * t ** 1.5 };
}
