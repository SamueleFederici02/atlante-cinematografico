import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { assertValid, buildFilms } from "../scripts/lib/build";
import { readExport } from "../scripts/lib/letterboxd";
import { TmdbAuthError, TmdbClient, pickMatch, type Candidate } from "../scripts/lib/tmdb";

const EXPORT = "tests/fixtures/export";
const byId = <T extends { id: string }>(list: T[], id: string) => list.find((f) => f.id === id)!;

const MOVIES = [
  { id: 1, title: "Dead Poets Society", original_title: "Dead Poets Society", release_date: "1989-06-02" },
  { id: 2, title: 'The Good, the Bad and the "Test"', original_title: "Il buono", release_date: "1966-12-23" },
  { id: 3, title: "Amelie", original_title: "Le Fabuleux Destin", release_date: "2001-04-25" },
  { id: 4, title: "Solaris", original_title: "Солярис", release_date: "1972-03-20" },
  { id: 5, title: "Solaris", original_title: "Solaris", release_date: "2002-11-27" },
  { id: 7, title: "Twin", original_title: "Twin", release_date: "2000-01-01" },
];
const SERIES = [{ id: 50, name: "Chernobyl", original_name: "Chernobyl", first_air_date: "2019-05-06" }];

/** Finto TMDB: cerca per prima parola significativa, come una ricerca testuale larga. */
const fakeFetch = (async (input: string | URL | Request) => {
  const url = new URL(String(input));
  const [, , kind, id] = url.pathname.split("/");
  if (kind === "search") {
    const word = url.searchParams.get("query")!.split(/\W/)[0]!.toLowerCase().slice(0, 2);
    const year = url.searchParams.get("year");
    const pool = id === "tv" ? SERIES : MOVIES;
    const results = pool.filter((m) => {
      const title = ("title" in m ? m.title : m.name).toLowerCase().replace("the ", "");
      const date = "release_date" in m ? m.release_date : m.first_air_date;
      return title.startsWith(word) && (!year || date.startsWith(year));
    });
    return Response.json({ results });
  }
  const base = [...MOVIES, ...SERIES].find((m) => m.id === Number(id))!;
  return Response.json({
    ...base,
    runtime: 100,
    poster_path: "/p.jpg",
    genres: [{ id: 18 }, { id: 35 }],
    created_by: kind === "tv" ? [{ name: "Autore" }] : undefined,
    credits: {
      crew: kind === "tv" ? [] : [{ name: "Regista", job: "Director" }, { name: "X", job: "Writer" }],
      cast: ["a", "b", "c", "d", "e", "f"].map((name) => ({ name })),
    },
  });
}) as typeof fetch;

let cacheDir: string;
beforeEach(() => {
  cacheDir = mkdtempSync(join(tmpdir(), "atlante-"));
});

describe("lettura export Letterboxd", () => {
  const { films, warnings } = readExport(EXPORT);

  it("unisce visti, voti e watchlist senza doppioni", () => {
    expect(films).toHaveLength(9);
    expect(films.filter((f) => f.inWatchlist).map((f) => f.id)).toEqual(["bbb1"]);
    expect(byId(films, "aaa3").rating).toBe(4.5);
    expect(byId(films, "bbb1").year).toBeNull();
  });

  it("prende dal diario la prima visione e conta le rivisioni", () => {
    expect(byId(films, "aaa1")).toMatchObject({ watchedDate: "2021-02-28", watchCount: 2 });
  });

  it("non indovina quando due film hanno stesso titolo e anno", () => {
    expect(byId(films, "aaa7").watchedDate).toBeUndefined();
    expect(warnings.some((w) => w.includes("Twin"))).toBe(true);
  });

  it("riconosce i preferiti dal profilo", () => {
    expect(films.filter((f) => f.isFavorite).map((f) => f.id)).toEqual(["aaa1", "aaa3"]);
  });

  it("spiega cosa manca se la cartella è vuota", () => {
    expect(() => readExport("tests")).toThrow(/watched\.csv/);
  });
});

