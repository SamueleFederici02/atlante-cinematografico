import { GENRES, mainGenre, type Genre } from "./genres";
import { height, seeded } from "./layout";
import type { Film, Vec3 } from "./types";

/**
 * Layout alternativo: un ammasso per genere, grande quanto i film visti.
 * Dentro ogni ammasso i film dello stesso regista stanno vicini. L'altezza resta il voto.
 */

export interface Cluster {
  genre: Genre;
  x: number;
  z: number;
  radius: number;
}

const RADIUS_PER_FILM = 1.9;
const GAP = 7;

type ClusterInput = Pick<Film, "id" | "rating" | "genres" | "director" | "inWatchlist">;

/** Dal più grande al più piccolo, ognuno nel posto libero più vicino al centro. */
export function placeClusters(films: ClusterInput[]): Cluster[] {
  const counts = new Map<Genre, number>(GENRES.map((g) => [g, 0]));
  for (const film of films) {
    const genre = mainGenre(film.genres);
    counts.set(genre, counts.get(genre)! + (film.inWatchlist ? 0.35 : 1));
  }
  const placed: Cluster[] = [];
  const sorted = [...counts].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  for (const [genre, count] of sorted) {
    const radius = 3 + RADIUS_PER_FILM * Math.sqrt(count);
    for (let step = 0; ; step++) {
      const distance = 0.35 * Math.sqrt(step) * 4;
      const angle = step * 2.399963; // angolo aureo: copre il piano in modo uniforme
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      if (placed.every((c) => Math.hypot(c.x - x, c.z - z) > c.radius + radius + GAP)) {
        placed.push({ genre, x, z, radius });
        break;
      }
    }
  }
  // Ricentra: il baricentro degli ammassi non coincide con il primo piazzato.
  const total = placed.reduce((sum, c) => sum + c.radius ** 2, 0);
  const cx = placed.reduce((sum, c) => sum + c.x * c.radius ** 2, 0) / total;
  const cz = placed.reduce((sum, c) => sum + c.z * c.radius ** 2, 0) / total;
  return placed.map((c) => ({ ...c, x: c.x - cx, z: c.z - cz }));
}

export function clusterPosition(film: ClusterInput, clusters: Cluster[]): Vec3 {
  const genre = mainGenre(film.genres);
  const cluster = clusters.find((c) => c.genre === genre)!;
  const group = film.director[0] ?? film.id;
  const angle = seeded(`${group}:angle`) * Math.PI;
  const spread = film.inWatchlist ? 1.12 : 0.94 * Math.sqrt((seeded(`${group}:radius`) + 1) / 2);
  const near = (axis: string, amount: number) => seeded(`${film.id}:c${axis}`) * amount;
  return [
    cluster.x + Math.cos(angle) * spread * cluster.radius + near("x", 1.7),
    (film.inWatchlist ? 0 : height(film.rating) * 0.7) + near("y", 3),
    cluster.z + Math.sin(angle) * spread * cluster.radius + near("z", 1.7),
  ].map((n) => Math.round(n * 100) / 100) as Vec3;
}
