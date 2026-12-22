import type { Film, Vec3 } from "./types";

/** Un gruppo di film (indici nell'elenco) uniti da una persona. */
export interface Group {
  name: string;
  films: number[];
}

/** Una linea tra due film. `weight` cresce se li uniscono più persone. */
export interface Link {
  from: number;
  to: number;
  weight: number;
  length: number;
}

const MIN_DIRECTOR_FILMS = 2;
const MIN_ACTOR_FILMS = 3;
/** Oltre queste linee il livello degli attori diventa una ragnatela illeggibile. */
const MAX_ACTOR_LINKS = 500;

export type People = "director" | "cast";

/** Persone con almeno `min` film tra quelli ammessi, dalla più presente; i film dal più vecchio. */
export function groupBy(films: Film[], people: People, min: number, allowed: (i: number) => boolean): Group[] {
  const groups = new Map<string, number[]>();
  films.forEach((film, i) => {
    if (!allowed(i)) return;
    for (const name of new Set(film[people])) {
      const group = groups.get(name);
      if (group) group.push(i);
      else groups.set(name, [i]);
    }
  });
  return [...groups]
    .filter(([, members]) => members.length >= min)
    .map(([name, members]) => ({ name, films: members.sort(byYear(films)) }))
    .sort((a, b) => b.films.length - a.films.length || a.name.localeCompare(b.name));
}

const byYear = (films: Film[]) => (a: number, b: number) =>
  (films[a]!.year ?? 9999) - (films[b]!.year ?? 9999) || films[a]!.title.localeCompare(films[b]!.title);

/**
 * Unisce ogni gruppo come una costellazione: ogni film si lega al più vicino già collegato
 * (albero di copertura minimo). Le linee sono n-1 e il più corte possibile.
 */
export function connect(groups: Group[], position: (film: number) => Vec3): Link[] {
  const links = new Map<string, Link>();
  for (const { films } of groups) {
    const points = films.map(position);
    const distance = (a: number, b: number) =>
      Math.hypot(...points[a]!.map((value, axis) => value - points[b]![axis]!));
    const nearest = films.map((_, i) => ({ to: 0, distance: distance(i, 0) }));
    const missing = new Set(films.keys());
    missing.delete(0);
    while (missing.size > 0) {
      const next = [...missing].reduce((a, b) => (nearest[b]!.distance < nearest[a]!.distance ? b : a));
      missing.delete(next);
      const [from, to] = [films[nearest[next]!.to]!, films[next]!];
      const key = from < to ? `${from}-${to}` : `${to}-${from}`;
      const link = links.get(key);
      if (link) link.weight++;
      else links.set(key, { from, to, weight: 1, length: nearest[next]!.distance });
      for (const i of missing) {
        const d = distance(i, next);
        if (d < nearest[i]!.distance) nearest[i] = { to: next, distance: d };
      }
    }
  }
  return [...links.values()];
}

/** I film del diario, dalla prima visione all'ultima. Gli altri non hanno una data attendibile. */
export function watchPath(films: Film[], allowed: (i: number) => boolean = () => true): number[] {
  return films
    .flatMap((film, i) => (film.watchedDate && allowed(i) ? [i] : []))
    .sort((a, b) => {
      const [x, y] = [films[a]!, films[b]!];
      return x.watchedDate!.localeCompare(y.watchedDate!) || (x.watchOrder ?? 0) - (y.watchOrder ?? 0);
    });
}

export const directorGroups = (films: Film[], allowed: (i: number) => boolean) =>
  groupBy(films, "director", MIN_DIRECTOR_FILMS, allowed);

/** Solo gli attori più presenti: la soglia sale da sé finché le linee restano leggibili. */
export function actorGroups(films: Film[], allowed: (i: number) => boolean): Group[] {
  let groups = groupBy(films, "cast", MIN_ACTOR_FILMS, allowed);
  const links = () => groups.reduce((sum, g) => sum + g.films.length - 1, 0);
  for (let min = MIN_ACTOR_FILMS + 1; links() > MAX_ACTOR_LINKS; min++) {
    groups = groups.filter((g) => g.films.length >= min);
  }
  return groups;
}

export interface Relations {
  directors: Group[];
  actors: Group[];
  previous?: number;
  next?: number;
}

/** Tutto ciò che è collegato a un film, watchlist compresa. */
export function relationsOf(films: Film[], index: number): Relations {
  const film = films[index]!;
  const sharing = (people: People): Group[] =>
    film[people]
      .map((name) => ({
        name,
        films: films
          .flatMap((other, i) => (i !== index && other[people].includes(name) ? [i] : []))
          .sort(byYear(films)),
      }))
      .filter((group) => group.films.length > 0);
  const path = watchPath(films);
  const step = path.indexOf(index);
  return {
    directors: sharing("director"),
    actors: sharing("cast").sort((a, b) => b.films.length - a.films.length),
    previous: step > 0 ? path[step - 1] : undefined,
    next: step >= 0 ? path[step + 1] : undefined,
  };
}

export type RelationKind = "director" | "actor" | "diary";

/** Una sola linea per film collegato: il regista prevale sugli attori, gli attori sul diario. */
export function relatedKinds(relations: Relations): Map<number, RelationKind> {
  const kinds = new Map<number, RelationKind>();
  for (const i of [relations.previous, relations.next]) if (i !== undefined) kinds.set(i, "diary");
  for (const group of relations.actors) for (const i of group.films) kinds.set(i, "actor");
  for (const group of relations.directors) for (const i of group.films) kinds.set(i, "director");
  return kinds;
}
