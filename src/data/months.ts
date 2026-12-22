import type { Film } from "./types";

/** Un mese del percorso. `start` è la posizione del suo primo film. */
export interface PathMonth {
  /** "2025-03" */
  key: string;
  start: number;
  count: number;
  /** Media dei voti dati quel mese, se ce ne sono. */
  average?: number;
}

/** Tutti i mesi tra il primo e l'ultimo film, anche quelli vuoti: così il ritmo si vede. */
export function pathMonths(films: Film[], path: number[]): PathMonth[] {
  if (path.length === 0) return [];
  const keyOf = (step: number) => films[path[step]!]!.watchedDate!.slice(0, 7);
  const last = keyOf(path.length - 1);
  const months: PathMonth[] = [];
  let step = 0;
  for (let key = keyOf(0); key <= last; key = nextMonth(key)) {
    const start = step;
    while (step < path.length && keyOf(step) === key) step++;
    const ratings = path.slice(start, step).flatMap((i) => films[i]!.rating ?? []);
    months.push({
      key,
      start,
      count: step - start,
      average: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : undefined,
    });
  }
  return months;
}

function nextMonth(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return month === 12 ? `${year! + 1}-01` : `${year}-${String(month! + 1).padStart(2, "0")}`;
}

export function monthAt(months: PathMonth[], step: number): PathMonth | undefined {
  return months.find((m) => step >= m.start && step < m.start + m.count);
}
