import { describe, expect, it } from "vitest";
import { starLook } from "../src/galaxy/look";

const film = (o = {}) => ({ rating: undefined, isFavorite: false, inWatchlist: false, ...o });

describe("aspetto delle stelle", () => {
  it("cresce con il voto, e i preferiti battono tutti", () => {
    const lights = [0.5, 2, 3.5, 5].map((rating) => starLook(film({ rating })).light);
    expect(lights).toEqual([...lights].sort((a, b) => a - b));
    const favorite = starLook(film({ isFavorite: true }));
    expect(favorite.light).toBeGreaterThan(lights[3]!);
    expect(favorite.size).toBeGreaterThan(starLook(film({ rating: 5 })).size);
  });
  it("dà ai film senza voto una luce media", () => {
    const { light } = starLook(film());
    expect(light).toBeGreaterThan(starLook(film({ rating: 1 })).light);
    expect(light).toBeLessThan(starLook(film({ rating: 5 })).light);
  });
});
