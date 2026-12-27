// Draws one figure: dots, lines and see-through surfaces, turned in 3D and painted back to front on a 2D canvas.
// Nothing hides anything completely, so the far side always shows through, and every label is drawn.

import type { V3 } from "./geometry.ts";

export interface Dot {
  id: string;
  at: V3;
  label?: string;
  /** A second, smaller line. */
  sub?: string;
  /** Degrees round the colour wheel. Without one the dot is neutral. */
  hue?: number;
  size?: number;
  /** A label that appears only while the dot is lit. */
  tag?: string;
  /** Letters only, no disc behind them. */
  bare?: boolean;
  /** Present but not part of the current view. */
  dim?: boolean;
}
export interface Line { ends?: [string, string]; at?: V3[]; hue?: number; strong?: boolean }
export interface Tile { at: V3[]; hue?: number; clear?: number; /** Part of a larger patch, so its own outline is not drawn. */ part?: boolean }
export interface Model {
  dots: Dot[];
  lines: Line[];
  tiles: Tile[];
  /** Truly two-dimensional: seen face on and not turned. */
  flat?: boolean;
  yaw?: number;
  pitch?: number;
}
/** A path; null lifts the pen, where a shape's cut edge is crossed. */
export type Path = (V3 | null)[];
export interface Glow { lit: string[]; paths: Path[]; /** The chord as pieces of the figure's own surface. */ skin?: V3[][] }

