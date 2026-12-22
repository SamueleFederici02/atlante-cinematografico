import { useSyncExternalStore } from "react";

const query = window.matchMedia("(min-width: 900px)");

/** Schermi larghi: il pannello dei filtri e la ricerca restano sempre visibili. */
export function useWideScreen(): boolean {
  return useSyncExternalStore(
    (notify) => {
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => query.matches,
  );
}
