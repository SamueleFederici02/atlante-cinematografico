import {
  BufferAttribute,
  Mesh,
  PerspectiveCamera,
  Points,
  Scene,
  Sphere,
  Vector2,
  Vector3,
  WebGLRenderer,
  type ShaderMaterial,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { placeClusters } from "../data/clusters";
import { twist, yearToX } from "../data/layout";
import type { Film } from "../data/types";
import styles from "./galaxy.module.css";
import { Labels, type LabelItem, type View } from "./labels";
import { createLines, type Line, type LineMesh } from "./lines";
import { starLook } from "./look";
import { createGas, createSky, createStars, type FilmPoints } from "./scene";

const DECADES = [1940, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

const FOV = 45;
const MIN_DISTANCE = 6;
const MAX_DISTANCE = 700;
/** Oltre questo raggio il punto osservato non può andare: impedisce di perdersi nel vuoto. */
const PAN_LIMIT = 150;
const OPENING_MS = 2600;
const FLIGHT_MS = 900;
const FILTER_MS = 450;
const LINES_MS = 500;
const INSETS_MS = 450;
const MORPH_MS = 1800;
const CHOOSE_LABELS_EVERY_MS = 140;
/** Le stelle spente non spariscono del tutto: resta un'ombra della galassia. */
const DIMMED = 0.05;
const FILM_VIEW_DISTANCE = 34;
const MAX_SELECTION_DISTANCE = 330;
const FEW_FILMS = 250;
const FEW_TITLES = 60;
/** Il tratto più recente del percorso, che resta acceso. */
const PATH_TRAIL = 7;
/** Quanto gas resta dietro le linee: abbastanza da vedere la galassia, non da sbiancarle. */
const GAS_BEHIND_LINES = 0.35;
const FILMS_PER_SECOND = 2.5;
const MONTH_PAUSE_MS = 900;
/** Traccia dei film già visti: a percorso fermo si vede l'insieme, durante il viaggio non deve distrarre. */
const OLD_LINES = { still: 0.09, playing: 0.03 };
const TOUCH_RADIUS = 24;
const MOUSE_RADIUS = 13;

export type Arrangement = "spiral" | "clusters";

/** Pixel coperti dai pannelli su ogni lato. */
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface NamedLine {
  name: string;
  films: number[];
}

/** Valore che scorre da uno stato all'altro, avviato da un'azione. */
interface Tween {
  uniform: { value: number };
  start: number;
  duration: number;
  from: number;
  to: number;
  done?: () => void;
}

interface Pose {
  position: Vector3;
  target: Vector3;
}

interface Flight {
  start: number;
  duration: number;
  from: Pose;
  to: Pose;
}

interface PathState {
  films: number[];
  mesh: LineMesh;
  /** Posizione lungo il percorso: 0 è il primo film. */
  position: number;
  /** Quanti film sono accesi. */
  lit: number;
  speed: number;
  playing: boolean;
  /** Posizioni in cui comincia un mese: la riproduzione vi si sofferma. */
  pauses: Set<number>;
  holdUntil: number;
}

/** Cosa si è toccato: un film o il nome di una persona. Il vuoto è null. */
export type PickTarget = { kind: "film"; film: number } | { kind: "person"; name: string };

export interface GalaxyEvents {
  onPick: (target: PickTarget | null) => void;
  onPathStep: (step: number, playing: boolean) => void;
}

/**
 * La scena 3D. Vive fuori da React e disegna solo quando qualcosa si muove:
 * a galassia ferma il telefono non consuma batteria.
 */
export class Galaxy {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 1, 2000);
  private readonly controls: OrbitControls;
  private readonly labels: Labels;
  private readonly labelLayer = document.createElement("div");
  private readonly marker = document.createElement("div");
  private readonly resizer: ResizeObserver;
  private readonly uniforms = {
    uScale: { value: 1 },
    uReveal: { value: 0 },
    uMorph: { value: 0 },
    uFilter: { value: 1 },
    uGas: { value: 1 },
    uViewport: { value: new Vector2(1, 1) },
  };
  private readonly reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly tweens = new Set<Tween>();
  private readonly filmPoints: FilmPoints[];
  private readonly filmItems: LabelItem[];
  private readonly decadeItems = decadeLabels();
  private readonly genreItems: LabelItem[];
  private peopleItems: PersonItem[] = [];

  private layer: LineMesh | null = null;
  private selection: LineMesh | null = null;
  private path: PathState | null = null;
  private marked: number | null = null;
  private hovered: number | null = null;
  /** Vista da ripristinare quando si chiude una selezione. */
  private poseBeforeSelection: Pose | null = null;
  private selecting = false;
  /** Livello di sole persone: i titoli dei film coprirebbero i nomi. */
  private onlyNames = false;
  private arrangement: Arrangement = "spiral";
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
  /** Spostamento dell'immagine che centra la galassia tra i pannelli, in pixel. */
  private readonly shift = { x: { value: 0 }, y: { value: 0 } };

  private width = 1;
  private height = 1;
  private frame = 0;
  private disposed = false;
  private lastDraw = 0;
  private flight: Flight | null = null;
  private labelsChosenAt = 0;
  private settle = 0;
  private touched = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly films: Film[],
    private readonly events: GalaxyEvents,
  ) {
    this.renderer = new WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.labelLayer.className = styles.labels!;
    this.marker.className = styles.marker!;
    this.marker.hidden = true;
    this.labelLayer.append(this.marker);
    container.append(this.renderer.domElement, this.labelLayer);

    const dpr = this.renderer.getPixelRatio();
    this.filmPoints = [createGas(films, this.uniforms, dpr), createStars(films, this.uniforms, dpr)];
    this.scene.add(createSky(), ...this.filmPoints.map((p) => p.points));

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.rotateSpeed = 0.7;
    this.controls.zoomToCursor = true;
    this.controls.minDistance = MIN_DISTANCE;
    this.controls.maxDistance = MAX_DISTANCE;
    this.controls.addEventListener("change", this.requestFrame);
    this.controls.addEventListener("start", () => {
      this.touched = true;
      this.flight = null;
      this.requestFrame();
    });
    this.listenToTaps(this.renderer.domElement);

    this.filmItems = filmLabels(films);
    this.genreItems = genreLabels(films);
    this.labels = new Labels(this.labelLayer);
    this.updateLabelItems();
    document.fonts.ready.then(() => {
      this.labels.forgetWidths();
      this.requestFrame();
    });

    this.resizer = new ResizeObserver(this.resize);
    this.resizer.observe(container);
    this.resize();

    this.animate(this.uniforms.uReveal, 1, OPENING_MS, { from: 0 });
    if (!this.reducedMotion) {
      const position = this.overview();
      this.camera.position.copy(position).multiplyScalar(1.7);
      this.flyTo({ position, target: new Vector3() }, OPENING_MS);
    }
    this.requestFrame();
  }

  // ————— Comandi —————

  /** Torna alla galassia intera. */
  showAll() {
    this.poseBeforeSelection = null;
    this.flyTo({ position: this.overview(), target: new Vector3() }, FLIGHT_MS);
    this.touched = false;
  }

  /** Da 0 (spenta) a 1 (accesa) per ogni film. Il cambio è una dissolvenza, anche se interrompe la precedente. */
  setLevels(wanted: number[]) {
    const levels = [...wanted];
    // Un percorso fermo a metà resta a metà: i film successivi sono ancora spenti.
    if (this.path && !this.selecting) {
      for (const film of this.path.films.slice(this.path.lit)) levels[film] = 0;
    }
    const lit = levels.filter((level) => level === 1).length;
    // Poche stelle accese in un cielo spento: le più deboli si rinforzano e tutte hanno il titolo.
    const wantedLight = lit <= FEW_TITLES ? 1.5 : lit <= FEW_FILMS ? 1 : 0;
    this.labels.showSmall = lit <= FEW_TITLES;
    const progress = this.uniforms.uFilter.value;
    this.eachVisibility((from, to, i, film) => {
      from.setX(i, from.getX(i) + (to.getX(i) - from.getX(i)) * progress);
      to.setX(i, this.brightness(film, levels[film]!, wantedLight));
    });
    this.filmItems.forEach((item, i) => (item.enabled = levels[i]! > DIMMED));
    this.labelsChosenAt = 0;
    this.animate(this.uniforms.uFilter, 1, FILTER_MS, { from: 0 });
  }

  setArrangement(arrangement: Arrangement) {
    if (arrangement === this.arrangement) return;
    this.arrangement = arrangement;
    const clusters = arrangement === "clusters";
    for (const item of this.decadeItems) item.enabled = !clusters;
    for (const item of this.genreItems) item.enabled = clusters;
    this.animate(this.uniforms.uMorph, clusters ? 1 : 0, MORPH_MS);
    this.showAll();
  }

  /** Linee di sfondo. Le vecchie svaniscono prima che appaiano le nuove: mai due livelli insieme. */
  setLayer(lines: Line[], names: NamedLine[], onlyNames: boolean) {
    this.onlyNames = onlyNames;
    if (this.path) this.mark(null);
    this.path = null;
    this.replaceLayer(lines.length ? this.buildLines(lines, { width: 2.4 }) : null);
    this.peopleItems = names.map(({ name, films }) => ({
      text: name,
      position: new Vector3(),
      size: 0,
      priority: 1.5,
      className: styles.person!,
      enabled: true,
      tappable: true,
      anchor: films[Math.floor(films.length / 2)]!,
    }));
    this.moveLabels();
    this.updateLabelItems();
  }

  /** Il percorso di visione, mostrato tutto e pronto da riprodurre. */
  setPath(films: number[], color: string, monthStarts: number[]) {
    this.onlyNames = false;
    const lines = films.slice(1).map((to, i) => ({ from: films[i]!, to, color, strength: 1 }));
    const mesh = this.buildLines(lines, { width: 3, trail: PATH_TRAIL, sequential: true });
    this.peopleItems = [];
    this.updateLabelItems();
    this.replaceLayer(mesh);
    this.path = { films, mesh, position: films.length - 1, lit: films.length, speed: 1, playing: false, pauses: new Set(monthStarts), holdUntil: 0 };
    mesh.material.uniforms.uProgress!.value = films.length - 1;
  }

  playPath(playing: boolean) {
    const { path } = this;
    if (!path || path.films.length < 2) return;
    if (playing && path.position >= path.films.length - 1) this.movePath(0);
    path.playing = playing;
    path.holdUntil = 0;
    this.quietOldLines(playing);
    this.lastDraw = performance.now();
    this.events.onPathStep(Math.floor(path.position), playing);
    this.requestFrame();
  }

  seekPath(step: number) {
    if (!this.path) return;
    this.movePath(step);
    this.events.onPathStep(step, this.path.playing);
    this.requestFrame();
  }

  setPathSpeed(speed: number) {
    if (this.path) this.path.speed = speed;
  }

  /** Un film al centro della sua costellazione: le linee partono da lui e la vista inquadra i vicini. */
  select(film: number, lines: Line[]) {
    this.selecting = true;
    // Dalla vista intera si torna alla vista intera, altrimenti al punto esatto di prima.
    if (this.touched) this.poseBeforeSelection ??= this.pose();
    this.playPath(false);
    this.dropSelection();
    if (this.layer) this.fadeLines(this.layer, 0);
    this.setBackgroundLabels(false);
    this.mark(film);

    if (lines.length > 0) {
      const mesh = this.buildLines(lines, { width: 3.6 });
      this.scene.add(mesh);
      this.selection = mesh;
      mesh.material.uniforms.uOpacity!.value = 1;
      this.animate(mesh.material.uniforms.uProgress as { value: number }, 1, 900, { from: 0 });
    }

    // Si guarda un punto tra il film e i suoi collegati, così la costellazione sta tutta attorno.
    const center = this.finalPosition(film);
    const related = lines.map((line) => this.finalPosition(line.to));
    const middle = related.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(related.length || 1);
    const target = related.length ? center.clone().lerp(middle, 0.55) : center;
    const away = this.awayFromTarget();
    const fit = (points: Vector3[]) => this.distancesToFit(points.map((p) => p.clone().sub(target)), away);
    const distances = fit(related);
    // Quasi tutti i collegati, non proprio tutti: uno lontanissimo rimpicciolirebbe gli altri.
    const wanted = Math.max(fit([center])[0]!, distances[Math.floor(distances.length * 0.9)] ?? 0) * 1.15;
    const distance = Math.min(MAX_SELECTION_DISTANCE, Math.max(FILM_VIEW_DISTANCE, wanted));
    this.flyTo({ position: target.clone().addScaledVector(away, distance), target }, FLIGHT_MS * 1.4);
    this.touched = true;
  }

  /** Chiude la selezione e torna alla vista di prima. */
  clearSelection() {
    if (!this.selecting) return;
    this.selecting = false;
    this.dropSelection();
    this.mark(null);
    if (this.layer) this.fadeLines(this.layer, 1);
    this.setBackgroundLabels(true);
    if (this.poseBeforeSelection) this.flyTo(this.poseBeforeSelection, FLIGHT_MS);
    else this.showAll();
    this.poseBeforeSelection = null;
  }

  /** Inquadra un gruppo di film. */
  goToFilms(films: number[]) {
    const sphere = new Sphere().setFromPoints(films.map((i) => this.finalPosition(i)));
    const away = this.awayFromTarget();
    const { halfH, halfV } = this.halfAngles();
    const distance = Math.max(FILM_VIEW_DISTANCE, (sphere.radius * 1.15) / Math.min(halfH, halfV));
    this.poseBeforeSelection = null;
    this.flyTo(
      { position: sphere.center.clone().addScaledVector(away, distance), target: sphere.center },
      FLIGHT_MS * 1.4,
    );
    this.touched = true;
  }

  /** Spazio coperto dai pannelli: la galassia si centra in quello che resta. */
  setInsets(insets: Insets) {
    if ((["left", "right", "top", "bottom"] as const).every((side) => insets[side] === this.insets[side])) return;
    this.insets = insets;
    this.animate(this.shift.x, (insets.right - insets.left) / 2, INSETS_MS);
    this.animate(this.shift.y, (insets.bottom - insets.top) / 2, INSETS_MS);
    if (!this.touched) this.flyTo({ position: this.overview(), target: new Vector3() }, this.flight ? OPENING_MS : INSETS_MS);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.settle);
    this.resizer.disconnect();
    this.controls.dispose();
    this.scene.traverse((object) => {
      if (object instanceof Points || object instanceof Mesh) {
        object.geometry.dispose();
        (object.material as ShaderMaterial).dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelLayer.remove();
  }

  // ————— Tocco —————

  private listenToTaps(canvas: HTMLCanvasElement) {
    let down: { x: number; y: number; time: number } | null = null;
    let pointers = 0;
    canvas.addEventListener("pointerdown", (event) => {
      pointers++;
      // Con due dita si sta ingrandendo: niente selezione.
      down = pointers === 1 ? { x: event.clientX, y: event.clientY, time: event.timeStamp } : null;
    });
    canvas.addEventListener("pointercancel", () => {
      pointers = Math.max(0, pointers - 1);
      down = null;
    });
    canvas.addEventListener("pointerup", (event) => {
      pointers = Math.max(0, pointers - 1);
      if (!down || event.button !== 0) return;
      const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
      const quick = event.timeStamp - down.time < 450;
      down = null;
      if (moved < 9 && quick) {
        const radius = event.pointerType === "mouse" ? MOUSE_RADIUS : TOUCH_RADIUS;
        this.events.onPick(this.pick(event.offsetX, event.offsetY, radius));
      }
    });
    canvas.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse" || event.buttons !== 0) return;
      this.hover(this.pick(event.offsetX, event.offsetY, MOUSE_RADIUS));
    });
    canvas.addEventListener("pointerleave", () => this.hover(null));
  }

  /** La stella accesa più vicina al dito; a parità di distanza vince la più grande sullo schermo. */
  private pick(x: number, y: number, radius: number): PickTarget | null {
    const label = this.labels.at(x, y, radius === MOUSE_RADIUS ? 3 : 7);
    if (label) {
      const film = this.filmItems.indexOf(label);
      return film >= 0 ? { kind: "film", film } : { kind: "person", name: label.text };
    }
    const view = this.view();
    let best: number | null = null;
    let bestScore = Infinity;
    this.filmItems.forEach((item, i) => {
      if (!item.enabled) return;
      const p = this.labels.project(item.position, view);
      if (!p) return;
      const distance = Math.hypot(p.x - x, p.y - y);
      // Il disco luminoso visibile è circa un quinto della dimensione del punto.
      const disc = Math.min(30, ((item.size * view.scale) / p.depth) * 0.2);
      if (distance > radius + disc) return;
      const score = distance - disc;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    });
    return best === null ? null : { kind: "film", film: best };
  }

  private hover(target: PickTarget | null) {
    this.renderer.domElement.style.cursor = target ? "pointer" : "";
    const film = target?.kind === "film" ? target.film : null;
    if (film === this.hovered) return;
    this.hovered = film;
    this.updatePriorities();
  }

  private mark(film: number | null) {
    this.marked = film;
    this.marker.hidden = film === null;
    this.updatePriorities();
  }

  private updatePriorities() {
    this.filmItems.forEach((item, i) => {
      item.priority = i === this.marked ? 9 : i === this.hovered ? 8 : this.films[i]!.isFavorite ? 1 : 0;
    });
    this.labelsChosenAt = 0;
    this.requestFrame();
  }

  // ————— Stelle e linee —————

  private eachVisibility(
    change: (from: BufferAttribute, to: BufferAttribute, i: number, film: number) => void,
    only?: Set<number>,
  ) {
    for (const { points, indices } of this.filmPoints) {
      const from = points.geometry.getAttribute("aFrom") as BufferAttribute;
      const to = points.geometry.getAttribute("aTo") as BufferAttribute;
      indices.forEach((film, i) => {
        if (!only || only.has(film)) change(from, to, i, film);
      });
      from.needsUpdate = true;
      to.needsUpdate = true;
    }
  }

  private brightness(film: number, level: number, wantedLight = 0): number {
    if (level < 1) return Math.max(DIMMED, level);
    return Math.max(1, wantedLight / starLook(this.films[film]!).light);
  }

  private buildLines(lines: Line[], options: Parameters<typeof createLines>[3]): LineMesh {
    const width = options.width * this.renderer.getPixelRatio();
    return createLines(this.films, lines, this.uniforms, { ...options, width });
  }

  private replaceLayer(next: LineMesh | null) {
    this.animate(this.uniforms.uGas, next ? GAS_BEHIND_LINES : 1, LINES_MS);
    const previous = this.layer;
    this.layer = next;
    if (previous) this.fadeLines(previous, 0, () => this.remove(previous));
    if (!next) return;
    this.scene.add(next);
    if (!this.selecting) this.fadeLines(next, 1, undefined, previous ? LINES_MS : 0);
  }

  private fadeLines(mesh: LineMesh, opacity: number, done?: () => void, delay = 0) {
    this.animate(mesh.material.uniforms.uOpacity as { value: number }, opacity, LINES_MS, { done, delay });
  }

  private dropSelection() {
    const { selection } = this;
    if (!selection) return;
    this.selection = null;
    this.fadeLines(selection, 0, () => this.remove(selection));
  }

  private remove(mesh: LineMesh) {
    this.scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }

  private movePath(position: number) {
    const { path } = this;
    if (!path) return;
    path.position = Math.max(0, Math.min(path.films.length - 1, position));
    path.mesh.material.uniforms.uProgress!.value = path.position;
    const lit = Math.floor(path.position) + 1;
    if (lit !== path.lit) {
      const changed = new Set(path.films.slice(Math.min(lit, path.lit), Math.max(lit, path.lit)));
      const level = lit > path.lit ? 1 : DIMMED;
      this.eachVisibility((from, to, i, film) => {
        const value = this.brightness(film, level);
        from.setX(i, value);
        to.setX(i, value);
      }, changed);
      for (const film of changed) this.filmItems[film]!.enabled = level === 1;
      path.lit = lit;
    }
    this.mark(path.films[lit - 1]!);
  }

  private animate(
    uniform: { value: number },
    to: number,
    duration: number,
    { from = uniform.value, delay = 0, done }: { from?: number; delay?: number; done?: () => void } = {},
  ) {
    for (const tween of this.tweens) if (tween.uniform === uniform) this.tweens.delete(tween);
    if (this.reducedMotion) {
      uniform.value = to;
      done?.();
    } else {
      uniform.value = from;
      this.tweens.add({ uniform, start: performance.now() + delay, duration, from, to, done });
    }
    if (uniform === this.uniforms.uMorph) this.moveLabels();
    this.requestFrame();
  }

  // ————— Etichette —————

  private updateLabelItems() {
    this.labels.setItems([...this.decadeItems, ...this.genreItems, ...this.peopleItems, ...this.filmItems]);
    this.labelsChosenAt = 0;
    this.requestFrame();
  }

  /** Decenni, generi e nomi spariscono mentre si guarda un film solo. */
  private setBackgroundLabels(enabled: boolean) {
    const clusters = this.arrangement === "clusters";
    for (const item of this.peopleItems) item.enabled = enabled;
    for (const item of this.decadeItems) item.enabled = enabled && !clusters;
    for (const item of this.genreItems) item.enabled = enabled && clusters;
  }

  /** Durante il cambio di disposizione le etichette seguono le stelle. */
  private moveLabels() {
    const t = this.uniforms.uMorph.value;
    const cluster = new Vector3();
    this.filmItems.forEach((item, i) => {
      const film = this.films[i]!;
      item.position.set(...film.position).lerp(cluster.set(...film.clusterPosition), t);
    });
    // Il nome di una persona sta accanto al film centrale della sua costellazione.
    for (const item of this.peopleItems) {
      item.position.copy(this.filmItems[item.anchor]!.position);
      item.position.y += 5;
    }
  }

  // ————— Camera —————

  private pose(): Pose {
    return this.flight?.to ?? { position: this.camera.position.clone(), target: this.controls.target.clone() };
  }

  private finalPosition(film: number): Vector3 {
    const { position, clusterPosition } = this.films[film]!;
    return new Vector3(...(this.arrangement === "clusters" ? clusterPosition : position));
  }

  private awayFromTarget(): Vector3 {
    return this.camera.position.clone().sub(this.controls.target).normalize();
  }

  /** Punto di vista da cui la galassia riempie lo spazio libero, qualunque forma abbia. */
  private overview(): Vector3 {
    const portrait = this.height > this.width * 1.1;
    const spiral = this.arrangement === "spiral";
    // I bracci seguono il lato lungo dello schermo, con il passato a sinistra (o in alto).
    const elevation = spiral ? (portrait ? 0.85 : 0.52) : portrait ? 1.0 : 0.72;
    const azimuth = portrait ? 0.62 : 5.45;
    const direction = new Vector3(
      Math.sin(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(azimuth) * Math.cos(elevation),
    );
    const seen = this.films.flatMap((film, i) => (film.inWatchlist ? [] : [this.finalPosition(i)]));
    const distances = this.distancesToFit(seen, direction);
    // Si ignora l'1% più isolato, o la galassia sembrerebbe minuscola.
    return direction.multiplyScalar((distances[Math.floor(distances.length * 0.99)] ?? 200) * 1.06);
  }

  /** Per ogni punto, la distanza della camera a cui entra nell'inquadratura. In ordine crescente. */
  private distancesToFit(points: Vector3[], direction: Vector3): number[] {
    const { halfH, halfV } = this.halfAngles();
    const right = new Vector3(0, 1, 0).cross(direction).normalize();
    const up = direction.clone().cross(right);
    return points
      .map((p) => p.dot(direction) + Math.max(Math.abs(p.dot(right)) / halfH, Math.abs(p.dot(up)) / halfV))
      .sort((a, b) => a - b);
  }

  /** Tangenti di mezzo campo visivo, contando solo lo schermo libero dai pannelli. */
  private halfAngles() {
    const full = Math.tan(((FOV / 2) * Math.PI) / 180);
    const { left, right, top, bottom } = this.insets;
    return {
      halfV: full * ((this.height - top - bottom) / this.height),
      halfH: full * ((this.width - left - right) / this.height),
    };
  }

  private flyTo(to: Pose, duration: number) {
    this.flight = {
      start: performance.now(),
      duration: this.reducedMotion ? 0 : duration,
      from: { position: this.camera.position.clone(), target: this.controls.target.clone() },
      to,
    };
    this.requestFrame();
  }

  private view(): View {
    const scale = this.uniforms.uScale.value / this.renderer.getPixelRatio();
    return { camera: this.camera, width: this.width, height: this.height, scale };
  }

  private resize = () => {
    this.width = this.container.clientWidth || 1;
    this.height = this.container.clientHeight || 1;
    this.renderer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    const dpr = this.renderer.getPixelRatio();
    this.uniforms.uViewport.value.set(this.width * dpr, this.height * dpr);
    this.uniforms.uScale.value = (this.height * dpr) / (2 * Math.tan(((FOV / 2) * Math.PI) / 180));
    // Finché non si è toccato nulla la galassia resta inquadrata anche ruotando il telefono.
    if (!this.touched) {
      if (this.flight) this.flight.to.position = this.overview();
      else this.camera.position.copy(this.overview());
    }
    this.requestFrame();
  };

  // ————— Disegno —————

  private requestFrame = () => {
    if (this.frame === 0 && !this.disposed) this.frame = requestAnimationFrame(this.draw);
  };

  private draw = (now: number) => {
    this.frame = 0;
    this.stepTweens(now);
    this.stepPath(now);
    this.stepFlight(now);
    this.lastDraw = now;

    this.controls.target.clampLength(0, PAN_LIMIT);
    const { x, y } = this.shift;
    this.camera.setViewOffset(this.width, this.height, x.value, y.value, this.width, this.height);
    // Con lo smorzamento, update() richiama "change" finché il movimento non si esaurisce.
    this.controls.update();
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    if (this.uniforms.uReveal.value > 0.75) this.drawLabels(now);
  };

  private stepTweens(now: number) {
    for (const tween of [...this.tweens]) {
      const t = Math.min(1, Math.max(0, now - tween.start) / tween.duration);
      const eased = t * t * (3 - 2 * t);
      tween.uniform.value = tween.from + (tween.to - tween.from) * eased;
      if (tween.uniform === this.uniforms.uMorph) this.moveLabels();
      if (t === 1) {
        this.tweens.delete(tween);
        tween.done?.();
      }
      this.requestFrame();
    }
  }

  private quietOldLines(playing: boolean) {
    const uniform = this.path!.mesh.material.uniforms.uOld as { value: number };
    this.animate(uniform, playing ? OLD_LINES.playing : OLD_LINES.still, LINES_MS);
  }

  private stepPath(now: number) {
    const { path } = this;
    if (!path?.playing) return;
    if (now < path.holdUntil) return this.requestFrame();
    const before = Math.floor(path.position);
    // Se la scheda era in secondo piano non si recupera il tempo perso in un salto solo.
    const elapsed = Math.min(0.1, Math.max(0, now - this.lastDraw) / 1000);
    this.movePath(path.position + elapsed * FILMS_PER_SECOND * path.speed);
    if (Math.floor(path.position) !== before && path.pauses.has(Math.floor(path.position))) {
      path.holdUntil = now + MONTH_PAUSE_MS / path.speed;
    }
    if (path.position >= path.films.length - 1) {
      path.playing = false;
      this.quietOldLines(false);
    }
    const step = Math.floor(path.position);
    if (step !== before || !path.playing) this.events.onPathStep(step, path.playing);
    this.requestFrame();
  }

  private stepFlight(now: number) {
    if (!this.flight) return;
    const { start, duration, from, to } = this.flight;
    const t = duration === 0 ? 1 : Math.min(1, Math.max(0, now - start) / duration);
    const eased = 1 - (1 - t) ** 3;
    this.camera.position.lerpVectors(from.position, to.position, eased);
    this.controls.target.lerpVectors(from.target, to.target, eased);
    if (t === 1) this.flight = null;
    this.requestFrame();
  }

  private drawLabels(now: number) {
    const view = this.view();
    this.labels.hideTitles = this.onlyNames && !this.selecting;
    clearTimeout(this.settle);
    if (now - this.labelsChosenAt > CHOOSE_LABELS_EVERY_MS) {
      this.labelsChosenAt = now;
      this.labels.choose(view, this.width < 700 && !this.labels.showSmall ? 16 : 34);
    } else {
      // Un ultimo ricalcolo quando ci si ferma, altrimenti resterebbe la scelta vecchia.
      this.settle = window.setTimeout(this.requestFrame, CHOOSE_LABELS_EVERY_MS + 10);
    }
    this.labels.place(view);
    if (this.marked !== null) {
      const p = this.labels.project(this.filmItems[this.marked]!.position, view);
      this.marker.style.visibility = p ? "" : "hidden";
      if (p) this.marker.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
  }
}

interface PersonItem extends LabelItem {
  /** Film accanto a cui sta il nome. */
  anchor: number;
}

function filmLabels(films: Film[]): LabelItem[] {
  return films.map((film) => ({
    text: film.title,
    position: new Vector3(...film.position),
    size: starLook(film).size,
    priority: film.isFavorite ? 1 : 0,
    className: film.isFavorite ? styles.favorite! : styles.film!,
    enabled: true,
    tappable: true,
  }));
}

/** I decenni lungo il disco, per orientarsi nel tempo. */
function decadeLabels(): LabelItem[] {
  return DECADES.map((year) => {
    const [x, z] = twist(yearToX(year), 0);
    return {
      text: String(year),
      position: new Vector3(x, -13, z),
      size: 0,
      priority: 2,
      className: styles.landmark!,
      enabled: true,
      tappable: false,
    };
  });
}

function genreLabels(films: Film[]): LabelItem[] {
  return placeClusters(films).map(({ genre, x, z, radius }) => ({
    text: genre,
    position: new Vector3(x, -6, z + radius * 0.6),
    size: 0,
    priority: 2,
    className: styles.landmark!,
    enabled: false,
    tappable: false,
  }));
}