type Palette = Record<"ink" | "soft" | "line" | "card" | "bg" | "accent" | "play", string> & { dark: boolean };
const PALETTE = {} as Palette;
export function readColours() {
  const probe = document.body.appendChild(document.createElement("i"));
  for (const name of ["ink", "soft", "line", "card", "bg", "accent", "play"] as const) {
    probe.style.color = `var(--${name})`;
    PALETTE[name] = getComputedStyle(probe).color;
  }
  probe.remove();
  const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  pixel.fillStyle = PALETTE.card;
  pixel.fillRect(0, 0, 1, 1);
  PALETTE.dark = pixel.getImageData(0, 0, 1, 1).data[1] < 128;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const DISTANCE = 4.4;
const TRAVEL = 0.65;
type P2 = [x: number, y: number, depth: number, scale: number];

/** How long a piece of a line or surface may be, next to the figure's size, and still be painted in one go at one depth. */
const PIECE = 0.15;
/** Points of a see-through grid that turn less than this (as a cosine) belong to one smooth curve. */
const SMOOTH = 0.8;
/** A figure ready to paint: every point once, and its lines and surfaces as short runs of those points. */
interface Mesh { points: V3[]; lines: { on: number[]; line: Line }[]; tiles: { polygons: number[][]; tile: Tile }[] }

function prepare(model: Model, reach: number): Mesh {
  const points: V3[] = [], known = new Map<string, number>();
  const id = (p: V3) => {
    const key = p.map((x) => Math.round(x * 1e5)).join();
    let i = known.get(key);
    if (i === undefined) { known.set(key, (i = points.length)); points.push(p); }
    return i;
  };
  const far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // Lines that carry straight on from one another are one line; then cut that into pieces of about equal length.
  const lines: Mesh["lines"] = [], runs: { on: number[]; line: Line }[] = [];
  for (const line of model.lines) {
    if (!line.at) continue;
    const on = line.at.map(id), last = runs[runs.length - 1];
    if (last && last.line.hue === line.hue && last.line.strong === line.strong && last.on[last.on.length - 1] === on[0]) last.on.push(...on.slice(1));
    else runs.push({ on, line });
  }
  for (const { on, line } of runs) {
    let piece = [on[0]], long = 0;
    for (let i = 1; i < on.length; i++) {
      const step = far(points[on[i - 1]], points[on[i]]);
      if (piece.length > 1 && long + step > PIECE * reach) { lines.push({ on: piece, line }); piece = [on[i - 1]]; long = 0; }
      piece.push(on[i]);
      long += step;
    }
    if (piece.length > 1) lines.push({ on: piece, line });
  }

  // A grid of four-sided cells is a curved surface, so its cells get curved sides, bending the way the grid itself does.
  const isCell = (t: Tile) => !t.part && t.at.length === 4;
  const beside = new Map<number, Set<number>>();
  for (const t of model.tiles) if (isCell(t)) t.at.forEach((p, i) => {
    const a = id(p), b = id(t.at[(i + 1) % 4]);
    for (const [x, y] of [[a, b], [b, a]]) beside.set(x, (beside.get(x) ?? new Set()).add(y));
  });
  /** The point that carries on from a through b, if the grid does. */
  const next = (a: number, b: number) => {
    const [p, q] = [points[a], points[b]];
    let best: V3 | null = null, most = SMOOTH;
    for (const c of beside.get(b)!) {
      const r = points[c], cos = ((q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1]) + (q[2] - p[2]) * (r[2] - q[2])) / (far(p, q) * far(q, r) || 1);
      if (c !== a && cos > most) { most = cos; best = r; }
    }
    return best;
  };
  const side = (a: number, b: number) => {
    const [p, q, before, after] = [points[a], points[b], next(b, a), next(a, b)];
    if (a === b || (!before && !after)) return [a];
    return [a, ...[0.25, 0.5, 0.75].map((t) => id([0, 1, 2].map((k) => {
      const chord = q[k] - p[k];
      let start = before ? (q[k] - before[k]) / 2 : 0, end = after ? (after[k] - p[k]) / 2 : 0;
      if (!before) start = 2 * chord - end;
      if (!after) end = 2 * chord - start;
      return p[k] + chord * t * t * (3 - 2 * t) + start * t * (1 - t) ** 2 - end * t * t * (1 - t);
    }) as V3))];
  };

  const tiles: Mesh["tiles"] = [], patches = new Map<string, { at: V3; polygons: number[][] }[]>();
  for (const tile of model.tiles) {
    const on = tile.at.map(id);
    if (!tile.part) { tiles.push({ polygons: [isCell(tile) ? on.flatMap((a, i) => side(a, on[(i + 1) % 4])) : on], tile }); continue; }
    // Small parts that lie together are painted together: quicker, and without hairlines between them.
    const look = `${tile.hue} ${tile.clear}`, near = patches.get(look) ?? [], at = [0, 1, 2].map((k) => tile.at.reduce((s, p) => s + p[k], 0) / tile.at.length) as V3;
    patches.set(look, near);
    const home = near.find((n) => far(n.at, at) < PIECE * reach);
    if (home) home.polygons.push(on);
    else { const patch = { at, polygons: [on] }; near.push(patch); tiles.push({ polygons: patch.polygons, tile }); }
  }
  return { points, lines, tiles };
}
/** The outer corners of a set of points, which are all it takes to find how far the set reaches. */
function hull(points: [number, number][]) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: [number, number][]) => {
    const out: [number, number][] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

export class Stage {
  /** Called with the dot someone tapped. */
  onpick: (id: string) => void = () => {};
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private model: Model = { dots: [], lines: [], tiles: [] };
  private mesh: Mesh = { points: [], lines: [], tiles: [] };
  private places = new Map<string, V3>();
  private glow: Glow = { lit: [], paths: [] };
  private levels = new Map<string, number>();
  private t = 1;
  private yaw = 0;
  private pitch = 0;
  private zoom = 1;
  private sway = 0;
  /** People who turn a figure themselves don't want it drifting. */
  private held = false;
  private centre: V3 = [0, 0, 0];
  private size = [1, 1];
  /** The outermost points as [distance from the upright axis, height], for fitting. */
  private points: [number, number][] = [];
  private width = 0;
  private height = 0;
  private unit = 1;
  private spots: { id: string; x: number; y: number; r: number; depth: number }[] = [];
  private running = 0;
  private visible = false;
  private last = 0;
  private settled = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d")!;
    new ResizeObserver(() => this.wake()).observe(canvas);
    this.pointer();
    canvas.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[e.key];
      if (by && !this.model.flat) this.turn(by[0], by[1]);
      else if (e.key === "+" || e.key === "=") this.zoom = clamp(this.zoom * 1.15, 0.7, 3);
      else if (e.key === "-") this.zoom = clamp(this.zoom / 1.15, 0.7, 3);
      else if (e.key === "0") this.reset();
      else return;
      e.preventDefault();
      this.wake();
    });
  }

  show(model: Model) {
    const first = !this.places.size;
    this.model = model;
    for (const d of model.dots) if (first || calm.matches || !this.places.has(d.id)) this.places.set(d.id, d.at);
    if (first) this.reset();
    this.measure();
    this.canvas.classList.toggle("flat", !!model.flat);
    this.wake();
  }
  light(glow: Glow, travel = true) {
    this.glow = glow;
    this.t = travel && !calm.matches ? 0 : 1;
    this.wake();
  }
  reset() {
    this.yaw = this.model.yaw ?? -0.4;
    this.pitch = this.model.pitch ?? 0.5;
    this.zoom = 1;
    this.held = false;
    this.wake();
  }
  setVisible(on: boolean) {
    this.visible = on;
    // Give back the memory of figures that are far off screen.
    if (!on) { cancelAnimationFrame(this.running); this.running = 0; this.canvas.width = this.canvas.height = 0; this.width = 0; }
    else this.wake();
  }
  turn(yaw: number, pitch: number) {
    this.held = true;
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, -1.5, 1.5);
    this.wake();
  }

  private pointer() {
    const c = this.canvas;
    let from: { x: number; y: number; moved: number } | null = null;
    c.addEventListener("pointerdown", (e) => { from = { x: e.clientX, y: e.clientY, moved: 0 }; });
    c.addEventListener("pointermove", (e) => {
      if (!from) { c.classList.toggle("over", !!this.near(e)); return; }
      const dx = e.clientX - from.x, dy = e.clientY - from.y;
      from.moved += Math.abs(dx) + Math.abs(dy);
      if (from.moved < 6) return;
      if (!c.hasPointerCapture(e.pointerId)) c.setPointerCapture(e.pointerId);
      Object.assign(from, { x: e.clientX, y: e.clientY });
      if (!this.model.flat) this.turn(dx * 0.008, dy * 0.008);
    });
    const end = (e: PointerEvent) => {
      if (from && from.moved < 6 && e.type === "pointerup") { const id = this.near(e); if (id) this.onpick(id); }
      from = null;
    };
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
    c.addEventListener("pointerleave", () => c.classList.remove("over"));
  }
  /** The dot under the pointer; of several, the one in front. */
  private near(e: PointerEvent) {
    const box = this.canvas.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    const reach = e.pointerType === "touch" ? 14 : 5;
    let best = "", score = Infinity;
    for (const s of this.spots) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < s.r + reach && d + s.depth * 6 < score) { score = d + s.depth * 6; best = s.id; }
    }
    return best;
  }

  /** Finds the middle and the size of the figure, so that it fits whichever way it is turned. */
  private measure() {
    const all = [...this.model.dots.map((d) => d.at), ...this.model.lines.flatMap((l) => l.at ?? []), ...this.model.tiles.flatMap((t) => t.at)];
    const low = [0, 1, 2].map((i) => Math.min(...all.map((p) => p[i]))), high = [0, 1, 2].map((i) => Math.max(...all.map((p) => p[i])));
    this.centre = [0, 1, 2].map((i) => (low[i] + high[i]) / 2) as V3;
    const out = Math.max(...all.map((p) => Math.hypot(p[0] - this.centre[0], p[2] - this.centre[2])));
    this.size = [this.model.flat ? (high[0] - low[0]) / 2 : out, (high[1] - low[1]) / 2];
    // Mirrored, because any point may be turned to the far side.
    this.points = hull(all.flatMap((p): [number, number][] => { const r = Math.hypot(p[0] - this.centre[0], p[2] - this.centre[2]), y = p[1] - this.centre[1]; return [[r, y], [-r, y]]; })).filter(([r]) => r >= 0);
    this.mesh = prepare(this.model, Math.max(...this.size));
  }

  wake() {
    this.settled = false;
    if (this.visible && !this.running) { this.last = performance.now(); this.running = requestAnimationFrame((t) => this.frame(t)); }
  }

  private frame(now: number) {
    this.running = 0;
    const dt = clamp((now - this.last) / 1000, 0.001, 0.05);
    this.last = now;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, ratio = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    if (this.canvas.width !== Math.round(w * ratio) || this.canvas.height !== Math.round(h * ratio)) {
      this.canvas.width = Math.round(w * ratio);
      this.canvas.height = Math.round(h * ratio);
      this.width = w; this.height = h;
    }
    this.g.setTransform(ratio, 0, 0, ratio, 0, 0);
    let busy = this.t < 1;
    this.t = Math.min(1, this.t + dt / TRAVEL);
    for (const d of this.model.dots) {
      const at = this.places.get(d.id) ?? d.at;
      const far = Math.hypot(at[0] - d.at[0], at[1] - d.at[1], at[2] - d.at[2]);
      if (far > 1e-3) { this.places.set(d.id, mix(at, d.at, 1 - Math.exp(-dt * 6))); busy = true; } else this.places.set(d.id, d.at);
      const want = this.glow.lit.includes(d.id) ? 1 : 0, is = this.levels.get(d.id) ?? 0;
      const next = calm.matches || Math.abs(want - is) < 0.01 ? want : is + (want - is) * (1 - Math.exp(-dt * 9));
      if (next !== want) busy = true;
      this.levels.set(d.id, next);
    }
    // A slow sway while nobody is holding it: depth is easiest to see when near and far move against each other.
    if (!this.model.flat && !calm.matches && !this.held) { this.sway += dt; busy = true; }
    this.paint();
    this.settled = !busy;
    if (busy && this.visible && !document.hidden) this.running = requestAnimationFrame((t) => this.frame(t));
  }
  /** True when nothing on this stage is moving any more. */
  get still() { return this.settled; }

  /** Cosine and sine of the turn and of the tilt, as painted now. */
  private turned = [1, 0, 1, 0];
  private project(p: V3): P2 {
    const [x, y, z] = [p[0] - this.centre[0], p[1] - this.centre[1], p[2] - this.centre[2]];
    if (this.model.flat) return [this.width / 2 + x * this.unit, this.height / 2 - y * this.unit, 0, 1];
    const [c, s, cp, sp] = this.turned;
    const x1 = x * c + z * s, z1 = z * c - x * s;
    const y2 = y * cp - z1 * sp, z2 = z1 * cp + y * sp;
    const reach = Math.max(this.size[0], this.size[1]);
    const scale = DISTANCE / (DISTANCE - z2 / reach);
    return [this.width / 2 + x1 * this.unit * scale, this.height / 2 - y2 * this.unit * scale, -z2 / reach, scale];
  }

  private paint() {
    const { g, model, width: W, height: H } = this;
    const small = W < 460, pad = small ? 20 : 30;
    const [out, tall] = this.size;
    let wide = out, high = tall;
    if (!model.flat) {
      // The furthest any point can reach on screen at this tilt, whichever way the figure is turned.
      const [c, s, reach] = [Math.cos(this.pitch), Math.sin(this.pitch), Math.max(out, tall)];
      wide = high = 0;
      for (const [r, y] of this.points) {
        for (const z of [r, -r]) high = Math.max(high, Math.abs(y * c - z * s) * (DISTANCE / (DISTANCE - (z * c + y * s) / reach)));
        wide = Math.max(wide, (r * DISTANCE) / (DISTANCE - (y * s) / reach));
      }
      wide *= 1.02;
    }
    this.unit = this.zoom * Math.min((W / 2 - pad) / (wide || 1), (H / 2 - pad * 0.8) / (high || 1));
    const yaw = this.yaw + 0.16 * Math.sin(this.sway * 0.45);
    this.turned = [Math.cos(yaw), Math.sin(yaw), Math.cos(this.pitch), Math.sin(this.pitch)];
    const seen = this.mesh.points.map((p) => this.project(p));
    g.clearRect(0, 0, W, H);
    g.lineJoin = g.lineCap = "round";
    const { dark } = PALETTE;
    const items: { depth: number; draw: () => void }[] = [];
    /**
     * Fills polygons that lie side by side in one go, so that no hairlines show between them. Where the surface folds over at
     * the figure's edge, the side facing the viewer and the side facing away are two layers and are filled one after the other.
     */
    const fill = (polygons: P2[][]) => {
      const sides: P2[][][] = [[], []];
      for (const on of polygons) {
        let area = 0;
        for (let i = 0, j = on.length - 1; i < on.length; j = i++) area += on[j][0] * on[i][1] - on[i][0] * on[j][1];
        sides[area < 0 ? 0 : 1].push(on);
      }
      for (const side of sides) if (side.length) {
        g.beginPath();
        for (const on of side) { on.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); }
        g.fill();
      }
    };
    // Far things fade towards the background.
    const air = (depth: number) => (model.flat ? 1 : clamp(0.72 - depth * 0.42, 0.3, 1));

    for (const { polygons, tile } of this.mesh.tiles) {
      const shapes = polygons.map((on) => on.map((i) => seen[i]));
      let depth = 0, n = 0;
      for (const on of shapes) for (const p of on) { depth += p[2]; n++; }
      depth /= n;
      items.push({ depth, draw: () => {
        const colour = tile.hue === undefined ? PALETTE.accent : `oklch(${dark ? 0.62 : 0.74} ${dark ? 0.09 : 0.1} ${tile.hue})`;
        g.fillStyle = g.strokeStyle = colour;
        g.globalAlpha = (tile.clear ?? (tile.hue === undefined ? 0.07 : dark ? 0.2 : 0.26)) * (0.55 + 0.6 * air(depth));
        fill(shapes);
        if (tile.part) return;
        g.globalAlpha *= 1.3;
        g.lineWidth = 0.75;
        g.stroke();
      } });
    }

    const drawLine = (pts: P2[], line: Line, on: number) => {
      const p = pts[0], depth = (p[2] + pts[pts.length - 1][2]) / 2;
      items.push({ depth: depth - 0.01, draw: () => {
        g.beginPath();
        for (const q of pts) g.lineTo(q[0], q[1]);
        g.strokeStyle = on > 0.5 ? PALETTE.play : line.hue !== undefined ? `oklch(${dark ? 0.66 : 0.6} 0.1 ${line.hue})` : line.strong ? PALETTE.accent : PALETTE.soft;
        g.globalAlpha = air(depth) * (on > 0.5 ? 1 : line.strong ? 0.85 : line.hue !== undefined ? 0.7 : 0.38);
        g.lineWidth = (on > 0.5 ? 2.5 : line.strong ? 2 : 1.1) * p[3];
        // Flat ends, or see-through pieces would show a bead wherever they overlap.
        g.lineCap = "butt";
        g.stroke();
        g.lineCap = "round";
      } });
    };
    for (const line of model.lines) {
      if (line.ends) {
        const [a, b] = line.ends.map((id) => this.places.get(id));
        if (a && b) drawLine([this.project(a), this.project(b)], line, Math.min(...line.ends.map((id) => this.levels.get(id) ?? 0)));
      }
    }
    for (const { on, line } of this.mesh.lines) drawLine(on.map((i) => seen[i]), line, 0);

    // The chord in motion: one ball on a chord map, or a triangle whose corners travel on a note map.
    const soft = this.t < 0.5 ? 2 * this.t * this.t : 1 - (-2 * this.t + 2) ** 2 / 2;
    const movers = this.glow.paths.map((path) => this.along(path, soft));
    const corners = movers.filter((m) => m).map((m) => this.project(m!));
    const overlay = () => {
      this.glow.paths.forEach((path) => {
        if (path.length < 2) return;
        g.beginPath();
        let pen = false;
        const end = soft * (path.length - 1);
        path.forEach((p, i) => { if (!p || i > end) { pen = false; return; } const [x, y] = this.project(p); pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true; });
        g.strokeStyle = PALETTE.play;
        g.globalAlpha = this.glow.paths.length === 1 ? 0.8 : 0.25;
        g.lineWidth = 2.5;
        g.setLineDash([1, 6]);
        g.stroke();
        g.setLineDash([]);
      });
      const skin = this.glow.skin;
      if (skin) {
        g.fillStyle = PALETTE.play;
        g.globalAlpha = 0.5 * soft;
        fill(skin.map((piece) => piece.map((p) => this.project(p))));
      }
      if (corners.length > 2 && !(skin && this.t === 1)) {
        g.fillStyle = g.strokeStyle = PALETTE.play;
        const faces = corners.length === 3 ? [corners] : corners.map((_, skip) => corners.filter((_, i) => i !== skip));
        for (const f of faces) {
          g.beginPath();
          f.forEach((p) => g.lineTo(p[0], p[1]));
          g.closePath();
          g.globalAlpha = faces.length === 1 ? 0.3 : 0.12;
          g.fill();
          g.globalAlpha = faces.length === 1 ? 1 : 0.7;
          g.lineWidth = 2.5;
          g.stroke();
        }
      } else if (corners.length === 2) {
        g.beginPath(); corners.forEach((p) => g.lineTo(p[0], p[1]));
        g.globalAlpha = 1; g.strokeStyle = PALETTE.play; g.lineWidth = 3; g.stroke();
      } else if (corners.length === 1 && this.t < 1) {
        g.globalAlpha = 1; g.fillStyle = PALETTE.play;
        g.beginPath(); g.arc(corners[0][0], corners[0][1], 8 * corners[0][3], 0, 7); g.fill();
      }
      g.globalAlpha = 1;
    };

    this.spots = [];
    const late: { depth: number; draw: () => void }[] = [];
    for (const dot of model.dots) {
      const p = this.project(this.places.get(dot.id) ?? dot.at), on = this.levels.get(dot.id) ?? 0;
      const font = Math.max(small ? 8.5 : 9, (small ? 11 : 13) * (dot.size ?? 1) * clamp(p[3], 0.75, 1.3)) * (1 + 0.18 * on);
      g.font = `${on > 0.5 ? 700 : 600} ${font}px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
      const label = dot.label ?? (on > 0.5 ? dot.tag : undefined);
      const wide = label ? g.measureText(label).width : 0;
      const ry = label ? font * (dot.sub ? 1.05 : 0.78) : 2.2 * p[3] * (dot.size ?? 1) * (1 + on);
      const rx = label ? Math.max(ry, wide / 2 + font * 0.36) : ry;
      this.spots.push({ id: dot.id, x: p[0], y: p[1], r: Math.max(rx * 0.8, ry), depth: p[2] });
      const draw = () => {
        const alpha = on > 0.02 ? 1 : air(p[2]) * (dot.dim ? 0.35 : 1);
        if (!dot.bare || on > 0.5) {
          g.beginPath();
          g.roundRect(p[0] - rx, p[1] - ry, rx * 2, ry * 2, ry);
          // An opaque base first, so a label is never crossed by what lies behind it.
          if (label) { g.globalAlpha = dot.dim ? 0.5 : 0.35 + 0.65 * alpha; g.fillStyle = PALETTE.bg; g.fill(); }
          g.globalAlpha = alpha;
          g.fillStyle = on > 0.5 ? PALETTE.play : dot.hue === undefined ? (label ? PALETTE.card : PALETTE.soft) : `oklch(${dark ? 0.38 : 0.89} ${dark ? 0.06 : 0.07} ${dot.hue})`;
          g.fill();
          if (label) {
            g.strokeStyle = on > 0.5 ? PALETTE.play : dot.hue === undefined ? PALETTE.soft : `oklch(${dark ? 0.62 : 0.66} 0.1 ${dot.hue})`;
            g.lineWidth = 1;
            g.stroke();
          }
        }
        if (label) {
          g.globalAlpha = dot.bare && on < 0.5 ? alpha * 0.75 : Math.max(alpha, dot.dim ? 0.4 : 0.6);
          g.font = `${on > 0.5 ? 700 : 600} ${font}px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
          g.textAlign = "center";
          g.textBaseline = "alphabetic";
          g.fillStyle = on > 0.5 ? "#221700" : PALETTE.ink;
          g.fillText(label, p[0], p[1] + font * (dot.sub ? 0.08 : 0.34));
          if (dot.sub) { g.font = `500 ${Math.max(8, font * 0.68)}px "Segoe UI", system-ui, sans-serif`; g.fillText(dot.sub, p[0], p[1] + font * 0.76); }
        }
        g.globalAlpha = 1;
      };
      (on > 0.3 ? late : items).push({ depth: p[2] - 0.03, draw });
    }
    items.sort((a, b) => b.depth - a.depth).forEach((i) => i.draw());
    g.globalAlpha = 1;
    overlay();
    late.sort((a, b) => b.depth - a.depth).forEach((i) => i.draw());
  }

  private along(path: Path, t: number): V3 | null {
    if (!path.length) return null;
    const at = t * (path.length - 1), i = Math.min(path.length - 1, Math.floor(at));
    const a = path[i] ?? path[i + 1], b = path[Math.min(path.length - 1, i + 1)];
    return a && b ? mix(a, b, at - i) : a ?? null;
  }
}
