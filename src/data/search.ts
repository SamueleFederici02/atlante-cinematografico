import { normalizeText } from "./text";
import type { Film } from "./types";

export type SearchResult =
  | { kind: "film"; film: Film }
  | { kind: "director"; name: string; count: number };

export type SearchIndex = { result: SearchResult; texts: string[]; weight: number }[];

export function buildIndex(films: Film[]): SearchIndex {
  const directors = new Map<string, number>();
  for (const name of films.flatMap((f) => f.director)) {
    directors.set(name, (directors.get(name) ?? 0) + 1);
  }
  const titles = (f: Film) => [f.title, f.italianTitle, f.originalTitle].flatMap((t) => (t ? normalizeText(t) : []));
  return [
    ...films.map((film) => ({
      result: { kind: "film", film } as const,
      texts: [...new Set(titles(film))],
      // A parità di corrispondenza: prima i preferiti, poi i più votati, la watchlist in fondo.
      weight: film.isFavorite ? 6 : film.inWatchlist ? -1 : (film.rating ?? 0),
    })),
    ...[...directors].map(([name, count]) => ({
      result: { kind: "director", name, count } as const,
      texts: [normalizeText(name)],
      weight: count,
    })),
  ];
}

/** Ogni parola cercata deve essere l'inizio di una parola del titolo o del nome. */
export function search(index: SearchIndex, query: string, limit = 8): SearchResult[] {
  const wanted = normalizeText(query);
  if (!wanted) return [];
  const words = wanted.split(" ");
  const score = (text: string) => {
    if (text === wanted) return 4;
    if (text.startsWith(wanted)) return 3;
    const parts = text.split(" ");
    if (!words.every((w) => parts.some((p) => p.startsWith(w)))) return 0;
    return ` ${text}`.includes(` ${wanted}`) ? 2 : 1;
  };
  return index
    .map((entry) => ({ entry, score: Math.max(...entry.texts.map(score)) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || b.entry.weight - a.entry.weight)
    .slice(0, limit)
    .map((r) => r.entry.result);
}
