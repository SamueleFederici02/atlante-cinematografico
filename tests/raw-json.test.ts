import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertValid, buildFilms } from "../scripts/lib/build";
import { readSource } from "../scripts/lib/letterboxd";
import { TmdbClient } from "../scripts/lib/tmdb";
import { estimateYears, resolveYears } from "../scripts/lib/years";

const raw = {
  profile: { films: 6, watchlist: 1, ratings: 1, diary: 2, favorites: ["Coco"] },
  watched: [
    { title: "Robin Hood", rating: null },
    { title: "Coco", rating: 4.5 },
    { title: "Robin Hood", rating: null },
    { title: "Il Mistero", rating: null },
    { title: "Fargo", rating: null },
    { title: "Robin Hood", rating: null },
  ],
  watchlist: [{ title: "Papillon" }],
  diary: [
    { title: "Coco", date: "2026-02-02" },
    { title: "Coco", date: "2025-01-01" },
  ],
};
const dir = mkdtempSync(join(tmpdir(), "atlante-raw-"));
writeFileSync(join(dir, "letterboxd-raw.json"), JSON.stringify(raw));
// Un watched.csv ridotto (title,rating) accanto al JSON non va scambiato per l'export ufficiale.
writeFileSync(join(dir, "watched.csv"), "title,rating\nCoco,4.5\n");

const CATALOG = [
  { id: 10, title: "Robin Hood", release_date: "2010-05-12" },
  { id: 18, title: "Robin Hood", release_date: "2018-11-20" },
  { id: 73, title: "Robin Hood", release_date: "1973-11-08" },
  { id: 17, title: "Coco", release_date: "2017-10-27" },
  { id: 96, title: "Fargo", release_date: "1996-03-08" },
  { id: 1, title: "Papillon", release_date: "1973-12-13" },
  { id: 2, title: "Papillon", release_date: "2017-09-07" },
];
const fakeFetch = (async (input: string | URL | Request) => {
  const url = new URL(String(input));
  if (url.pathname.includes("/search/")) {
    const query = url.searchParams.get("query");
    const year = url.searchParams.get("year") ?? "";
    const isMovie = url.pathname.endsWith("/movie");
    return Response.json({
      results: CATALOG.filter((m) => isMovie && m.title === query && m.release_date.startsWith(year)),
    });
  }
  return Response.json(CATALOG.find((m) => url.pathname.endsWith(`/${m.id}`)));
}) as typeof fetch;

const years = (...list: number[]) => list.map((year) => ({ year, votes: 100 }));

describe("stima degli anni dall'ordine", () => {
  it("sceglie tra gli omonimi in base ai vicini", () => {
    expect(estimateYears([years(2010, 2018, 1973), years(2017), years(2010, 2018, 1973), years(1994), years(2010, 1973)])).toEqual(
      [2018, 2017, 2010, 1994, 1973],
    );
  });
  it("ignora un titolo abbinato a un film fuori posto", () => {
    expect(estimateYears([years(2015), years(2014), years(1920), years(2014), years(2013)])[2]).toBe(2014);
  });
  it("non si rompe senza candidati", () => {
    expect(estimateYears([[], []])).toEqual([null, null]);
    expect(estimateYears([])).toEqual([]);
  });
});

describe("import da letterboxd-raw.json", () => {
  it("abbina gli omonimi giusti, conserva diario e preferiti, segnala la watchlist ambigua", async () => {
    const { films: source, needsYears, warnings } = readSource(dir);
    expect(needsYears).toBe(true);
    expect(warnings).toEqual([]);
    const tmdb = new TmdbClient("k", join(dir, "cache"), fakeFetch, 0);
    await resolveYears(source, tmdb);
    const { films, issues } = await buildFilms(source, {}, tmdb);
    assertValid(films);

    const get = (id: string) => films.find((f) => f.id === id)!;
    expect([get("robin-hood").tmdbId, get("robin-hood-2").tmdbId, get("robin-hood-3").tmdbId]).toEqual([73, 10, 18]);
    expect(get("coco")).toMatchObject({
      year: 2017, isFavorite: true, watchedDate: "2025-01-01", watchCount: 2,
      letterboxdUrl: "https://letterboxd.com/tmdb/17/",
    });
    expect(get("il-mistero").letterboxdUrl).toBe("https://letterboxd.com/search/films/Il%20Mistero/");
    expect(issues.map((i) => i.id).sort()).toEqual(["il-mistero", "papillon"]);
  });
});
