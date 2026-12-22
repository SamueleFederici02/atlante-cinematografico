import type { PathMonth } from "../data/months";
import { formatMonth, formatRating } from "./format";
import styles from "./MonthTitle.module.css";

/** Il mese che si sta attraversando, grande come il titolo di un capitolo. */
export function MonthTitle({ month }: { month?: PathMonth }) {
  if (!month) return null;
  return (
    // La chiave fa ripartire la dissolvenza a ogni cambio di mese.
    <div className={styles.month} key={month.key}>
      <strong>{formatMonth(month.key)}</strong>
      <span>
        {month.count} film
        {month.average !== undefined && `, voto medio ${formatRating(Math.round(month.average * 10) / 10)}`}
      </span>
    </div>
  );
}
