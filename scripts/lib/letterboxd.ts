import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "csv-parse/sync";
import { normalizeText } from "../../src/data/text";

/** Quello che sappiamo di un film dal solo export Letterboxd. */
export interface LetterboxdFilm {
  id: string;
  title: string;
  year: number | null;
  rating?: number;
  watchedDate?: string;
  watchOrder?: number;
  watchCount?: number;
  inWatchlist: boolean;
  isFavorite: boolean;
  /** Assente nel JSON estratto dal sito: si ricava dopo da TMDB. */
  letterboxdUrl?: string;
}

export interface LetterboxdExport {
  films: LetterboxdFilm[];
  warnings: string[];
  /** true se gli anni mancano e i film visti sono in ordine di uscita (vedi years.ts). */
  needsYears: boolean;
}

type Row = Record<string, string>;

const filmKey = (row: Row) => `${row["Name"]}|${row["Year"]}`;

export function idFromUri(uri: string): string {
  const id = uri.trim().replace(/\/+$/, "").split("/").pop();
  if (!id) throw new Error(`URI Letterboxd non valido: "${uri}"`);
  return id;
}

function readCsv(dir: string, name: string, required: boolean): Row[] {
  const path = join(dir, name);
  if (!existsSync(path)) {
    if (required) {
      throw new Error(
        `Manca ${path}. Metti in quella cartella l'export Letterboxd estratto, oppure letterboxd-raw.json.`,
      );
    }
    return [];
  }
  return parse(readFileSync(path), { columns: true, bom: true, skip_empty_lines: true, trim: true });
}

/** Usa l'export ufficiale se c'è, altrimenti il JSON estratto dal sito. */
export function readSource(dir: string): LetterboxdExport {
  const json = join(dir, "letterboxd-raw.json");
  if (!isOfficialExport(dir) && existsSync(json)) return readRawJson(json);
  return readExport(dir);
}

function isOfficialExport(dir: string): boolean {
  const path = join(dir, "watched.csv");
  return existsSync(path) && readFileSync(path, "utf8").split("\n", 1)[0]!.includes("Letterboxd URI");
}

export function readExport(dir: string): LetterboxdExport {
  const watched = readCsv(dir, "watched.csv", true);
  const ratings = readCsv(dir, "ratings.csv", false);
  const diary = readCsv(dir, "diary.csv", false);
  const watchlist = readCsv(dir, "watchlist.csv", false);
  const profile = readCsv(dir, "profile.csv", false);

  const films = new Map<string, LetterboxdFilm>();
  const warnings: string[] = [];

  const upsert = (row: Row, inWatchlist: boolean): LetterboxdFilm => {
    const url = row["Letterboxd URI"] ?? "";
    const id = idFromUri(url);
    let film = films.get(id);
    if (!film) {
      film = {
        id,
        title: row["Name"] ?? "",
        year: row["Year"] ? Number(row["Year"]) : null,
        inWatchlist,
        isFavorite: false,
        letterboxdUrl: url,
      };
      films.set(id, film);
    }
    return film;
  };

  // La colonna "Date" è il giorno del log, non della visione: non la usiamo.
  for (const row of watched) upsert(row, false);
  for (const row of ratings) {
    const film = upsert(row, false);
    film.rating = row["Rating"] ? Number(row["Rating"]) : undefined;
  }

  // Nel diario l'URI è quello della singola visione, non del film: si abbina per titolo e anno.
  const byKey = new Map<string, LetterboxdFilm[]>();
  for (const film of films.values()) {
    const key = `${film.title}|${film.year ?? ""}`;
    byKey.set(key, [...(byKey.get(key) ?? []), film]);
  }
  for (const [order, row] of diary.entries()) {
    const matches = byKey.get(filmKey(row)) ?? [];
    const film = matches[0];
    if (!film || matches.length > 1) {
      const why = film ? "due film con lo stesso titolo e anno" : "non è tra i film visti";
      warnings.push(`Diario: "${row["Name"]}" (${row["Year"]}) ignorato, ${why}.`);
      continue;
    }
    film.watchCount = (film.watchCount ?? 0) + 1;
    const date = row["Watched Date"];
    if (date && (!film.watchedDate || date < film.watchedDate)) {
      film.watchedDate = date;
      film.watchOrder = order;
    }
  }

  let alreadySeen = 0;
  for (const row of watchlist) {
    if (!upsert(row, true).inWatchlist) alreadySeen++;
  }
  if (alreadySeen > 0) {
    warnings.push(`${alreadySeen} film in watchlist risultano già visti: contano come visti.`);
  }

  const favorites = (profile[0]?.["Favorite Films"] ?? "").split(",").filter((s) => s.trim());
  for (const uri of favorites) {
    const film = films.get(idFromUri(uri));
    if (film) film.isFavorite = true;
    else warnings.push(`Preferito ${uri.trim()} non trovato tra i film.`);
  }

  return { films: [...films.values()], warnings, needsYears: false };
}

