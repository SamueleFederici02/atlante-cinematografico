import { clusterPosition, placeClusters } from "../../src/data/clusters";
import { axisPosition } from "../../src/data/layout";
import type { Film } from "../../src/data/types";
import type { LetterboxdFilm } from "./letterboxd";
import { TmdbAuthError, type Candidate, type Metadata, type TmdbClient, type TmdbType } from "./tmdb";

const CONCURRENCY = 8;

type UnplacedFilm = Omit<Film, "position" | "clusterPosition">;

/** Correzioni manuali, con chiave = id Letterboxd del film. */
export interface Override {
  tmdbId?: number;
  tmdbType?: TmdbType;
  /** Il film non esiste su TMDB: non cercarlo. */
  skipTmdb?: boolean;
  /** Valori che vincono su tutto il resto. */
  set?: Partial<Pick<Film, "title" | "year" | "director" | "cast" | "genres" | "posterUrl" | "isFavorite">>;
}
export type Overrides = Record<string, Override>;

export interface Issue {
  id: string;
  film: string;
  problem: string;
  chosen?: Candidate;
}

export interface BuildResult {
  films: Film[];
  issues: Issue[];
}

export async function buildFilms(
  source: LetterboxdFilm[],
  overrides: Overrides,
  tmdb: TmdbClient,
  onProgress: (done: number) => void = () => {},
): Promise<BuildResult> {
  const issues: Issue[] = [];
  const unplaced = new Array<UnplacedFilm>(source.length);
  let next = 0;
  let done = 0;

  const worker = async () => {
    while (next < source.length) {
      const index = next++;
      const item = source[index]!;
      const override = overrides[item.id] ?? {};
      let meta: Metadata | undefined;
      try {
        meta = await enrich(item, override, tmdb, issues);
      } catch (error) {
        if (error instanceof TmdbAuthError) throw error;
        issues.push({ id: item.id, film: label(item), problem: (error as Error).message });
      }
      unplaced[index] = toFilm(item, meta, override);
      onProgress(++done);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const films = placeFilms(unplaced);
  issues.push(...findDuplicates(films));
  films.sort((a, b) => (a.id < b.id ? -1 : 1));
  issues.sort((a, b) => a.film.localeCompare(b.film));
  return { films, issues };
}

const label = (f: { title: string; year: number | null }) => `${f.title} (${f.year ?? "?"})`;

async function enrich(
  item: LetterboxdFilm,
  override: Override,
  tmdb: TmdbClient,
  issues: Issue[],
): Promise<Metadata | undefined> {
  if (override.skipTmdb) return undefined;
  if (override.tmdbId) return tmdb.getMetadata(override.tmdbId, override.tmdbType ?? "movie");

  const match = await tmdb.findMatch(item.title, item.year);
  if (!match) {
    issues.push({ id: item.id, film: label(item), problem: "non trovato su TMDB" });
    return undefined;
  }
  const { candidate } = match;
  if (!match.sure) {
    issues.push({
      id: item.id,
      film: label(item),
      problem: "abbinamento incerto",
      chosen: candidate,
    });
  }
  return tmdb.getMetadata(candidate.tmdbId, candidate.tmdbType);
}

function toFilm(item: LetterboxdFilm, meta: Metadata | undefined, override: Override): UnplacedFilm {
  return {
    director: [],
    cast: [],
    genres: [],
    ...meta,
    ...item,
    // L'anno stimato dall'ordine serve solo a trovare il film: poi vale quello di TMDB.
    year: (item.letterboxdUrl ? item.year : undefined) ?? meta?.year ?? item.year,
    letterboxdUrl: item.letterboxdUrl ?? letterboxdUrl(item.title, meta),
    ...override.set,
  };
}

/** I grappoli dipendono da quanti film ha ogni genere: servono tutti insieme. */
export function placeFilms(films: UnplacedFilm[]): Film[] {
  const clusters = placeClusters(films);
  return films.map((film) => ({
    ...film,
    position: axisPosition(film),
    clusterPosition: clusterPosition(film, clusters),
  }));
}

function letterboxdUrl(title: string, meta: Metadata | undefined): string {
  // Letterboxd reindirizza /tmdb/<id> alla pagina del film; per il resto si ripiega sulla ricerca.
  return meta?.tmdbType === "movie"
    ? `https://letterboxd.com/tmdb/${meta.tmdbId}/`
    : `https://letterboxd.com/search/films/${encodeURIComponent(title)}/`;
}

/** Due film diversi abbinati allo stesso id TMDB: almeno uno è sbagliato. */
function findDuplicates(films: Film[]): Issue[] {
  const seen = new Map<string, Film>();
  const issues: Issue[] = [];
  for (const film of films) {
    if (!film.tmdbId) continue;
    const key = `${film.tmdbType}:${film.tmdbId}`;
    const other = seen.get(key);
    if (other) {
      issues.push({
        id: film.id,
        film: label(film),
        problem: `stesso film TMDB di ${label(other)} [${other.id}]`,
      });
    } else seen.set(key, film);
  }
  return issues;
}

/** Controlli finali prima di scrivere il file. */
export function assertValid(films: Film[]): void {
  const ids = new Set<string>();
  for (const f of films) {
    if (ids.has(f.id)) throw new Error(`Id duplicato: ${f.id}`);
    ids.add(f.id);
    if (!f.title) throw new Error(`Film senza titolo: ${f.id}`);
    if (![...f.position, ...f.clusterPosition].every(Number.isFinite)) throw new Error(`Posizione non valida: ${label(f)}`);
    if (f.rating !== undefined && !(f.rating >= 0.5 && f.rating <= 5)) {
      throw new Error(`Voto non valido per ${label(f)}: ${f.rating}`);
    }
  }
}
