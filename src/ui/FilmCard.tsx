import { useEffect, useRef, useState, type Ref } from "react";
import { GENRE_COLORS, mainGenre } from "../data/genres";
import type { Group, Relations } from "../data/links";
import type { Film } from "../data/types";
import { RELATION_COLORS } from "../data/view";
import styles from "./FilmCard.module.css";
import { formatDate, formatRating } from "./format";
import { Poster } from "./Poster";

/** Quanti film mostrare per persona prima di "Altri…". */
const PREVIEW = 4;

interface Props {
  ref: Ref<HTMLElement>;
  films: Film[];
  index: number;
  relations: Relations;
  onSelect: (film: number) => void;
  onBack?: () => void;
  onClose: () => void;
}

export function FilmCard({ ref, films, index, relations, onSelect, onBack, onClose }: Props) {
  const film = films[index]!;
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    body.current?.scrollTo(0, 0);
  }, [index]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const nothing =
    relations.directors.length + relations.actors.length === 0 &&
    relations.previous === undefined &&
    relations.next === undefined;
  const list = (group: Group, title: string, color: string) => (
    <RelatedList key={`${index}:${title}`} title={title} color={color} films={films} items={group.films} onSelect={onSelect} />
  );

  return (
    <section className={styles.card} ref={ref} aria-label={film.title}>
      <div className={styles.top}>
        {onBack && <button onClick={onBack}>Indietro</button>}
        <button className={styles.close} onClick={onClose}>
          Chiudi
        </button>
      </div>
      <div className={styles.body} ref={body}>
        <div className={styles.head}>
          <Poster key={film.id} url={film.posterUrl} className={styles.poster} />
          <div>
            <h2>{film.title}</h2>
            {film.italianTitle && film.italianTitle !== film.title && <p className={styles.italian}>{film.italianTitle}</p>}
            <p>{[film.year, film.runtime && `${film.runtime} min`, film.director.join(", ")].filter(Boolean).join(", ")}</p>
            <p className={styles.genres}>
              <span className={styles.dot} style={{ color: GENRE_COLORS[mainGenre(film.genres)] }} />
              {film.genres.slice(0, 3).join(", ") || "Genere sconosciuto"}
            </p>
            <Verdict film={film} />
          </div>
        </div>

        <p className={styles.links}>
          <a href={film.letterboxdUrl} target="_blank" rel="noreferrer">
            Apri su Letterboxd
          </a>
          {film.tmdbId && (
            <a href={`https://www.themoviedb.org/${film.tmdbType ?? "movie"}/${film.tmdbId}`} target="_blank" rel="noreferrer">
              TMDB
            </a>
          )}
        </p>

        {relations.directors.map((g) => list(g, `Regia di ${g.name}`, RELATION_COLORS.director))}
        {relations.actors.map((g) => list(g, `Con ${g.name}`, RELATION_COLORS.actor))}
        {relations.previous !== undefined &&
          list({ name: "", films: [relations.previous] }, "Visto prima", RELATION_COLORS.diary)}
        {relations.next !== undefined &&
          list({ name: "", films: [relations.next] }, "Visto dopo", RELATION_COLORS.diary)}
        {nothing && <p className={styles.empty}>Per ora è una stella solitaria: nessun regista o attore in comune con gli altri tuoi film.</p>}
      </div>
    </section>
  );
}

function Verdict({ film }: { film: Film }) {
  if (film.inWatchlist) return <p className={styles.verdict}>Da vedere</p>;
  const seen = film.watchedDate && `Visto il ${formatDate(film.watchedDate)}`;
  const times = film.watchCount && film.watchCount > 1 ? `, ${film.watchCount} volte nel diario` : "";
  return (
    <>
      <p className={styles.verdict}>
        {film.rating === undefined ? (
          "Senza voto"
        ) : (
          <>
            <span className={styles.stars} style={{ "--fill": `${film.rating * 20}%` } as React.CSSProperties} aria-hidden>
              ★★★★★
            </span>
            <span aria-label={`Voto ${formatRating(film.rating)} su 5`}>{formatRating(film.rating)}</span>
          </>
        )}
        {film.isFavorite && <span className={styles.favorite}>Tra i preferiti</span>}
      </p>
      {seen && (
        <p>
          {seen}
          {times}
        </p>
      )}
    </>
  );
}

interface RelatedListProps {
  title: string;
  color: string;
  films: Film[];
  items: number[];
  onSelect: (film: number) => void;
}

function RelatedList({ title, color, films, items, onSelect }: RelatedListProps) {
  const [all, setAll] = useState(false);
  const shown = all || items.length <= PREVIEW + 1 ? items : items.slice(0, PREVIEW);
  return (
    <div className={styles.related}>
      <h3>
        <span className={styles.line} style={{ background: color }} />
        {title}
      </h3>
      <ul>
        {shown.map((i) => {
          const film = films[i]!;
          return (
            <li key={film.id}>
              <button onClick={() => onSelect(i)}>
                <span>{film.title}</span>
                <small>{[film.year, film.inWatchlist ? "da vedere" : film.rating && formatRating(film.rating) + " ★"].filter(Boolean).join(", ")}</small>
              </button>
            </li>
          );
        })}
        {shown.length < items.length && (
          <li>
            <button className={styles.more} onClick={() => setAll(true)}>
              Altri {items.length - shown.length}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