interface RawJson {
  profile: { films: number; watchlist: number; ratings: number; diary: number; favorites: string[] };
  /** Dal più recente al più vecchio per data di uscita. */
  watched: { title: string; rating: number | null }[];
  watchlist: { title: string }[];
  diary: { title: string; date: string }[];
}

export function readRawJson(path: string): LetterboxdExport {
  const raw = JSON.parse(readFileSync(path, "utf8")) as RawJson;
  const warnings: string[] = [];
  const ids = new Set<string>();

  const uniqueId = (title: string): string => {
    const base = normalizeText(title).replaceAll(" ", "-") || "film";
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    return id;
  };

  // Dal più vecchio: aggiungendo un nuovo "Aladdin" gli id di quelli già presenti non cambiano.
  const watched = raw.watched.toReversed().map(
    ({ title, rating }): LetterboxdFilm => ({
      id: uniqueId(title),
      title,
      year: null,
      rating: rating ?? undefined,
      inWatchlist: false,
      isFavorite: false,
    }),
  );
  const watchlist = raw.watchlist.map(
    ({ title }): LetterboxdFilm => ({
      id: uniqueId(title),
      title,
      year: null,
      inWatchlist: true,
      isFavorite: false,
    }),
  );
  watched.reverse();

  const findOne = (title: string, where: string): LetterboxdFilm | undefined => {
    const matches = watched.filter((f) => f.title === title);
    if (matches.length === 1) return matches[0];
    const why = matches.length ? "più film con lo stesso titolo" : "non è tra i film visti";
    warnings.push(`${where}: "${title}" ignorato, ${why}.`);
    return undefined;
  };
  for (const [index, { title, date }] of raw.diary.entries()) {
    const film = findOne(title, "Diario");
    if (!film) continue;
    film.watchCount = (film.watchCount ?? 0) + 1;
    // Il diario va dal più recente al più vecchio: a parità di giorno vince l'ultimo letto.
    if (!film.watchedDate || date <= film.watchedDate) {
      film.watchedDate = date;
      film.watchOrder = raw.diary.length - 1 - index;
    }
  }
  for (const title of raw.profile.favorites) {
    const film = findOne(title, "Preferiti");
    if (film) film.isFavorite = true;
  }

  const checks: [string, number, number][] = [
    ["film", raw.profile.films, watched.length],
    ["watchlist", raw.profile.watchlist, watchlist.length],
    ["voti", raw.profile.ratings, watched.filter((f) => f.rating !== undefined).length],
    ["diario", raw.profile.diary, raw.diary.length],
  ];
  for (const [name, expected, actual] of checks) {
    if (expected !== actual) warnings.push(`Il profilo dice ${expected} (${name}), il file ne ha ${actual}.`);
  }
  return { films: [...watched, ...watchlist], warnings, needsYears: true };
}
