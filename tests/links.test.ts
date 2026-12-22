import { describe, expect, it } from "vitest";
import { actorGroups, connect, groupBy, relatedKinds, relationsOf, watchPath } from "../src/data/links";
import type { Film } from "../src/data/types";

const film = (id: string, o: Partial<Film> = {}): Film => ({
  id, title: id, year: 2000, director: [], cast: [], genres: [], inWatchlist: false, isFavorite: false,
  letterboxdUrl: "", position: [0, 0, 0], clusterPosition: [0, 0, 0], ...o,
});
const films = [
  film("shining", { year: 1980, director: ["Kubrick"], cast: ["Nicholson"], watchedDate: "2026-11-15", watchOrder: 2 }),
  film("odissea", { year: 1968, director: ["Kubrick"], watchedDate: "2025-03-27", watchOrder: 0 }),
  film("barry", { year: 1975, director: ["Kubrick"], inWatchlist: true }),
  film("cuculo", { year: 1975, director: ["Forman"], cast: ["Nicholson"], watchedDate: "2025-11-13", watchOrder: 1 }),
  film("climax", { year: 2018, director: ["Noé"], watchedDate: "2026-11-15", watchOrder: 3 }),
  film("fargo", { year: 1996, director: ["Joel", "Ethan"] }),
  film("grinta", { year: 2010, director: ["Joel", "Ethan"] }),
];
const seen = (i: number) => !films[i]!.inWatchlist;

describe("livelli", () => {
  it("raggruppa per regista in ordine di uscita, solo tra i film ammessi", () => {
    expect(groupBy(films, "director", 2, seen).find((g) => g.name === "Kubrick")!.films).toEqual([1, 0]);
    expect(groupBy(films, "director", 3, seen)).toEqual([]);
  });
  it("due co-registi danno una linea sola, più pesante", () => {
    const pairs = groupBy(films, "director", 2, (i) => i >= 5);
    expect(connect(pairs, () => [0, 0, 0])).toEqual([{ from: 5, to: 6, weight: 2, length: 0 }]);
  });
  it("lega ogni stella alla più vicina, non in ordine di elenco", () => {
    const x = [0, 10, 1, 11];
    const links = connect([{ name: "A", films: [0, 1, 2, 3] }], (i) => [x[i]!, 0, 0]);
    expect(links.map((l) => [l.from, l.to])).toEqual([[0, 2], [2, 1], [1, 3]]);
  });
  it("il percorso segue le date e, nello stesso giorno, l'ordine del diario", () => {
    expect(watchPath(films).map((i) => films[i]!.id)).toEqual(["odissea", "cuculo", "shining", "climax"]);
  });
});

describe("soglia degli attori", () => {
  it("sale quando i film sono tanti e scende quando sono pochi", () => {
    const cast = (count: number, films: number) =>
      Array.from({ length: count * films }, (_, i) => film(`${films}-${i}`, { cast: [`attore${films}-${i % count}`] }));
    const all = () => true;
    const crowded = actorGroups([...cast(300, 4), ...cast(20, 10)], all);
    expect(crowded).toHaveLength(20);
    expect(actorGroups(cast(5, 4), all)).toHaveLength(5);
  });
});

describe("collegamenti di un film", () => {
  it("trova regista (watchlist compresa), attori e vicini nel diario", () => {
    const r = relationsOf(films, 0);
    expect(r.directors).toEqual([{ name: "Kubrick", films: [1, 2] }]);
    expect(r.actors).toEqual([{ name: "Nicholson", films: [3] }]);
    expect([r.previous, r.next]).toEqual([3, 4]);
    expect([...relatedKinds(r)].sort()).toEqual([[1, "director"], [2, "director"], [3, "actor"], [4, "diary"]]);
  });
  it("un film senza diario non ha un prima né un dopo", () => {
    expect(relationsOf(films, 5)).toMatchObject({ previous: undefined, next: undefined });
    expect(relationsOf(films, 1).previous).toBeUndefined();
  });
});
