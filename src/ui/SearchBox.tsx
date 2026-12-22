import { useMemo, useState, type KeyboardEvent } from "react";
import { search, type SearchIndex, type SearchResult } from "../data/search";
import styles from "./SearchBox.module.css";

interface Props {
  index: SearchIndex;
  autoFocus: boolean;
  onChoose: (result: SearchResult) => void;
  onClose: () => void;
}

export function SearchBox({ index, autoFocus, onChoose, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const results = useMemo(() => search(index, query), [index, query]);

  const choose = (result: SearchResult) => {
    setQuery("");
    onChoose(result);
  };
  const close = () => {
    setQuery("");
    onClose();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") return close();
    if (event.key === "ArrowDown") setActive((i) => Math.min(i + 1, results.length - 1));
    else if (event.key === "ArrowUp") setActive((i) => Math.max(i - 1, 0));
    else if (event.key === "Enter" && results[active]) {
      event.currentTarget.blur(); // chiude la tastiera del telefono: il volo si deve vedere
      choose(results[active]);
    } else return;
    event.preventDefault();
  };

  return (
    <div className={styles.search} role="search">
      <div className={styles.field}>
        <input
          id="search"
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          placeholder="Film o regista"
          aria-label="Cerca un film o un regista"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls="search-results"
          aria-activedescendant={results.length > 0 ? `result-${active}` : undefined}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        {(autoFocus || query) && (
          <button onClick={close} aria-label="Chiudi la ricerca">
            Chiudi
          </button>
        )}
      </div>
      {query.trim() && (
        <ul id="search-results" role="listbox" aria-label="Risultati">
          {results.map((result, i) => (
            <li
              key={result.kind === "film" ? result.film.id : `regista:${result.name}`}
              id={`result-${i}`}
              role="option"
              aria-selected={i === active}
              onClick={() => choose(result)}
            >
              {result.kind === "film" ? (
                <>
                  <span>{result.film.title}</span>
                  <small>
                    {[result.film.year, result.film.director.join(", "), result.film.inWatchlist && "da vedere"]
                      .filter(Boolean)
                      .join(", ")}
                  </small>
                </>
              ) : (
                <>
                  <span>{result.name}</span>
                  <small>Regista, {result.count} film</small>
                </>
              )}
            </li>
          ))}
          {results.length === 0 && <li className={styles.empty}>Nessun film o regista trovato</li>}
        </ul>
      )}
    </div>
  );
}
