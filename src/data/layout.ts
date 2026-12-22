import { GENRES, mainGenre } from "./genres";
import type { Film, Vec3 } from "./types";

/**
 * Layout ad assi, curvato a spirale.
 *
 * Il tempo è l'asse lungo, i generi sono corsie parallele, il voto è l'altezza sopra o sotto
 * il disco. Una torsione attorno al centro trasforma l'asse del tempo nei due bracci della
 * galassia: il passato da una parte, il presente dall'altra.
 */

/** L'85% dei film è dal 2000 in poi: in scala lineare starebbero tutti ammassati in fondo. */
const YEAR_SCALE: [year: number, x: number][] = [
  [1920, -112],
  [1980, -72],
  [2000, -28],
  [2010, 8],
  [2026, 100],
];
/** Senza anno: quasi sempre film non ancora usciti, appena oltre il presente. */
const X_NO_YEAR = 104;
const HALF_LENGTH = 116;
const HALF_WIDTH = 58;
/** Torsione in radianti a distanza 100 dal centro. */
const TWIST = 1.15;

/** Sotto questo voto si scende, sopra si sale. */
const RATING_ZERO = 3.25;
const MAX_HEIGHT = 36;
const DISC_THICKNESS = 3.2;

const WATCHLIST_RADIUS = 128;

/** Numero pseudo-casuale in [-1, 1), sempre uguale per lo stesso seme (FNV-1a + mix finale). */
export function seeded(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  h ^= h >>> 16;
  return (h >>> 0) / 2 ** 31 - 1;
}

export function yearToX(year: number): number {
  let i = 1;
  while (i < YEAR_SCALE.length - 1 && year > YEAR_SCALE[i]![0]) i++;
  const [y0, x0] = YEAR_SCALE[i - 1]!;
  const [y1, x1] = YEAR_SCALE[i]!;
  return x0 + ((year - y0) / (y1 - y0)) * (x1 - x0);
}

/** Avvolge un punto del piano tempo/generi attorno al centro. */
export function twist(x: number, z: number): [x: number, z: number] {
  const angle = (TWIST * Math.hypot(x, z)) / 100;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [x * cos - z * sin, x * sin + z * cos];
}

type LayoutInput = Pick<Film, "id" | "year" | "rating" | "genres" | "inWatchlist">;

export function axisPosition(film: LayoutInput): Vec3 {
  const uniform = (axis: string) => seeded(`${film.id}:${axis}`);
  // Somma di tre valori: si addensa attorno allo zero, come una campana.
  const bell = (axis: string) => uniform(`${axis}1`) + uniform(`${axis}2`) + uniform(`${axis}3`);

  const flatX = (film.year === null ? X_NO_YEAR : yearToX(film.year)) + bell("x") * 2.4;

  const lane = GENRES.indexOf(mainGenre(film.genres));
  const laneWidth = (2 * HALF_WIDTH) / (GENRES.length - 1);
  // Le corsie si stringono verso le estremità: il disco è un'ellisse, non un rettangolo.
  const taper = Math.sqrt(Math.max(0.12, 1 - (flatX / HALF_LENGTH) ** 2));
  const flatZ = (lane * laneWidth - HALF_WIDTH + bell("z") * laneWidth * 0.75) * taper;

  const [x, z] = twist(flatX, flatZ);

  if (film.inWatchlist) {
    // Stessa direzione che avrebbe da visto, ma sull'anello esterno.
    const angle = Math.atan2(z, x) + uniform("a") * 0.35;
    const radius = WATCHLIST_RADIUS + bell("r") * 5;
    return round([Math.cos(angle) * radius, bell("y") * 4, Math.sin(angle) * radius]);
  }

  return round([x, height(film.rating) + bell("y") * DISC_THICKNESS, z]);
}

export function height(rating: number | undefined): number {
  if (rating === undefined) return 0;
  const range = rating >= RATING_ZERO ? 5 - RATING_ZERO : RATING_ZERO - 0.5;
  return ((rating - RATING_ZERO) / range) * MAX_HEIGHT;
}

function round([x, y, z]: Vec3): Vec3 {
  const r = (n: number) => Math.round(n * 100) / 100;
  return [r(x), r(y), r(z)];
}
