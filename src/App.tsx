import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "./App.module.css";
import { isFiltering, matches, NO_FILTERS, type Filters, type Person } from "./data/filters";
import { buildIndex, type SearchResult } from "./data/search";
import { relationsOf } from "./data/links";
import { monthAt, pathMonths } from "./data/months";
import type { Film } from "./data/types";
import { layerView, RELATION_COLORS, selectionView, type Layer } from "./data/view";
import { Galaxy, type Arrangement, type PickTarget } from "./galaxy/galaxy";
import { FilmCard } from "./ui/FilmCard";
import { FilterPanel } from "./ui/FilterPanel";
import { MonthTitle } from "./ui/MonthTitle";
import { PathPlayer } from "./ui/PathPlayer";
import { SearchBox } from "./ui/SearchBox";
import { Switch } from "./ui/Switch";
import { useWideScreen } from "./ui/useWideScreen";

export function App() {
  const [films, setFilms] = useState<Film[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    fetch("./data/films.json")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json() as Promise<Film[]>;
      })
      .then(setFilms)
      .catch(() => setError("Non trovo i dati dei film. Esegui npm run import e ricarica la pagina."));
  }, []);

  return (
    <div className={styles.app}>
      {films && !error && <Atlas films={films} onError={setError} />}
      {!films && !error && <p className={styles.message}>Accendo le stelle…</p>}
      {error && <p className={styles.message}>{error}</p>}
    </div>
  );
}

const LAYERS: [Layer, string][] = [
  ["none", "Niente"],
  ["director", "Registi"],
  ["cast", "Attori"],
  ["path", "Percorso"],
];

