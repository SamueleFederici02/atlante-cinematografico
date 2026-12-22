import { GENRE_COLORS, mainGenre } from "../data/genres";
import type { PathMonth } from "../data/months";
import type { Film } from "../data/types";
import { formatDate, formatMonth, formatRating } from "./format";
import { Poster } from "./Poster";
import styles from "./PathPlayer.module.css";

const SPEEDS = [1, 2, 4];

interface Props {
  films: Film[];
  path: number[];
  months: PathMonth[];
  step: number;
  playing: boolean;
  speed: number;
  onPlay: (playing: boolean) => void;
  onSeek: (step: number) => void;
  onSpeed: (speed: number) => void;
}

export function PathPlayer({ films, path, months, step, playing, speed, onPlay, onSeek, onSpeed }: Props) {
  const film = films[path[step] ?? -1];
  if (path.length < 2 || !film) {
    return <p className={styles.player}>Servono almeno due film del diario tra quelli accesi.</p>;
  }
  const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
  return (
    <div className={styles.player} role="group" aria-label="Il mio percorso">
      <Poster
        key={film.id}
        url={film.posterUrl}
        className={styles.cover}
        fallback={<div className={styles.star} style={{ color: GENRE_COLORS[mainGenre(film.genres)] }} />}
      />
      <div className={styles.film}>
        <strong>{film.title}</strong>
        <span>
          {formatDate(film.watchedDate!)}
          {film.rating !== undefined && `, voto ${formatRating(film.rating)}`}
        </span>
      </div>
      <button className={styles.speed} onClick={() => onSpeed(next)} aria-label={`Velocità ${speed}, passa a ${next}`}>
        {speed}×
      </button>
      <button className={styles.play} onClick={() => onPlay(!playing)} aria-label={playing ? "Pausa" : "Guarda il tuo viaggio"}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden>
          {playing ? <path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" /> : <path d="M8 4.500v15l12-7.500z" />}
        </svg>
      </button>
      <Months months={months} step={step} onSeek={onSeek} />
      <input
        id="path-step"
        type="range"
        min={0}
        max={path.length - 1}
        value={step}
        aria-label="Punto del percorso"
        aria-valuetext={`${film.title}, ${step + 1} di ${path.length}`}
        onChange={(event) => onSeek(Number(event.target.value))}
      />
    </div>
  );
}

/** Una barra per mese, alta quanto i film visti. Larga in proporzione, così combacia con il cursore. */
function Months({ months, step, onSeek }: Pick<Props, "months" | "step" | "onSeek">) {
  const most = Math.max(...months.map((m) => m.count));
  return (
    <div className={styles.months}>
      {months
        .filter((m) => m.count > 0)
        .map((m) => {
          const state = step >= m.start + m.count ? "past" : step >= m.start ? "now" : "next";
          return (
            <button
              key={m.key}
              data-state={state}
              style={{ flexGrow: m.count }}
              onClick={() => onSeek(m.start)}
              aria-label={`${formatMonth(m.key)}, ${m.count} film`}
              title={`${formatMonth(m.key)}, ${m.count} film`}
            >
              <span style={{ height: `${(m.count / most) * 100}%` }} />
            </button>
          );
        })}
    </div>
  );
}
