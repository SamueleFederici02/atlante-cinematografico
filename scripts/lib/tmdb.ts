import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { genresFromTmdb } from "../../src/data/genres";
import { normalizeText } from "../../src/data/text";

const API = "https://api.themoviedb.org/3";
const POSTER = "https://image.tmdb.org/t/p/w342";
const MAX_ATTEMPTS = 5;

export type TmdbType = "movie" | "tv";

export interface Candidate {
  tmdbId: number;
  tmdbType: TmdbType;
  title: string;
  originalTitle: string;
  year: number | null;
  /** Quanti utenti TMDB l'hanno votato: distingue il film noto dagli omonimi sconosciuti. */
  votes: number;
}

export interface Match {
  /** false = accettato, ma da ricontrollare a mano. */
  sure: boolean;
  /** Titolo identico: inutile cercare ancora altrove. */
  exact: boolean;
  candidate: Candidate;
}

export interface Metadata {
  tmdbId: number;
  tmdbType: TmdbType;
  italianTitle?: string;
  originalTitle?: string;
  year: number | null;
  runtime?: number;
  director: string[];
  cast: string[];
  genres: string[];
  posterUrl?: string;
}

interface SearchResult {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  vote_count?: number;
}

interface Details extends SearchResult {
  runtime?: number;
  genres?: { id: number }[];
  poster_path?: string | null;
  created_by?: { name: string }[];
  credits?: { cast?: { name: string }[]; crew?: { name: string; job: string }[] };
}

function peopleOf(d: Details): { director: string[]; cast: string[] } {
  const crew = (d.credits?.crew ?? []).filter((p) => p.job === "Director").map((p) => p.name);
  const director = crew.length > 0 ? crew : (d.created_by ?? []).map((p) => p.name);
  return { director: [...new Set(director)], cast: (d.credits?.cast ?? []).slice(0, 5).map((p) => p.name) };
}

/** La chiave è sbagliata: inutile continuare con gli altri film. */
export class TmdbAuthError extends Error {}

const yearOf = (r: SearchResult) =>
  Number((r.release_date || r.first_air_date || "").slice(0, 4)) || null;

function toCandidate(r: SearchResult, tmdbType: TmdbType): Candidate {
  return {
    tmdbId: r.id,
    tmdbType,
    title: r.title ?? r.name ?? "",
    originalTitle: r.original_title ?? r.original_name ?? "",
    year: yearOf(r),
    votes: r.vote_count ?? 0,
  };
}

const isFarBetterKnown = (a: Candidate, b: Candidate) => a.votes >= 50 && a.votes >= 10 * b.votes;

/**
 * Sicuro: titolo identico, anno a ±1 (le date di uscita variano per paese) e nessun vero rivale.
 * Incerto: più film ugualmente validi, oppure titolo diverso ma stesso anno.
 */
export function pickMatch(
  title: string,
  year: number | null,
  candidates: Candidate[],
): Match | null {
  const wanted = normalizeText(title);
  const distance = (c: Candidate) =>
    year === null || c.year === null ? 1 : Math.abs(c.year - year);

  const exact = candidates
    .filter(
      (c) =>
        [c.title, c.originalTitle].some((t) => normalizeText(t) === wanted) && distance(c) <= 1,
    )
    .sort((a, b) => distance(a) - distance(b) || b.votes - a.votes);
  const best = exact[0];
  if (best) {
    const rivals = exact.slice(1).filter((c) => {
      if (distance(c) > distance(best)) return isFarBetterKnown(c, best);
      // Senza anno la notorietà non basta: in watchlist può esserci il remake meno famoso.
      return year === null || !isFarBetterKnown(best, c);
    });
    // "Wake Up Dead Man" è anche un corto sconosciuto: il film vero ha un sottotitolo in più.
    const longer = candidates.some(
      (c) => normalizeText(c.title).startsWith(`${wanted} `) && distance(c) <= 1 && isFarBetterKnown(c, best),
    );
    return { sure: rivals.length === 0 && !longer, exact: true, candidate: best };
  }

  const sameYear = candidates.find((c) => year !== null && c.year === year);
  return sameYear ? { sure: false, exact: false, candidate: sameYear } : null;
}

export class TmdbClient {
  requests = 0;

  constructor(
    private readonly apiKey: string,
    private readonly cacheDir: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly retryDelayMs = 1000,
  ) {
    mkdirSync(cacheDir, { recursive: true });
  }

