import { Vector3, type PerspectiveCamera } from "three";

export interface LabelItem {
  text: string;
  position: Vector3;
  /** Dimensione della stella in unità del mondo; 0 per le scritte che non sono film. */
  size: number;
  /** Chi ha priorità più alta passa davanti. Sopra 0 il titolo compare anche da lontano. */
  priority: number;
  className: string;
  /** Le stelle spente non hanno titolo. */
  enabled: boolean;
  tappable: boolean;
}

export interface View {
  camera: PerspectiveCamera;
  width: number;
  height: number;
  /** Pixel per unità del mondo a distanza 1. */
  scale: number;
}

interface Shown {
  element: HTMLDivElement;
  width: number;
  /** Ultimo punto in cui è stata disegnata: serve a riconoscere il tocco sul titolo. */
  x: number;
  y: number;
}

/** Una stella ha diritto al titolo quando sullo schermo supera questi pixel. */
const MIN_STAR_PX = 26;
const LINE_HEIGHT = 18;
const GAP = 6;

/**
 * Etichette HTML sopra il canvas. `choose` decide quali mostrare (costoso, ogni tanto),
 * `place` le tiene attaccate alle stelle (economico, a ogni fotogramma).
 */
export class Labels {
  /** Anche le stelle piccole hanno il titolo: utile quando ne restano accese poche. */
  showSmall = false;
  /** Solo nomi di persone e decenni: restano i titoli del film scelto e di quello sotto il mouse. */
  hideTitles = false;
  private readonly shown = new Map<LabelItem, Shown>();
  private readonly widths = new Map<LabelItem, number>();
  private readonly point = new Vector3();
  private readonly pen = document.createElement("canvas").getContext("2d")!;
  private items: LabelItem[] = [];

  constructor(private readonly layer: HTMLElement) {}

  setItems(items: LabelItem[]) {
    this.items = items;
  }

  /** I font arrivano dopo: le larghezze misurate prima non valgono più. */
  forgetWidths() {
    this.widths.clear();
  }

  choose(view: View, limit: number) {
    const candidates: { item: LabelItem; x: number; y: number; score: number }[] = [];
    for (const item of this.items) {
      if (!item.enabled) continue;
      if (this.hideTitles && item.size > 0 && item.priority < 8) continue;
      const p = this.project(item.position, view);
      if (!p || p.x < 0 || p.x > view.width || p.y < 0 || p.y > view.height) continue;
      const px = (item.size * view.scale) / p.depth;
      if (item.priority === 0 && px < MIN_STAR_PX && !this.showSmall) continue;
      const priority = item.size > 0 && this.showSmall ? Math.max(3, item.priority) : item.priority;
      // Chi è già visibile ha un piccolo vantaggio, così le etichette non sfarfallano.
      const bonus = this.shown.has(item) ? 1.25 : 1;
      candidates.push({ item, x: p.x, y: p.y, score: priority * 1000 + px * bonus });
    }
    candidates.sort((a, b) => b.score - a.score);

    const taken: { x: number; y: number; w: number }[] = [];
    const next = new Set<LabelItem>();
    for (const { item, x, y } of candidates) {
      if (next.size >= limit) break;
      const w = this.widthOf(item);
      if (x < w / 2 || x > view.width - w / 2) continue; // sarebbe tagliata dal bordo
      const free = taken.every(
        (t) => Math.abs(t.x - x) > (t.w + w) / 2 + GAP || Math.abs(t.y - y) > LINE_HEIGHT + GAP,
      );
      if (!free) continue;
      taken.push({ x, y, w });
      next.add(item);
    }

    for (const [item, label] of this.shown) {
      if (next.has(item)) continue;
      label.element.style.opacity = "0";
      setTimeout(() => label.element.remove(), 250);
      this.shown.delete(item);
    }
    for (const item of next) {
      if (this.shown.has(item)) continue;
      const element = document.createElement("div");
      element.className = item.className;
      element.textContent = item.text;
      this.layer.append(element);
      this.shown.set(item, { element, width: this.widthOf(item), x: -1e4, y: -1e4 });
    }
  }

  place(view: View) {
    for (const [item, label] of this.shown) {
      const p = this.project(item.position, view);
      if (!p) {
        label.element.style.visibility = "hidden";
        label.x = -1e4;
        continue;
      }
      label.x = p.x;
      label.y = p.y + Math.min(26, 5 + ((item.size * view.scale) / p.depth) * 0.16);
      label.element.style.visibility = "";
      label.element.style.transform = `translate(-50%, 0) translate(${label.x.toFixed(1)}px, ${label.y.toFixed(1)}px)`;
    }
  }

  /** La scritta toccata, tra quelle che portano da qualche parte. `margin` allarga il bersaglio. */
  at(x: number, y: number, margin: number): LabelItem | null {
    for (const [item, label] of this.shown) {
      if (!item.tappable || !item.enabled) continue;
      const inside =
        Math.abs(x - label.x) <= label.width / 2 + margin &&
        y >= label.y - margin &&
        y <= label.y + LINE_HEIGHT + margin;
      if (inside) return item;
    }
    return null;
  }

  /** Posizione sullo schermo, o null se è dietro la camera. */
  project(position: Vector3, { camera, width, height }: View) {
    const p = this.point.copy(position).applyMatrix4(camera.matrixWorldInverse);
    const depth = -p.z;
    if (depth < camera.near) return null;
    p.applyMatrix4(camera.projectionMatrix);
    return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height, depth };
  }

  private widthOf(item: LabelItem): number {
    let w = this.widths.get(item);
    if (w === undefined) {
      this.pen.font = '13px "Instrument Sans Variable", sans-serif';
      w = this.pen.measureText(item.text).width;
      this.widths.set(item, w);
    }
    return w;
  }
}
