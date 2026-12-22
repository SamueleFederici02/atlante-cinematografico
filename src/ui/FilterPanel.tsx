import { useMemo, type Ref } from "react";
import { decadeOf, isFiltering, NO_FILTERS, toggled, type Filters } from "../data/filters";
import { GENRE_COLORS, mainGenre, type Genre } from "../data/genres";
import type { Film } from "../data/types";
import type { Arrangement } from "../galaxy/galaxy";
import styles from "./FilterPanel.module.css";
import { Switch } from "./Switch";

const ARRANGEMENTS: [Arrangement, string][] = [
  ["spiral", "Spirale"],
  ["clusters", "Grappoli"],
];

interface Props {
  ref: Ref<HTMLElement>;
  films: Film[];
  filters: Filters;
  onChange: (filters: Filters) => void;
  arrangement: Arrangement;
  onArrange: (arrangement: Arrangement) => void;
  /** Assente quando il pannello è sempre aperto. */
  onClose?: () => void;
}

const count = <T,>(values: T[]) => {
  const map = new Map<T, number>();
  for (const value of values) map.set(value, (map.get(value) ?? 0) + 1);
  return [...map];
};

export function FilterPanel({ ref, films, filters, onChange, arrangement, onArrange, onClose }: Props) {
  const { decades, genres } = useMemo(() => {
    const seen = films.filter((f) => !f.inWatchlist);
    return {
      decades: count(seen.flatMap((f) => (f.year === null ? [] : decadeOf(f.year)))).sort((a, b) => a[0] - b[0]),
      genres: count(seen.map((f) => mainGenre(f.genres))).sort((a, b) => b[1] - a[1]),
    };
  }, [films]);

  const set = (change: Partial<Filters>) => onChange({ ...filters, ...change });
  const rating = filters.minRating.toLocaleString("it-IT");

  return (
    <section className={styles.panel} ref={ref} aria-label="Filtri">
      <div className={styles.top}>
        <h2>Filtri</h2>
        {isFiltering(filters) && <button onClick={() => onChange(NO_FILTERS)}>Azzera</button>}
        {onClose && <button onClick={onClose}>Chiudi</button>}
      </div>

      <div className={styles.body}>
        <h3>Decennio</h3>
        <div className={styles.decades}>
          {decades.map(([decade]) => (
            <button
              key={decade}
              aria-pressed={filters.decades.has(decade)}
              onClick={() => set({ decades: toggled(filters.decades, decade) })}
            >
              {decade}
            </button>
          ))}
        </div>

        <h3>
          <label htmlFor="min-rating">
            Voto: {filters.minRating === 0 ? "qualsiasi" : filters.minRating === 5 ? "solo 5" : `da ${rating} in su`}
          </label>
        </h3>
        <input
          id="min-rating"
          type="range"
          min={0}
          max={5}
          step={0.5}
          value={filters.minRating}
          aria-valuetext={filters.minRating === 0 ? "qualsiasi" : `da ${rating} in su`}
          onChange={(event) => set({ minRating: Number(event.target.value) })}
        />

        <div className={styles.switches}>
          <label>
            <input
              id="only-favorites"
              type="checkbox"
              checked={filters.onlyFavorites}
              onChange={(event) => set({ onlyFavorites: event.target.checked })}
            />
            Solo i preferiti
          </label>
          <label>
            <input
              id="show-watchlist"
              type="checkbox"
              checked={filters.showWatchlist}
              onChange={(event) => set({ showWatchlist: event.target.checked })}
            />
            Mostra i film da vedere
          </label>
        </div>

        <h3>Genere principale</h3>
        <ul className={styles.genres}>
          {genres.map(([genre, n]) => (
            <GenreRow
              key={genre}
              genre={genre}
              n={n}
              pressed={filters.genres.has(genre)}
              dimmed={filters.genres.size > 0 && !filters.genres.has(genre)}
              onClick={() => set({ genres: toggled(filters.genres, genre) })}
            />
          ))}
        </ul>
        <h3>Disposizione delle stelle</h3>
        <Switch label="Disposizione" options={ARRANGEMENTS} value={arrangement} onChange={onArrange} />
        <p className={styles.key}>
          Una stella più luminosa ha un voto più alto. I raggi indicano i preferiti, i cerchi vuoti i film da
          vedere.
        </p>
        <p className={styles.key}>
          Dati e locandine da TMDB. Questo prodotto usa l'API di TMDB ma non è approvato né certificato da TMDB.
        </p>
        <p className={styles.key}>
          <a href="https://github.com/SamueleFederici02/atlante-cinematografico">Crea la tua galassia</a> dai film che
          hai su Letterboxd.
        </p>
      </div>
    </section>
  );
}

interface GenreRowProps {
  genre: Genre;
  n: number;
  pressed: boolean;
  dimmed: boolean;
  onClick: () => void;
}

function GenreRow({ genre, n, pressed, dimmed, onClick }: GenreRowProps) {
  return (
    <li>
      <button aria-pressed={pressed} data-dimmed={dimmed} onClick={onClick}>
        <span className={styles.dot} style={{ color: GENRE_COLORS[genre] }} />
        {genre}
        <span className={styles.count}>{n}</span>
      </button>
    </li>
  );
}
