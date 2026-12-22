import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
} from "three";
import { GENRE_COLORS, mainGenre } from "../data/genres";
import type { Film } from "../data/types";
import { starLook } from "./look";
import { gasFragment, gasVertex, skyFragment, skyVertex, starFragment, starVertex } from "./shaders";

const FAVORITE_COLOR = "#ffcf73";
const WATCHLIST_COLOR = "#8fa3cf";

export interface StarUniforms {
  uScale: { value: number };
  uReveal: { value: number };
  uMorph: { value: number };
  uFilter: { value: number };
  uGas: { value: number };
}

/** Un insieme di punti e i film a cui corrispondono. */
export interface FilmPoints {
  points: Points<BufferGeometry, ShaderMaterial>;
  indices: number[];
}

const attribute = (values: number[], itemSize: number) =>
  new BufferAttribute(new Float32Array(values), itemSize);

/** Gli shader scrivono i colori così come sono: niente conversione nello spazio lineare di three. */
const rawColor = (hex: string) => new Color().setStyle(hex, "");

function filmPoints(
  films: Film[],
  indices: number[],
  extra: Record<string, BufferAttribute>,
  material: ShaderMaterial,
  order: number,
): FilmPoints {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", attribute(indices.flatMap((i) => films[i]!.position), 3));
  geometry.setAttribute("aCluster", attribute(indices.flatMap((i) => films[i]!.clusterPosition), 3));
  geometry.setAttribute("aFrom", attribute(indices.map(() => 1), 1));
  geometry.setAttribute("aTo", attribute(indices.map(() => 1), 1));
  for (const [name, value] of Object.entries(extra)) geometry.setAttribute(name, value);
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = order;
  return { points, indices };
}

export function createStars(films: Film[], shared: StarUniforms, dpr: number): FilmPoints {
  const looks = films.map(starLook);
  const color = (film: Film) =>
    film.inWatchlist ? WATCHLIST_COLOR : film.isFavorite ? FAVORITE_COLOR : GENRE_COLORS[mainGenre(film.genres)];
  return filmPoints(
    films,
    films.map((_, i) => i),
    {
      aColor: attribute(films.flatMap((f) => rawColor(color(f)).toArray()), 3),
      aSize: attribute(looks.map((l) => l.size), 1),
      aLight: attribute(looks.map((l) => l.light), 1),
      aKind: attribute(films.map((f) => (f.inWatchlist ? 2 : f.isFavorite ? 1 : 0)), 1),
    },
    new ShaderMaterial({
      vertexShader: starVertex,
      fragmentShader: starFragment,
      uniforms: { ...shared, uMinPx: { value: 7 * dpr }, uMaxPx: { value: 150 * dpr } },
      blending: AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    }),
    2,
  );
}

export function createGas(films: Film[], shared: StarUniforms, dpr: number): FilmPoints {
  // Un film su due basta a rendere la densità, a metà del costo.
  const indices = films.flatMap((f, i) => (!f.inWatchlist && i % 2 === 0 ? [i] : []));
  // Caldo al centro e blu ai bordi, come nelle galassie vere.
  const warm = new Color(1, 0.62, 0.28);
  const blue = new Color(0.12, 0.24, 0.8);
  const gasColor = (i: number) => {
    const [x, , z] = films[i]!.position;
    const ambient = warm.clone().lerp(blue, Math.min(1, Math.hypot(x, z) / 62));
    return rawColor(GENRE_COLORS[mainGenre(films[i]!.genres)]).lerp(ambient, 0.7).toArray();
  };
  return filmPoints(
    films,
    indices,
    { aColor: attribute(indices.flatMap(gasColor), 3) },
    new ShaderMaterial({
      vertexShader: gasVertex,
      fragmentShader: gasFragment,
      uniforms: {
        ...shared,
        uSize: { value: 44 },
        uStrength: { value: 0.05 },
        uMinPx: { value: 1 },
        uMaxPx: { value: 150 * dpr },
      },
      blending: AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    }),
    1,
  );
}

export function createSky(): Mesh<PlaneGeometry, ShaderMaterial> {
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 0;
  return mesh;
}
