// Draws the space of three-note chords: a three-sided column bent into a ring and joined after a third of a turn.
// Painted back to front on a 2D canvas, so the far side always shows through.

import { TAU, ringSpot, type V3 } from "../family/geometry.ts";
import { LINKS, PLACES, SCALE, pathBetween, placeName, shortName } from "./triads.ts";

export interface ColumnView {
  /** How sure the model is of each place, 0 to 1. */
  levels: ArrayLike<number>;
  /** The place of the chord playing now, or -1, and those of the chords its extra notes add. */
  main: number;
  seconds: readonly number[];
  /** Places lit together, as equals. */
  group?: readonly number[];
  /** The side of the ring to look at, in radians; otherwise the view follows the chords. */
  stand?: number;
  /** What the chord playing now is called, and whether it has more notes than its place holds. */
  name: string;
  partial: boolean;
  flats: boolean;
  /** Places visited, oldest first, ending with the current one, and how far the last step has got, 0 to 1. */
  trail: readonly number[];
  step: number;
}
export const quietColumn = (): ColumnView => ({ levels: new Float32Array(PLACES.length), main: -1, seconds: [], name: "", partial: false, flats: false, trail: [], step: 1 });

const START = { yaw: 0.25, tilt: 0.72, zoom: 1 };
const MAX_TILT = 1.35;
/** How far to the side a chord may be before the ring turns to bring it round. */
const SIDE = 1.15;
const DISTANCE = 4.4;
const TRAIL = 5;
const FONT = '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif';
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ease = (x: number, to: number, dt: number, time: number) => to + (x - to) * Math.exp((-3 * dt) / time);
const wrap = (a: number) => a - TAU * Math.round(a / TAU);

/** The turn that brings an angle of the ring into sight, moving no farther than it must. */
export function turnTo(angle: number, yaw: number) {
  const off = wrap(angle + yaw);
  return Math.abs(off) <= SIDE ? yaw : yaw - (off - Math.sign(off) * SIDE * 0.6);
}

// The whole column has room for every possible chord. This slim one inside it has the same three sides and the same twist:
// its edges run through the diminished chords. The true walls, where notes double up, are four times as far out.
const CUT = 0.25;
const corner = (sum: number, k: number): V3 => ringSpot({ sum, gaps: [0, 1, 2].map((i) => (i === k ? 4 + 8 * CUT : 4 - 4 * CUT)) }, SCALE);
/** Each piece is painted in one go at one depth, but its outline has this many bends, so that it looks like a curve. */
const BENDS = 4;
const PIECES = 48;
/** The three edges, end to end. */
const EDGES = [0, 1, 2].map((k) => Array.from({ length: PIECES * BENDS + 1 }, (_, i) => corner(i / BENDS / 4, k)));
const STRANDS = LINKS.map(([a, b]) => ({ at: pathBetween(a, b, 3 * BENDS), plain: [a, b].every((p) => PLACES[p].kind !== "dim" && PLACES[p].kind !== "sus4") }));
const REACH = PLACES.map((p) => [Math.hypot(p.at[0], p.at[2]), p.at[1]]);

type Colours = Record<"ink" | "soft" | "card" | "bg" | "accent" | "play" | "second" | "on-second", string> & { dark: boolean };

