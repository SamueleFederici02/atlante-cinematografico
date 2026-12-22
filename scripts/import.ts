import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Film } from "../src/data/types";
import { assertValid, buildFilms, type Issue, type Overrides } from "./lib/build";
import { readSource } from "./lib/letterboxd";
import { TmdbClient } from "./lib/tmdb";
import { resolveYears } from "./lib/years";

const EXPORT_DIR = process.argv[2] ?? "data/letterboxd";
const OVERRIDES = "data/overrides.json";
const ISSUES = "data/da-correggere.json";
const CACHE_DIR = "data/cache/tmdb";
const OUTPUT_DIR = "public/data";
const OUTPUT = `${OUTPUT_DIR}/films.json`;

async function main() {
  const { films: source, warnings, needsYears } = readSource(EXPORT_DIR);

  if (existsSync(".env")) process.loadEnvFile(".env");
  const apiKey = process.env["TMDB_API_KEY"]?.trim();
  if (!apiKey) throw new Error("Manca TMDB_API_KEY: copia .env.example in .env e inserisci la chiave.");

  const overrides: Overrides = existsSync(OVERRIDES) ? JSON.parse(readFileSync(OVERRIDES, "utf8")) : {};
  const tmdb = new TmdbClient(apiKey, CACHE_DIR);

  if (needsYears) {
    console.log("Ricavo gli anni di uscita…");
    await resolveYears(source, tmdb);
  }
  console.log("Scarico i dati dei film…");
  const { films, issues } = await buildFilms(source, overrides, tmdb, (done) => {
    if (done % 100 === 0 || done === source.length) console.log(`  ${done}/${source.length}`);
  });
  assertValid(films);

  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(OUTPUT, JSON.stringify(films));
  writeFileSync(ISSUES, JSON.stringify(issues, null, 2));
  printReport(films, issues, warnings, tmdb.requests);
}

function printReport(films: Film[], issues: Issue[], warnings: string[], requests: number) {
  const seen = films.filter((f) => !f.inWatchlist);
  const count = (list: Film[], test: (f: Film) => unknown) => list.filter(test).length;
  const favorites = films.filter((f) => f.isFavorite).map((f) => f.title);

  const rows: [string, string | number][] = [
    ["Film visti", seen.length],
    ["  con voto", count(seen, (f) => f.rating !== undefined)],
    ["  nel percorso (dal diario)", count(seen, (f) => f.watchedDate)],
    ["Watchlist", films.length - seen.length],
    ["Preferiti", `${favorites.length}${favorites.length ? ` (${favorites.join(", ")})` : ""}`],
    ["Con dati TMDB", `${count(films, (f) => f.tmdbId)} su ${films.length}`],
    ["Da controllare", issues.length],
    ["Richieste a TMDB", requests],
  ];
  console.log("\n— Report —");
  for (const [name, value] of rows) console.log(`${name.padEnd(32)} ${value}`);
  for (const w of warnings) console.log(`! ${w}`);
  if (issues.length > 0) console.log(`\nDettagli in ${ISSUES}; le correzioni vanno in ${OVERRIDES}.`);
  console.log(`\nScritto ${OUTPUT}`);
}

main().catch((error: Error) => {
  console.error(`\nErrore: ${error.message}`);
  process.exitCode = 1;
});
