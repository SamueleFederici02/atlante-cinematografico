import { describe, expect, it } from "vitest";
import { clusterPosition, placeClusters } from "../src/data/clusters";
import { matches, NO_FILTERS, type Filters } from "../src/data/filters";
import { buildIndex, search } from "../src/data/search";
import type { Film } from "../src/data/types";

let n = 0;
const film = (o: Partial<Film> = {}): Film => ({
  id: `f${n++}`, title: "Film", year: 1994, director: [], cast: [], genres: ["Dramma"],
  inWatchlist: false, isFavorite: false, letterboxdUrl: "", position: [0, 0, 0], clusterPosition: [0, 0, 0], ...o,
});
const passes = (f: Film, filters: Partial<Filters>) => matches(f, { ...NO_FILTERS, ...filters });

describe("filtri", () => {
  it("senza filtri passa tutto", () => {
    expect(passes(film({ inWatchlist: true, year: null, genres: [] }), {})).toBe(true);
  });
  it("il decennio comprende dal primo all'ultimo anno", () => {
    const decades = new Set([1990]);
    expect([1989, 1990, 1999, 2000].map((year) => passes(film({ year }), { decades }))).toEqual([false, true, true, false]);
    expect(passes(film({ year: null }), { decades })).toBe(false);
  });
  it("il genere è quello principale", () => {
    const genres = new Set(["Crime"] as const);
    expect(passes(film({ genres: ["Crime", "Dramma"] }), { genres })).toBe(true);
    expect(passes(film({ genres: ["Dramma", "Crime"] }), { genres })).toBe(false);
  });
  it("il voto minimo include il valore ed esclude i film senza voto", () => {
    expect([3.5, 4, undefined].map((rating) => passes(film({ rating }), { minRating: 4 }))).toEqual([false, true, false]);
  });
  it("combina preferiti, watchlist e persone", () => {
    expect(passes(film(), { onlyFavorites: true })).toBe(false);
    expect(passes(film({ inWatchlist: true }), { showWatchlist: false })).toBe(false);
    expect(passes(film({ director: ["A", "B"] }), { person: { role: "director", name: "B" } })).toBe(true);
    expect(passes(film({ director: ["A"] }), { person: { role: "cast", name: "A" } })).toBe(false);
    expect(passes(film({ director: ["A"], year: 1970 }), { person: { role: "director", name: "A" }, decades: new Set([1990]) })).toBe(false);
  });
});

describe("ricerca", () => {
  const index = buildIndex([
    film({ title: "Amélie", director: ["Jean-Pierre Jeunet"] }),
    film({ title: "The Godfather", italianTitle: "Il padrino", director: ["Francis Ford Coppola"] }),
    film({ title: "The Godfather Part II", italianTitle: "Il padrino - Parte II", director: ["Francis Ford Coppola"] }),
    film({ title: "Somewhere", director: ["Sofia Coppola"] }),
  ]);
  const names = (q: string) => search(index, q).map((r) => (r.kind === "film" ? r.film.title : `${r.name} (${r.count})`));

  it("ignora accenti e maiuscole", () => expect(names("AMELIE")).toEqual(["Amélie"]));
  it("trova dal titolo italiano, prima la corrispondenza esatta", () => {
    expect(names("il padrino")).toEqual(["The Godfather", "The Godfather Part II"]);
  });
  it("trova i registi dal cognome, prima quello con più film", () => {
    expect(names("coppola")).toEqual(["Francis Ford Coppola (2)", "Sofia Coppola (1)"]);
  });
  it("non trova pezzi interni di parola né ricerche vuote", () => {
    expect(names("father")).toEqual([]);
    expect(names("  ")).toEqual([]);
  });
});

describe("grappoli", () => {
  const films = ["Dramma", "Crime", "Horror"].flatMap((genre, g) =>
    Array.from({ length: 90 - g * 30 }, (_, i) => film({ genres: [genre], director: [`${genre}${i % 20}`] })),
  );
  const clusters = placeClusters(films);
  it("non si sovrappongono", () => {
    for (const a of clusters) for (const b of clusters) {
      if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.radius + b.radius);
    }
  });
  it("tengono vicini i film dello stesso regista", () => {
    const [a, , b] = [films[0]!, films[1]!, films[20]!].map((f) => clusterPosition(f, clusters));
    expect(Math.hypot(a![0] - b![0], a![2] - b![2])).toBeLessThan(5);
  });
});
