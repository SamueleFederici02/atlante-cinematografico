/**
 * Ordine delle corsie: generi affini stanno vicini e i più frequentati al centro,
 * così il cuore della galassia è denso e i bordi si diradano.
 */
export const GENRES = [
  "Documentario",
  "Famiglia",
  "Animazione",
  "Musica",
  "Romantico",
  "Commedia",
  "Dramma",
  "Crime",
  "Thriller",
  "Azione",
  "Fantascienza",
  "Avventura",
  "Fantasy",
  "Mistero",
  "Horror",
  "Guerra",
  "Storia",
  "Western",
  "Altro",
] as const;

export type Genre = (typeof GENRES)[number];

export const GENRE_COLORS: Record<Genre, string> = {
  Documentario: "#c9d2c0",
  Famiglia: "#ffc2dd",
  Animazione: "#ff74c8",
  Musica: "#d58cff",
  Romantico: "#ff7d95",
  Commedia: "#ffd95c",
  Dramma: "#5f93ff",
  Crime: "#ff9a3d",
  Thriller: "#9d70ff",
  Azione: "#ff6b45",
  Fantascienza: "#38dbe6",
  Avventura: "#7ddc7a",
  Fantasy: "#4fe0b0",
  Mistero: "#7f86e8",
  Horror: "#ff3131",
  Guerra: "#a3a86a",
  Storia: "#d9b98a",
  Western: "#d98a4e",
  Altro: "#a7abb8",
};

/** Genere principale: decide colore e corsia. */
export function mainGenre(genres: string[]): Genre {
  return (GENRES as readonly string[]).includes(genres[0] ?? "") ? (genres[0] as Genre) : "Altro";
}

/** Id TMDB (film e serie) → genere dell'app. */
const TMDB_GENRES: Record<number, Genre[]> = {
  28: ["Azione"],
  12: ["Avventura"],
  16: ["Animazione"],
  35: ["Commedia"],
  80: ["Crime"],
  99: ["Documentario"],
  18: ["Dramma"],
  10751: ["Famiglia"],
  14: ["Fantasy"],
  36: ["Storia"],
  27: ["Horror"],
  10402: ["Musica"],
  9648: ["Mistero"],
  10749: ["Romantico"],
  878: ["Fantascienza"],
  10770: ["Altro"],
  53: ["Thriller"],
  10752: ["Guerra"],
  37: ["Western"],
  10759: ["Azione", "Avventura"],
  10762: ["Famiglia"],
  10765: ["Fantascienza", "Fantasy"],
  10768: ["Guerra"],
};

export function genresFromTmdb(ids: number[]): Genre[] {
  return [...new Set(ids.flatMap((id) => TMDB_GENRES[id] ?? []))];
}