describe("abbinamento TMDB", () => {
  const c = (tmdbId: number, title: string, year: number, votes = 100): Candidate => ({
    tmdbId, title, year, votes, originalTitle: title, tmdbType: "movie",
  });

  it("distingue i remake dall'anno", () => {
    const m = pickMatch("Solaris", 1972, [c(5, "Solaris", 2002), c(4, "Solaris", 1972)]);
    expect(m).toMatchObject({ sure: true, candidate: { tmdbId: 4 } });
  });
  it("tollera un anno di differenza, non di più", () => {
    expect(pickMatch("X", 2000, [c(1, "X", 2001)])?.sure).toBe(true);
    expect(pickMatch("X", 2000, [c(1, "X", 2002)])).toBeNull();
  });
  it("segnala come incerti i pari merito e i titoli diversi", () => {
    expect(pickMatch("X", 2000, [c(1, "X", 2000), c(2, "X", 2000)])?.sure).toBe(false);
    expect(pickMatch("X", 2000, [c(1, "Y", 2000)])?.sure).toBe(false);
  });
  it("tra omonimi dello stesso anno si fida di quello molto più noto, ma non senza anno", () => {
    const list = [c(1, "X", 2000, 2), c(2, "X", 2000, 5000)];
    expect(pickMatch("X", 2000, list)).toMatchObject({ sure: true, candidate: { tmdbId: 2 } });
    expect(pickMatch("X", null, list)?.sure).toBe(false);
  });
  it("segnala un omonimo sconosciuto di un film noto con sottotitolo", () => {
    const list = [c(1, "Wake Up Dead Man", 2025, 0), c(2, "Wake Up Dead Man: A Knives Out Mystery", 2025, 3000)];
    expect(pickMatch("Wake Up Dead Man", 2025, list)?.sure).toBe(false);
  });
  it("segnala un film molto più noto uscito un anno prima o dopo", () => {
    expect(pickMatch("X", 2000, [c(1, "X", 2000, 2), c(2, "X", 2001, 5000)])?.sure).toBe(false);
  });
});

describe("costruzione di films.json", () => {
  const run = (overrides = {}) => {
    const tmdb = new TmdbClient("k", cacheDir, fakeFetch, 0);
    return buildFilms(readExport(EXPORT).films, overrides, tmdb).then((r) => ({ ...r, tmdb }));
  };

  it("tiene tutti i film, anche quelli senza match", async () => {
    const { films, issues } = await run();
    assertValid(films);
    expect(films).toHaveLength(9);
    expect(byId(films, "aaa6").tmdbId).toBeUndefined();
    expect(byId(issues, "aaa6").problem).toBe("non trovato su TMDB");
    expect(byId(films, "aaa3")).toMatchObject({ title: "Amélie", tmdbId: 3, genres: ["Dramma", "Commedia"] });
    expect(byId(films, "aaa3").cast).toHaveLength(5);
    expect(byId(films, "aaa4").tmdbId).toBe(4);
    expect(byId(films, "aaa5")).toMatchObject({ tmdbType: "tv", director: ["Autore"] });
    expect(issues.some((i) => i.problem.startsWith("stesso film TMDB"))).toBe(true);
  });

  it("alla seconda esecuzione usa la cache e dà lo stesso risultato", async () => {
    const first = await run({ aaa6: { skipTmdb: true }, bbb1: { skipTmdb: true } });
    const second = await run({ aaa6: { skipTmdb: true }, bbb1: { skipTmdb: true } });
    expect(first.tmdb.requests).toBeGreaterThan(0);
    expect(second.tmdb.requests).toBe(0);
    expect(JSON.stringify(second.films)).toBe(JSON.stringify(first.films));
  });

  it("applica le correzioni manuali", async () => {
    const { films, issues } = await run({ aaa6: { tmdbId: 5, set: { genres: ["Horror"] } } });
    expect(byId(films, "aaa6")).toMatchObject({ tmdbId: 5, genres: ["Horror"] });
    expect(issues.some((i) => i.id === "aaa6")).toBe(false);
  });

  it("non lascia dati privati del profilo nell'output", async () => {
    const { films } = await run();
    expect(JSON.stringify(films)).not.toContain("privata@example.com");
  });

  it("riprova dopo un 429 e si ferma subito con chiave errata", async () => {
    let calls = 0;
    const flaky = (async (u: string) =>
      ++calls === 1 ? new Response("", { status: 429 }) : fakeFetch(u)) as typeof fetch;
    const ok = new TmdbClient("k", cacheDir, flaky, 0);
    expect((await ok.findMatch("Solaris", 1972))?.sure).toBe(true);

    const denied = (async () => new Response("", { status: 401 })) as typeof fetch;
    const bad = new TmdbClient("k", join(cacheDir, "b"), denied, 0);
    await expect(buildFilms(readExport(EXPORT).films, {}, bad)).rejects.toThrow(TmdbAuthError);
  });
});
