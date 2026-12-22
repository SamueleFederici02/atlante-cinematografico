import type { Person } from "./filters";
import { connect, groupBy, directorGroups, actorGroups, relatedKinds, watchPath, type Relations, type RelationKind } from "./links";
import type { Film, Vec3 } from "./types";

/** Collegamenti mostrati sull'intera galassia: uno alla volta. */
export type Layer = "none" | "director" | "cast" | "path";

export const RELATION_COLORS: Record<RelationKind, string> = {
  director: "#e9bd6b",
  actor: "#6ec3ff",
  diary: "#ff9fb5",
};

/** Luce delle stelle che non fanno parte del livello acceso. */
const QUIET = 0.35;
/** Le linee più lunghe di così sbiadiscono: attraversano la galassia e coprirebbero le altre. */
const LONG_LINE = 16;
const NAMED_FROM = 5;

export interface LayerView {
  lines: { from: number; to: number; color: string; strength: number }[];
  names: { name: string; films: number[] }[];
  path: number[];
  /** Luce di ogni stella, da 0 a 1. */
  levels: number[];
}

export function layerView(
  films: Film[],
  visible: boolean[],
  layer: Layer,
  position: (film: Film) => Vec3,
  person?: Person,
): LayerView {
  const allowed = (i: number) => visible[i]! && !films[i]!.inWatchlist;
  const lights = (members: Set<number>, others: number) =>
    visible.map((on, i) => (!on ? 0 : members.has(i) ? 1 : others));

  if (layer === "none") {
    return { lines: [], names: [], path: [], levels: visible.map(Number) };
  }
  if (layer === "path") {
    const path = watchPath(films, allowed);
    return { lines: [], names: [], path, levels: lights(new Set(path), 0) };
  }
  // Una persona sola: la sua costellazione arriva fino ai film che restano da vedere.
  const groups = person
    ? groupBy(films, person.role, 1, (i) => visible[i]!).filter((g) => g.name === person.name)
    : layer === "director"
      ? directorGroups(films, allowed)
      : actorGroups(films, allowed);
  const color = RELATION_COLORS[layer === "director" ? "director" : "actor"];
  return {
    lines: connect(groups, (i) => position(films[i]!)).map(({ from, to, weight, length }) => ({
      from,
      to,
      color,
      strength: Math.min(1, 0.45 + 0.2 * (weight - 1)) * Math.min(1, Math.max(0.16, LONG_LINE / length)),
    })),
    names: groups.filter((g) => person || g.films.length >= NAMED_FROM).slice(0, 40),
    path: [],
    levels: lights(new Set(groups.flatMap((g) => g.films)), QUIET),
  };
}

/** Un film al centro: accesi solo lui e i suoi collegati. */
export function selectionView(films: Film[], film: number, relations: Relations) {
  const kinds = relatedKinds(relations);
  const strength: Record<RelationKind, number> = { director: 0.95, actor: 0.4, diary: 0.85 };
  return {
    lines: [...kinds].map(([to, kind]) => ({
      from: film,
      to,
      color: RELATION_COLORS[kind],
      strength: strength[kind],
    })),
    levels: films.map((_, i) => (i === film || kinds.has(i) ? 1 : 0)),
  };
}