function Atlas({ films, onError }: { films: Film[]; onError: (message: string) => void }) {
  const sky = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const card = useRef<HTMLElement>(null);
  const bar = useRef<HTMLElement>(null);
  const header = useRef<HTMLElement>(null);
  const galaxy = useRef<Galaxy>(null);
  const wide = useWideScreen();

  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [open, setOpen] = useState<"filters" | "search" | null>(null);
  const [arrangement, setArrangement] = useState<Arrangement>("spiral");
  const [layer, setLayer] = useState<Layer>("none");
  /** Film aperti uno dall'altro: l'ultimo è quello mostrato. */
  const [trail, setTrail] = useState<number[]>([]);
  const [path, setPath] = useState({ step: 0, playing: false });
  const [speed, setSpeed] = useState(1);

  const selected = trail.at(-1);
  const index = useMemo(() => buildIndex(films), [films]);
  const visible = useMemo(() => films.map((film) => matches(film, filters)), [films, filters]);
  const background = useMemo(
    () => layerView(films, visible, layer, (f) => (arrangement === "clusters" ? f.clusterPosition : f.position), filters.person),
    [films, visible, layer, arrangement, filters.person],
  );
  const months = useMemo(() => pathMonths(films, background.path), [films, background]);
  const relations = useMemo(
    () => (selected === undefined ? undefined : relationsOf(films, selected)),
    [films, selected],
  );
  const constellation = useMemo(
    () => (selected === undefined ? undefined : selectionView(films, selected, relations!)),
    [films, selected, relations],
  );
  const panelOpen = wide || open === "filters";
  const cardOpen = selected !== undefined;

  const select = useCallback((film: number) => {
    setOpen(null);
    setTrail((current) => (current.at(-1) === film ? current : [...current, film]));
  }, []);
  const deselect = useCallback(() => setTrail([]), []);

  /** Accende solo i film di una persona e li inquadra. */
  const showPerson = (person: Person, others: Filters) => {
    const next = { ...others, person };
    deselect();
    setFilters(next);
    setLayer(person.role);
    galaxy.current?.goToFilms(films.flatMap((film, i) => (matches(film, next) ? [i] : [])));
  };
  const leavePerson = () => {
    setFilters((current) => ({ ...current, person: undefined }));
    galaxy.current?.showAll();
  };
  // La galassia nasce una volta sola, ma il tocco deve vedere sempre lo stato di adesso.
  const pick = useRef<(target: PickTarget | null) => void>(() => {});
  useEffect(() => {
    pick.current = (target) => {
      if (target?.kind === "film") select(target.film);
      else if (target?.kind === "person") {
        showPerson({ role: layer === "cast" ? "cast" : "director", name: target.name }, filters);
      } else if (cardOpen) deselect();
      else if (filters.person) leavePerson();
    };
  });

  useEffect(() => {
    try {
      galaxy.current = new Galaxy(sky.current!, films, {
        onPick: (target) => pick.current(target),
        onPathStep: (step, playing) => setPath({ step, playing }),
      });
    } catch {
      onError("Questo browser non riesce a disegnare in 3D. Attiva l'accelerazione grafica o provane un altro.");
      return;
    }
    return () => {
      galaxy.current?.dispose();
      galaxy.current = null;
    };
  }, [films, onError]);

  // L'ordine conta: prima lo spazio libero, poi la selezione che lo inquadra, infine le luci.
  useEffect(() => {
    const box = (element: HTMLElement | null, shown: boolean) => (shown ? element?.getBoundingClientRect() : undefined);
    const filtersBox = box(panel.current, panelOpen);
    const cardBox = box(card.current, cardOpen);
    const sheet = cardBox ?? filtersBox ?? box(bar.current, true);
    galaxy.current?.setInsets({
      left: wide && filtersBox ? filtersBox.right : 0,
      right: wide && cardBox ? window.innerWidth - cardBox.left : 0,
      top: header.current!.getBoundingClientRect().bottom * (wide ? 0.5 : 1),
      bottom: !wide && sheet ? window.innerHeight - sheet.top : 0,
    });
  }, [films, wide, panelOpen, cardOpen, layer, filters.person]);

  useEffect(() => galaxy.current?.setArrangement(arrangement), [arrangement]);

  useEffect(() => {
    if (layer === "path") {
      galaxy.current?.setPath(
        background.path,
        RELATION_COLORS.diary,
        months.filter((m) => m.count > 0).map((m) => m.start),
      );
      setPath({ step: Math.max(0, background.path.length - 1), playing: false });
      setSpeed(1);
    } else {
      galaxy.current?.setLayer(
        background.lines,
        background.names,
        layer !== "none" && !filters.person,
      );
    }
  }, [layer, background, months, filters.person]);

  useEffect(() => {
    if (selected !== undefined) galaxy.current?.select(selected, constellation!.lines);
    else galaxy.current?.clearSelection();
  }, [selected, constellation]);

  useEffect(
    () => galaxy.current?.setLevels(constellation?.levels ?? background.levels),
    [constellation, background],
  );

  const changeFilters = (next: Filters) => {
    deselect();
    setFilters(next);
  };
  const choose = (result: SearchResult) => {
    setOpen(null);
    if (result.kind === "film") return setTrail([films.indexOf(result.film)]);
    showPerson({ role: "director", name: result.name }, NO_FILTERS);
  };

  return (
    <>
      <div className={styles.sky} ref={sky} />
      <header className={styles.header} ref={header}>
        <h1>Atlante Cinematografico</h1>
        {layer === "path" && !cardOpen ? (
          <MonthTitle month={monthAt(months, path.step)} />
        ) : (
          <Summary
            films={films}
            visible={visible}
            filters={filters}
            related={constellation && constellation.lines.length}
          />
        )}
        {filters.person && !cardOpen && (
          <button className={styles.person} onClick={leavePerson}>
            {filters.person.name}
            <span aria-hidden>×</span>
            <span className={styles.hidden}>, mostra di nuovo tutti</span>
          </button>
        )}
      </header>

      {(wide || open === "search") && (
        <SearchBox index={index} autoFocus={!wide} onChoose={choose} onClose={() => setOpen(null)} />
      )}
      {panelOpen && (
        <FilterPanel
          ref={panel}
          films={films}
          filters={filters}
          onChange={changeFilters}
          arrangement={arrangement}
          onArrange={(next) => {
            deselect();
            setArrangement(next);
          }}
          onClose={wide ? undefined : () => setOpen(null)}
        />
      )}
      {selected !== undefined && (
        <FilmCard
          ref={card}
          films={films}
          index={selected}
          relations={relations!}
          onSelect={select}
          onBack={trail.length > 1 ? () => setTrail((current) => current.slice(0, -1)) : undefined}
          onClose={deselect}
        />
      )}

      {(wide || (!cardOpen && open !== "filters")) && (
        <nav className={styles.bar} ref={bar} aria-label="Collegamenti e vista">
          {layer === "path" && !cardOpen && (
            <PathPlayer
              films={films}
              path={background.path}
              months={months}
              step={path.step}
              playing={path.playing}
              speed={speed}
              onPlay={(playing) => galaxy.current?.playPath(playing)}
              onSeek={(step) => galaxy.current?.seekPath(step)}
              onSpeed={(next) => {
                setSpeed(next);
                galaxy.current?.setPathSpeed(next);
              }}
            />
          )}
          <div className={styles.actions}>
            <Switch
              label="Collegamenti"
              options={LAYERS}
              value={layer}
              onChange={(next) => {
                deselect();
                if (filters.person) leavePerson();
                setLayer(next);
              }}
            />
            <div className={styles.buttons}>
              {!wide && (
                <>
                  <button className={styles.button} onClick={() => setOpen("filters")}>
                    Filtri
                    {isFiltering(filters) && <span className={styles.active} aria-label="attivi" />}
                  </button>
                  <button className={styles.button} onClick={() => setOpen("search")}>
                    Cerca
                  </button>
                </>
              )}
              <button
                className={styles.button}
                onClick={() => {
                  deselect();
                  galaxy.current?.showAll();
                }}
              >
                Vista intera
              </button>
            </div>
          </div>
        </nav>
      )}
    </>
  );
}

const number = (n: number) => n.toLocaleString("it-IT", { useGrouping: true });

interface SummaryProps {
  films: Film[];
  visible: boolean[];
  filters: Filters;
  /** Quanti film sono collegati a quello aperto. */
  related?: number;
}

function Summary({ films, visible, filters, related }: SummaryProps) {
  if (related !== undefined) {
    return <p role="status">{related === 1 ? "1 film collegato" : `${number(related)} film collegati`}</p>;
  }
  const seen = films.filter((f) => !f.inWatchlist).length;
  if (isFiltering(filters)) {
    const lit = visible.filter(Boolean).length;
    return (
      <p role="status">
        {lit === 0 ? "Nessun film con questi filtri" : lit === 1 ? "1 film acceso" : `${number(lit)} film accesi`}
      </p>
    );
  }
  // Senza nemmeno un id TMDB i dati non vengono dall'import vero.
  const provisional = films.every((f) => f.tmdbId === undefined);
  return (
    <p role="status">
      {number(seen)} film visti, {films.length - seen} da vedere.
      {provisional && " Anni e generi provvisori."}
    </p>
  );
}
