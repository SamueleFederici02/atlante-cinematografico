import { describe, expect, it } from "vitest";
import { monthAt, pathMonths } from "../src/data/months";
import type { Film } from "../src/data/types";

const film = (watchedDate: string, rating?: number) => ({ watchedDate, rating }) as Film;
const films = [film("2025-11-02", 4), film("2025-11-30"), film("2026-01-01", 3), film("2026-01-09", 4)];
const months = pathMonths(films, [0, 1, 2, 3]);

describe("mesi del percorso", () => {
  it("contano i film, passano l'anno e tengono i mesi vuoti", () => {
    expect(months.map((m) => [m.key, m.start, m.count, m.average])).toEqual([
      ["2025-11", 0, 2, 4],
      ["2025-12", 2, 0, undefined],
      ["2026-01", 2, 2, 3.5],
    ]);
  });
  it("trovano il mese di ogni passo, mai uno vuoto", () => {
    expect([0, 1, 2, 3].map((step) => monthAt(months, step)!.key)).toEqual(["2025-11", "2025-11", "2026-01", "2026-01"]);
  });
  it("un percorso vuoto non ha mesi", () => expect(pathMonths(films, [])).toEqual([]));
});