export class Column {
  view = quietColumn();
  follow = true;
  /** Drawing stops while the other view is on show. */
  on = false;
  fps = 0;
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private paint = {} as Colours;
  private at = { ...START };
  private to = { ...START };
  private sway = 0;
  private sought = -1;
  private clock = 0;
  private last = 0;
  private width = 1;
  private height = 1;
  private levels = new Float32Array(PLACES.length);
  private amber = new Float32Array(PLACES.length);
  private blue = new Float32Array(PLACES.length);
  private group = new Float32Array(PLACES.length);
  /** How far each second chord's name floats from its place, to stand clear of the main one. */
  private lift = PLACES.map((): V3 => [0, 0, 0]);
  private paths = new Map<string, V3[]>();
  private calm = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d")!;
    this.colours();
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => this.colours());
    requestAnimationFrame((t) => this.frame(t));
  }

  turn(yaw: number, tilt: number) { this.to.yaw += yaw; this.to.tilt = clamp(this.to.tilt + tilt, -MAX_TILT, MAX_TILT); }
  zoom(by: number) { this.to.zoom = clamp(this.to.zoom * by, 0.6, 3); }
  reset() { this.to = { ...this.to, tilt: START.tilt, zoom: 1 }; }

  private colours() {
    const probe = document.body.appendChild(document.createElement("i"));
    for (const name of ["ink", "soft", "card", "bg", "accent", "play", "second", "on-second"] as const) {
      probe.style.color = `var(--${name})`;
      this.paint[name] = getComputedStyle(probe).color;
    }
    probe.remove();
    const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    pixel.fillStyle = this.paint.card;
    pixel.fillRect(0, 0, 1, 1);
    this.paint.dark = pixel.getImageData(0, 0, 1, 1).data[1] < 128;
  }

  private frame(now: number) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = clamp((now - this.last) / 1000, 0.001, 0.1);
    this.last = now;
    if (!this.on) return;
    this.fps += (1 / dt - this.fps) * 0.05;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, ratio = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    if (this.canvas.width !== Math.round(w * ratio) || this.canvas.height !== Math.round(h * ratio)) {
      this.canvas.width = Math.round(w * ratio);
      this.canvas.height = Math.round(h * ratio);
    }
    this.width = w; this.height = h;
    this.g.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.move(dt);
    this.draw();
  }

  private move(dt: number) {
    const { view: v, at, to } = this, calm = this.calm.matches;
    this.clock += dt;
    if (this.follow && v.stand !== undefined) to.yaw -= wrap(v.stand + to.yaw);
    else if (this.follow) {
      if (v.main >= 0) { if (v.main !== this.sought) to.yaw = turnTo(PLACES[v.main].angle, to.yaw); }
      else if (!calm && !v.trail.length) to.yaw += dt * 0.1;
      this.sought = v.main;
    } else this.sought = -1;
    const time = calm ? 0.01 : this.follow ? 0.9 : 0.15;
    at.yaw = ease(at.yaw, to.yaw, dt, time);
    at.tilt = ease(at.tilt, to.tilt, dt, time);
    at.zoom = ease(at.zoom, to.zoom, dt, calm ? 0.01 : 0.2);
    // A gentle sway, because depth is easiest to see when things move against each other.
    this.sway = ease(this.sway, calm || !this.follow || v.main < 0 ? 0 : 0.11 * Math.sin(this.clock * 0.55), dt, 0.8);
    for (let i = 0; i < PLACES.length; i++) {
      this.levels[i] = ease(this.levels[i], v.levels[i], dt, 0.18);
      this.amber[i] = ease(this.amber[i], i === v.main ? 1 : 0, dt, 0.18);
      this.blue[i] = ease(this.blue[i], v.seconds.includes(i) ? 1 : 0, dt, 0.18);
      this.group[i] = ease(this.group[i], v.group?.includes(i) ? 1 : 0, dt, 0.18);
      // Straight away from the main chord and up or down, fixed in space, so the name turns with the picture and never slides.
      const from = v.main >= 0 && v.seconds.includes(i) ? PLACES[i].at.map((x, k) => x - PLACES[v.main].at[k]) : null, long = from ? Math.hypot(...from) || 1 : 1;
      for (let k = 0; k < 3; k++) this.lift[i][k] = ease(this.lift[i][k], from ? (from[k] / long) * 0.1 + (k === 1 ? (from[1] < 0 ? -0.22 : 0.22) : 0) : 0, dt, 0.18);
    }
  }

  private route(a: number, b: number) {
    const key = `${a},${b}`;
    if (!this.paths.has(key)) this.paths.set(key, pathBetween(a, b));
    return this.paths.get(key)!;
  }

  private draw() {
    const { g, view: v, paint, width: W, height: H } = this;
    const yaw = this.at.yaw + this.sway;
    const [c, s, ct, st] = [Math.cos(yaw), Math.sin(yaw), Math.cos(this.at.tilt), Math.sin(this.at.tilt)];
    // Room for the furthest chord at this tilt, whichever way the ring is turned.
    let wide = 0, high = 0;
    for (const [r, y] of REACH) for (const z of [r, -r]) {
      const near = DISTANCE / (DISTANCE - (z * ct + y * st));
      high = Math.max(high, Math.abs(y * ct - z * st) * near);
      wide = Math.max(wide, (r * DISTANCE) / Math.sqrt(DISTANCE * DISTANCE - r * r));
    }
    const small = clamp(Math.min(W, H) / 700, 0.62, 1.15), pad = 46 * small;
    const unit = this.at.zoom * Math.min((W / 2 - pad) / wide, (H / 2 - pad) / high);
    const project = ([x, y, z]: V3) => {
      const x1 = x * c + z * s, z1 = z * c - x * s, y2 = y * ct - z1 * st, z2 = z1 * ct + y * st, scale = DISTANCE / Math.max(0.4, DISTANCE - z2);
      return { x: W / 2 + x1 * unit * scale, y: H / 2 - y2 * unit * scale, depth: -z2, scale };
    };
    const air = (depth: number) => clamp(0.68 - depth * 0.36, 0.22, 1);
    g.clearRect(0, 0, W, H);
    g.lineJoin = "round";
    const items: { depth: number; draw: () => void }[] = [];
    type Spot = ReturnType<typeof project>;
    const stroke = (on: Spot[], colour: string, width: number, alpha: number) => {
      for (let i = 0; i + 1 < on.length; i += BENDS) {
        const [p, q] = [on[i], on[i + BENDS]], depth = (p.depth + q.depth) / 2;
        items.push({ depth, draw: () => {
          g.beginPath(); for (let j = i; j <= i + BENDS; j++) g.lineTo(on[j].x, on[j].y);
          g.strokeStyle = colour; g.lineWidth = width * p.scale; g.globalAlpha = alpha * air(depth);
          g.stroke();
        } });
      }
    };

    const edges = EDGES.map((edge) => edge.map(project));
    edges.forEach((a, k) => {
      const b = edges[(k + 1) % 3];
      for (let i = 0; i < PIECES * BENDS; i += BENDS) {
        const end = i + BENDS, depth = (a[i].depth + a[end].depth + b[i].depth + b[end].depth) / 4;
        items.push({ depth, draw: () => {
          g.beginPath(); for (let j = i; j <= end; j++) g.lineTo(a[j].x, a[j].y); for (let j = end; j >= i; j--) g.lineTo(b[j].x, b[j].y); g.closePath();
          g.fillStyle = paint.accent; g.globalAlpha = 0.085 * (0.5 + air(depth)); g.fill();
        } });
      }
    });
    for (const edge of edges) stroke(edge, paint.accent, 1.4, 0.55);
    for (const { at, plain } of STRANDS) stroke(at.map(project), paint.soft, plain ? 1.3 : 0.9, plain ? 0.6 : 0.3);

    // The way here: beads along the straight line from chord to chord, smaller the longer ago.
    const steps = v.trail.length - 1;
    let mover: V3 | null = null;
    for (let i = Math.max(0, steps - TRAIL); i < steps; i++) {
      if (v.trail[i] < 0 || v.trail[i + 1] < 0) continue;
      const path = this.route(v.trail[i], v.trail[i + 1]), done = i === steps - 1 && !this.calm.matches ? v.step : 1;
      if (done < 1) mover = path[Math.round(done * (path.length - 1))];
      path.forEach((at, j) => {
        const t = j / (path.length - 1), fade = Math.max(0, 1 - (steps - 1 - i + 1 - t) / TRAIL);
        if (t > done || (j % 2 && path.length > 13)) return;
        const p = project(at);
        items.push({ depth: p.depth - 0.02, draw: () => {
          g.beginPath(); g.arc(p.x, p.y, (1.4 + 3 * fade) * p.scale * small, 0, 7);
          g.fillStyle = paint.accent; g.globalAlpha = Math.max(0.25, fade ** 0.7); g.fill();
        } });
      });
    }

    const front: typeof items = [];
    for (const [i, place] of PLACES.entries()) {
      const home = project(place.at), p = project(place.at.map((x, k) => x + this.lift[i][k]) as V3);
      const amber = this.amber[i], blue = this.blue[i], group = this.group[i], level = this.levels[i], known = Math.max(amber, blue, group), gold = Math.max(amber, group) >= blue;
      const main = i === v.main, named = place.kind === "maj" || place.kind === "min";
      const label = main ? v.name : known > 0.5 ? placeName(i, v.flats) : shortName(i, v.flats);
      const tail = main ? (v.partial ? `at ${placeName(i, v.flats)}` : "") : "";
      const size = small * clamp(p.scale, 0.75, 1.35) * ((named ? 14 : place.kind === "aug" ? 13 : 11) + 3 * Math.sqrt(level) * (1 - known) + 12 * amber + 4 * Math.max(blue, group) * (1 - amber));
      const alpha = Math.max(known, 0.25 + 0.75 * Math.sqrt(level), air(p.depth) * (named ? 1 : 0.72));
      g.font = `${known > 0.5 ? 750 : 600} ${size}px ${FONT}`;
      const text = g.measureText(label).width;
      g.font = `600 ${size * 0.5}px ${FONT}`;
      const rx = Math.max(text, tail ? g.measureText(tail).width : 0) / 2 + size * 0.42, ry = size * (tail ? 1.02 : 0.76);
      const draw = () => {
        if (blue > 0.3 && Math.hypot(p.x - home.x, p.y - home.y) > ry) {
          g.globalAlpha = known; g.strokeStyle = paint.second; g.lineWidth = 2;
          g.beginPath(); g.moveTo(home.x, home.y); g.lineTo(p.x, p.y); g.stroke();
        }
        const pill = () => { g.beginPath(); g.roundRect(p.x - rx, p.y - ry, rx * 2, ry * 2, Math.min(ry, size * 0.8)); };
        if (amber > 0.03) {
          const glow = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, rx * 2.1);
          glow.addColorStop(0, paint.play); glow.addColorStop(1, paint.play.replace(/^rgb\((.*)\)$/, "rgba($1, 0)")); // the same amber, so the edge never turns grey
          g.globalAlpha = 0.4 * amber; g.fillStyle = glow; g.beginPath(); g.arc(p.x, p.y, rx * 2.1, 0, 7); g.fill();
        }
        // An opaque base first, so a name is never crossed by what lies behind it.
        pill(); g.globalAlpha = 0.3 + 0.7 * alpha; g.fillStyle = paint.bg; g.fill();
        const hue = place.kind === "aug" ? "" : ` ${((place.root * 7) % 12) * 30}`;
        pill(); g.globalAlpha = alpha; g.fillStyle = hue && named ? `oklch(${paint.dark ? 0.36 : 0.9} 0.055${hue})` : paint.card; g.fill();
        if (level > 0.02 && known < 1) { g.globalAlpha = Math.min(1, level * 1.2) * 0.45; g.fillStyle = paint.soft; g.fill(); }
        if (known > 0.01) { g.globalAlpha = known; g.fillStyle = gold ? paint.play : paint.second; g.fill(); }
        g.globalAlpha = alpha;
        // A second ring as well as blue, so it never depends on telling colours apart.
        g.strokeStyle = known > 0.5 ? (gold ? paint.play : paint.ink) : level > 0.05 ? paint.ink : paint.soft;
        g.lineWidth = blue > 0.5 ? 2.5 : level > 0.05 ? 1.6 : 0.9;
        g.stroke();
        g.textAlign = "center"; g.textBaseline = "alphabetic";
        g.globalAlpha = Math.max(0.6, alpha);
        g.fillStyle = known > 0.5 ? (gold ? "#221700" : paint["on-second"]) : paint.ink;
        g.font = `${known > 0.5 ? 750 : 600} ${size}px ${FONT}`;
        g.fillText(label, p.x, p.y + size * (tail ? 0.12 : 0.35));
        if (tail) { g.font = `600 ${size * 0.5}px ${FONT}`; g.fillText(tail, p.x, p.y + size * 0.68); }
      };
      (known > 0.3 ? front : items).push({ depth: (known > 0.3 && !main ? 10 : 0) + p.depth - 0.03, draw });
    }
    items.sort((a, b) => b.depth - a.depth).forEach((i) => i.draw());
    front.sort((a, b) => b.depth - a.depth).forEach((i) => i.draw());
    if (mover) {
      const p = project(mover);
      g.globalAlpha = 1; g.fillStyle = paint.play; g.strokeStyle = paint.ink; g.lineWidth = 1.5;
      g.beginPath(); g.arc(p.x, p.y, 9 * p.scale * small, 0, 7); g.fill(); g.stroke();
    }
    g.globalAlpha = 1;
  }
}
