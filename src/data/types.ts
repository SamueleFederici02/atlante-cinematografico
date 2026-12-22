export type Vec3 = [x: number, y: number, z: number];

export interface Film {
  /** Codice breve Letterboxd (boxd.it/<id>) dall'export ufficiale, titolo semplificato dal JSON. */
  id: string;
  title: string;
  italianTitle?: string;
  originalTitle?: string;
  /** null se né Letterboxd né TMDB conoscono l'anno (es. film annunciati). */
  year: number | null;
  runtime?: number;
  director: string[];
  /** Primi 5 attori. */
  cast: string[];
  /** Il primo è il genere principale (colore e corsia Z). */
  genres: string[];
  posterUrl?: string;
  /** Voto personale 0.5–5. */
  rating?: number;
  /** Prima visione registrata nel diario, ISO. Senza, il film non entra nel "Mio percorso". */
  watchedDate?: string;
  /** Posizione nel diario: ordina i film visti lo stesso giorno. */
  watchOrder?: number;
  /** Numero di visioni nel diario. */
  watchCount?: number;
  /** true solo per film non ancora visti. */
  inWatchlist: boolean;
  isFavorite: boolean;
  letterboxdUrl: string;
  tmdbId?: number;
  tmdbType?: "movie" | "tv";
  /** Disposizione a spirale (anno, voto, genere). */
  position: Vec3;
  /** Disposizione a grappoli, in prova: ne resterà una sola. */
  clusterPosition: Vec3;
}