  /** Gli abbinamenti trovati restano su disco; i film mai trovati si ricercano a ogni import. */
  async findMatch(title: string, year: number | null): Promise<Match | null> {
    const file = this.cacheFile("match2", `${title}|${year}`);
    if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as Match;
    const match = await this.searchMatch(title, year);
    if (match) writeFileSync(file, JSON.stringify(match));
    return match;
  }

  private cacheFile(prefix: string, key: string): string {
    const hash = createHash("sha1").update(key).digest("hex").slice(0, 16);
    return join(this.cacheDir, `${prefix}-${hash}.json`);
  }

  private async searchMatch(title: string, year: number | null): Promise<Match | null> {
    const searches: [TmdbType, Record<string, string>][] = [];
    if (year !== null) searches.push(["movie", { year: String(year) }]);
    searches.push(["movie", {}], ["tv", {}]); // Letterboxd contiene anche miniserie.

    let fallback: Match | null = null;
    for (const [type, params] of searches) {
      const results = await this.search(type, title, params);
      const match = pickMatch(title, year, results);
      // Un film omonimo batte sempre una serie, anche quando resta da scegliere tra più film.
      if (match?.exact) return match;
      fallback ??= match;
    }
    return fallback;
  }

  async getMetadata(id: number, type: TmdbType): Promise<Metadata> {
    const d = await this.get<Details>(`/${type}/${id}`, {
      language: "it-IT",
      append_to_response: "credits",
    });
    let { director, cast } = peopleOf(d);
    // In italiano TMDB lascia certi nomi nella scrittura originale (봉준호): in inglese li traslittera.
    if ([...director, ...cast].some((name) => /[^\p{Script=Latin}\p{P}\p{Zs}\p{N}\p{M}\p{Sk}]/u.test(name))) {
      ({ director, cast } = peopleOf(
        await this.get<Details>(`/${type}/${id}`, { language: "en-US", append_to_response: "credits" }),
      ));
    }
    return {
      tmdbId: id,
      tmdbType: type,
      italianTitle: d.title ?? d.name,
      originalTitle: d.original_title ?? d.original_name,
      year: yearOf(d),
      runtime: d.runtime || undefined,
      director,
      cast,
      genres: genresFromTmdb((d.genres ?? []).map((g) => g.id)),
      posterUrl: d.poster_path ? POSTER + d.poster_path : undefined,
    };
  }

  async search(type: TmdbType, query: string, params: Record<string, string> = {}): Promise<Candidate[]> {
    const data = await this.get<{ results: SearchResult[] }>(
      `/search/${type}`,
      { query, language: "en-US", ...params },
      // Una ricerca a vuoto non va in cache: il film potrebbe arrivare su TMDB più avanti.
      (d) => d.results.length > 0,
    );
    return data.results.map((r) => toCandidate(r, type));
  }

  private async get<T>(
    path: string,
    params: Record<string, string>,
    cacheable: (data: T) => boolean = () => true,
  ): Promise<T> {
    const query = new URLSearchParams(params).toString();
    const file = this.cacheFile(path.slice(1).replaceAll("/", "-"), `${path}?${query}`);
    if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as T;

    const data = (await this.request(path, query)) as T;
    if (cacheable(data)) writeFileSync(file, JSON.stringify(data));
    return data;
  }

  private async request(path: string, query: string): Promise<unknown> {
    // Il token v4 è un JWT e va nell'header; la chiave v3 va nella query.
    const isToken = this.apiKey.startsWith("ey");
    const url = `${API}${path}?${query}${isToken ? "" : `&api_key=${this.apiKey}`}`;
    const headers: Record<string, string> = isToken
      ? { Authorization: `Bearer ${this.apiKey}` }
      : {};

    for (let attempt = 1; ; attempt++) {
      this.requests++;
      let wait = this.retryDelayMs * 2 ** (attempt - 1);
      let problem: string;
      try {
        const res = await this.fetchFn(url, { headers, signal: AbortSignal.timeout(20_000) });
        if (res.ok) return await res.json();
        if (res.status === 401) {
          throw new TmdbAuthError("TMDB rifiuta la chiave: controlla TMDB_API_KEY nel file .env.");
        }
        problem = `TMDB ha risposto ${res.status} per ${path}`;
        if (res.status !== 429 && res.status < 500) throw new FatalRequestError(problem);
        wait = Math.max(wait, Number(res.headers.get("retry-after") ?? 0) * 1000);
      } catch (error) {
        if (error instanceof TmdbAuthError || error instanceof FatalRequestError) throw error;
        problem = `TMDB non raggiungibile per ${path}`;
      }
      if (attempt === MAX_ATTEMPTS) throw new Error(problem);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

class FatalRequestError extends Error {}
