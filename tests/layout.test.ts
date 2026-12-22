import { describe, expect, it } from "vitest";
import { axisPosition, yearToX } from "../src/data/layout";

const film = (o = {}) => ({
  id: "abc", year: 1994, rating: 4, genres: ["Dramma"], inWatchlist: false, ...o,
});
const many = (o: object) => Array.from({ length: 200 }, (_, i) => axisPosition(film({ id: `f${i}`, ...o })));
const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

describe("layout", () => {
  it("è deterministico ma separa film con gli stessi dati", () => {
    expect(axisPosition(film())).toEqual(axisPosition(film()));
    expect(axisPosition(film())).not.toEqual(axisPosition(film({ id: "abd" })));
  });
  it("tiene il tempo sempre crescente, anche fuori scala", () => {
    for (let y = 1895; y < 2035; y++) expect(yearToX(y + 1)).toBeGreaterThan(yearToX(y));
  });
  it("tiene i film senza voto dentro il disco", () => {
    for (const [, y] of many({ rating: undefined })) expect(Math.abs(y)).toBeLessThan(10);
  });
  it("fa salire i voti alti e scendere quelli bassi", () => {
    const heights = [1, 2.5, 3.5, 4, 5].map((rating) => average(many({ rating }).map((p) => p[1])));
    expect(heights).toEqual([...heights].sort((a, b) => a - b));
    expect(heights[0]).toBeLessThan(-20);
    expect(heights[4]).toBeGreaterThan(30);
  });
  it("mette la watchlist sull'anello esterno, oltre i film visti", () => {
    const radius = ([x, , z]: number[]) => Math.hypot(x!, z!);
    for (const p of many({ inWatchlist: true, year: 2010 })) expect(radius(p)).toBeGreaterThan(112);
    for (const p of many({ year: 2026 })) expect(radius(p)).toBeLessThan(116);
  });
});
