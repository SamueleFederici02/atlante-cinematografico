import { normalizeText } from "../../src/data/text";
import type { Candidate, TmdbClient } from "./tmdb";
import type { LetterboxdFilm } from "./letterboxd";

/** Oltre questa distanza un film è "fuori posto" e non conta di più: gli errori isolati non trascinano gli altri. */
const MAX_COST = 4;
const CONCURRENCY = 8;

type Option = Pick<Candidate, "year" | "votes">;

/**
 * Stima l'anno di film elencati dal più recente al più vecchio.
 *
 * `candidates[i]` sono i film esistenti con quel titolo. Tra tutte le sequenze di anni
 * mai crescenti si prende quella più vicina ai candidati (programmazione dinamica): così
 * "Robin Hood" tra due film del 1973 è quello del 1973.
 */
export function estimateYears(options: Option[][]): (number | null)[] {
  const candidates = options.map((list) => list.flatMap((c) => c.year ?? []));
  const all = candidates.flat();
  if (all.length === 0) return candidates.map(() => null);
  const min = all.reduce((a, b) => Math.min(a, b));
  const max = all.reduce((a, b) => Math.max(a, b));
  const size = max - min + 1;

  const cost = (years: number[], year: number) =>
    years.reduce((best, y) => Math.min(best, Math.abs(y - year)), years.length ? MAX_COST : 0);

  // total[k]: costo minimo se il film corrente è dell'anno max - k. from[i][k]: scelta precedente.
  let total = new Array<number>(size).fill(0);
  const from: number[][] = [];
  for (const years of candidates) {
    const next: number[] = [];
    const origin: number[] = [];
    let best = 0;
    for (let k = 0; k < size; k++) {
      if (total[k]! < total[best]!) best = k;
      next.push(total[best]! + cost(years, max - k));
      origin.push(best);
    }
    total = next;
    from.push(origin);
  }

  const result = new Array<number>(candidates.length);
  let k = total.indexOf(total.reduce((a, b) => Math.min(a, b)));
  for (let i = candidates.length - 1; i >= 0; i--) {
    const position = max - k;
    // Vicino al cambio d'anno la posizione può sbagliare di uno: vince il film più noto a ±1.
    const near = options[i]!
      .filter((c) => c.year !== null && Math.abs(c.year - position) <= 1)
      .sort((a, b) => b.votes - a.votes);
    result[i] = near[0]?.year ?? position;
    k = from[i]![k]!;
  }
  return result;
}

/** Riempie `year` nei film visti, che devono essere in ordine di uscita decrescente. */
export async function resolveYears(films: LetterboxdFilm[], tmdb: TmdbClient): Promise<void> {
  const watched = films.filter((f) => !f.inWatchlist);
  const candidates = new Array<Option[]>(watched.length);
  let next = 0;
  const worker = async () => {
    while (next < watched.length) {
      const index = next++;
      const { title } = watched[index]!;
      const wanted = normalizeText(title);
      const results = await tmdb.search("movie", title);
      candidates[index] = results.filter((c) =>
        [c.title, c.originalTitle].some((t) => normalizeText(t) === wanted),
      );
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  estimateYears(candidates).forEach((year, i) => (watched[i]!.year = year));
}
