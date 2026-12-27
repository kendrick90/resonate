// Draws the torus with WebGL2, and its names on a 2D canvas on top.

import { noteName } from "../analysis.ts";
import { MAX_TILT, RING, TUBE, clear, standForAll, type Stand } from "./sight.ts";
import { EDGES, MAIN, SECOND, TILES, noteAt, tileCentre, tileCorners, tileName, wrap, type Angles } from "./tonnetz.ts";

export interface View {
  /** How high each tile stands, 0 to 1. */
  tiles: ArrayLike<number>;
  /** How strongly each of the 12 notes, and each of the 36 lines between them, is lit, 0 to 1. */
  notes: ArrayLike<number>;
  links: ArrayLike<number>;
  /** What each tile, note and line is lit for: GUESS, MAIN or SECOND. */
  kinds: ArrayLike<number>;
  noteKinds: ArrayLike<number>;
  linkKinds: ArrayLike<number>;
  /** The main tile's chord doesn't really play all three of its notes, so it is drawn hollow. */
  standIn: boolean;
  /** Tile of the chord playing now, or -1. */
  current: number;
  /** What the current tile is called just now, and what is said under a second chord. */
  name: string;
  second: string;
  flats: boolean;
  /** Tiles visited, oldest first, ending with the current one. */
  trail: readonly number[];
  /** How far the last step of the trail has got, 0 to 1. */
  step: number;
  /** Tiles to keep in sight instead of just the current one, or an exact place to stand. */
  keep?: readonly number[];
  stand?: Stand;
}
export const quiet = (): View => ({
  tiles: new Float32Array(TILES), notes: new Float32Array(12), links: new Float32Array(EDGES.length), kinds: new Float32Array(TILES), noteKinds: new Float32Array(12), linkKinds: new Float32Array(EDGES.length),
  standIn: false, current: -1, name: "", second: "", flats: false, trail: [], step: 1, keep: undefined, stand: undefined,
});

const LIFT = 0.24;
/** How much narrower a tile gets by the time it is fully raised. */
const TAPER = 0.2;
/** How far a chord's name floats above its tile: enough for the names of edge-on tiles to stand clear of the donut. */
const FLOAT = 0.2;
const FLOOR = 0.022;
const FOV = Math.tan((16 * Math.PI) / 180);
const START = { ring: -0.35, tilt: 0.78, zoom: 1 };
const TAU = Math.PI * 2;

const SURFACE = `#version 300 es
precision highp float;
uniform mat4 u_view;
uniform float u_turn;
vec3 outward(vec2 a) { a.x += u_turn; return vec3(cos(a.y) * sin(a.x), sin(a.y), cos(a.y) * cos(a.x)); }
vec3 place(vec2 a, float h) { float b = a.x + u_turn; return ${RING.toFixed(2)} * vec3(sin(b), 0., cos(b)) + (${TUBE} + h) * outward(a); }
`;
const SHADE = `#version 300 es
precision highp float;
uniform vec3 u_eye, u_bg, u_play, u_second, u_ink;
out vec4 color;
vec3 haze(vec3 c, vec3 p) { return mix(c, u_bg, .5 * smoothstep(length(u_eye) - .3, length(u_eye) + 1.5, distance(u_eye, p))); }
const vec3 LAMP = normalize(vec3(-.45, .9, .55));
`;

const TILE_VS = `${SURFACE}
in vec2 a_at; in vec4 a_kind; // top, distance to rim, tile, wall
uniform float u_level[${TILES}]; uniform vec2 u_mid[${TILES}]; uniform vec3 u_tint[${TILES}]; uniform vec3 u_role[${TILES}]; // main, second, hollow
uniform vec3 u_base;
out vec3 v_p, v_n, v_out, v_tint, v_role; out vec2 v_at; out float v_level, v_rim, v_top; flat out float v_wall, v_body;
void main() {
  int i = int(a_kind.z);
  v_body = i < 0 ? 1. : 0.;
  v_level = i < 0 ? 0. : u_level[i];
  v_tint = i < 0 ? u_base : u_tint[i];
  v_role = i < 0 ? vec3(0.) : u_role[i];
  v_top = a_kind.x; v_rim = a_kind.y; v_wall = a_kind.w; v_at = a_at;
  vec2 a = i < 0 ? a_at : mix(a_at, u_mid[i], a_kind.x * v_level * ${TAPER});
  v_p = place(a, a_kind.x * (${FLOOR} + ${LIFT} * v_level));
  v_n = outward(a);
  v_out = i < 0 ? v_n : v_p - place(u_mid[i], a_kind.x * (${FLOOR} + ${LIFT} * v_level));
  gl_Position = u_view * vec4(v_p, 1.);
}`;
const TILE_FS = `${SHADE}
in vec3 v_p, v_n, v_out, v_tint, v_role; in vec2 v_at; in float v_level, v_rim, v_top; flat in float v_wall, v_body;
uniform float u_glass, u_dark;
void main() {
  vec3 n = normalize(v_n), d = normalize(u_eye - v_p);
  bool back;
  if (v_wall > .5) { n = normalize(cross(dFdx(v_p), dFdy(v_p))); if (dot(n, d) < 0.) n = -n; back = dot(v_out, d) < 0.; }
  else { back = dot(n, d) < 0.; if (back) n = -n; }
  float light = .62 + .48 * max(0., dot(n, LAMP));
  if (v_body > .5) {
    // As glass, the tube itself is only a sheen where it curves away.
    float a = mix(1., .03 + .3 * pow(1. - abs(dot(n, d)), 3.), u_glass);
    color = vec4(haze(v_tint * light, v_p) * a, a);
    return;
  }
  float hot = pow(clamp(v_level, 0., 1.), .7), known = min(1., v_role.x + v_role.y), stripe = 0.;
  // A second chord is striped as well as blue, so it never depends on telling colours apart.
  if (v_role.y > .01) {
    float across = v_at.x * 1.6 - v_at.y * .75, w = fwidth(across * 5.) + .001, s = abs(fract(across * 5.) - .5) * 2.;
    stripe = smoothstep(.5 - w, .5 + w, s) * v_role.y;
  }
  vec3 named = mix(u_play, u_second, v_role.y / max(known, .001));
  // A raised tile that is neither is only a guess: a paler version of itself.
  vec3 glow = mix(mix(v_tint, u_ink, mix(.22, .34, u_dark)), named, known);
  vec3 lit = glow * (.72 + .36 * light) * mix(.6, 1., v_top);
  lit = mix(lit, mix(lit, u_bg, .5), stripe * (1. - .4 * v_wall));
  vec3 c = mix(v_tint * light, lit, hot);
  float flat_ = 1. - v_wall;
  float rim = (1. - smoothstep(.03, .08, v_rim)) * flat_;
  // A fine bright edge on whatever faces the viewer keeps near and far apart.
  if (!back) c = mix(c, u_ink, rim * .22 * u_glass * (1. - hot));
  c = mix(c, mix(glow, vec3(1.), .4 * v_role.x + .15), rim * hot * mix(.5, 1., known));
  // Glass: quiet tiles let the far side through, raised ones are nearly solid, and a hollow one keeps only its rim.
  float solid = mix(mix(.4, .5, u_dark), .93, hot * mix(.55, 1., known));
  solid = mix(solid, max(.34, rim), v_role.z * hot);
  if (back) { solid *= v_wall > .5 ? .35 : .8; c *= .82; }
  float a = mix(mix(1., max(.45, rim), v_role.z * hot), solid, u_glass);
  color = vec4(haze(c, v_p) * a, a);
}`;

const LINE_VS = `${SURFACE}
in vec4 a_line; in vec3 a_side; // from, by; along, side, line
uniform vec2 u_line[36]; // strength, second
uniform vec3 u_eye;
out vec3 v_p; out vec2 v_on;
void main() {
  v_on = u_line[int(a_side.z)];
  vec2 a = a_line.xy + a_line.zw * a_side.x;
  float h = mix(.008, .03, v_on.x);
  vec3 p = place(a, h), ahead = place(a + a_line.zw * .02, h);
  v_p = p + normalize(cross(outward(a), ahead - p)) * a_side.y * mix(.007, mix(.022, .013, v_on.y), v_on.x);
  gl_Position = u_view * vec4(v_p, 1.);
}`;
const LINE_FS = `${SHADE}
in vec3 v_p; in vec2 v_on; uniform vec3 u_quiet;
void main() { color = vec4(haze(mix(u_quiet, mix(u_ink, u_second, v_on.y), v_on.x), v_p), 1.); }`;

const DOT_VS = `${SURFACE}
in vec2 a_corner; in vec4 a_dot; in vec4 a_paint; // ring, tube, height, radius; rgb, strength (negative = halo, over 1 = ringed)
uniform vec3 u_right, u_up, u_eye;
out vec2 v_uv; out vec4 v_paint; out vec3 v_p;
void main() {
  vec3 c = place(a_dot.xy, a_dot.z);
  v_uv = a_corner; v_paint = a_paint; v_p = c;
  vec3 p = c + (u_right * a_corner.x + u_up * a_corner.y) * a_dot.w + normalize(u_eye - c) * a_dot.w;
  gl_Position = u_view * vec4(p, 1.);
}`;
const DOT_FS = `${SHADE}
in vec2 v_uv; in vec4 v_paint; in vec3 v_p; uniform vec3 u_right, u_up;
void main() {
  float d = length(v_uv);
  if (d > 1.) discard;
  if (v_paint.a < 0.) { float a = -v_paint.a * pow(1. - d, 2.); color = vec4(v_paint.rgb * a, a); return; }
  vec3 n = u_right * v_uv.x + u_up * v_uv.y + cross(u_right, u_up) * sqrt(1. - d * d);
  float light = .75 + .35 * max(0., dot(n, LAMP));
  float a = min(1., v_paint.a) * (1. - smoothstep(1. - fwidth(d) * 1.5, 1., d));
  float ring = max(0., v_paint.a - 1.) * smoothstep(.8 - fwidth(d), .8, d);
  color = vec4(haze(mix(v_paint.rgb * light, u_ink, ring), v_p) * a, a);
}`;

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** Moves `x` a frame's worth towards `to`; `time` is roughly how many seconds it takes. */
const ease = (x: number, to: number, dt: number, time: number) => to + (x - to) * Math.exp((-3 * dt) / time);

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  const cache = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
    return cache.get(name)!;
  };
  return { p, at };
}

/** Uploads interleaved floats and describes them: [attribute, size, per instance?]. */
function mesh(gl: WebGL2RenderingContext, p: WebGLProgram, data: number[], layout: [string, number][]) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  const stride = layout.reduce((a, [, n]) => a + n, 0);
  let offset = 0;
  for (const [name, size] of layout) {
    const at = gl.getAttribLocation(p, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4);
    offset += size;
  }
  return { vao, count: data.length / stride };
}

function tileMesh() {
  const out: number[] = [];
  const N = 18;
  for (let tile = 0; tile < TILES; tile++) {
    const corners = tileCorners(tile), mid = tileCentre(tile);
    // Pull each tile in from its neighbours so the lines between notes stay visible.
    const at = (i: number, j: number): Angles => {
      const w = [N - i - j, i, j].map((x) => x / N);
      const corner = (Math.max(...w) - 1 / 3) * 1.5; // blunt the tips, leaving room for the notes
      return [0, 1].map((k) => mid[k] + 0.88 * (1 - 0.2 * corner ** 4) * (w.reduce((a, x, c) => a + x * corners[c][k], 0) - mid[k])) as Angles;
    };
    const top = (i: number, j: number) => out.push(...at(i, j), 1, Math.min(i, j, N - i - j) / N, tile, 0);
    const wall = (a: [number, number], b: [number, number]) => {
      for (const [p, h] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]] as const) out.push(...at(...p), h, 1, tile, 1);
    };
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N - i; j++) {
        top(i, j); top(i + 1, j); top(i, j + 1);
        if (i + j < N - 1) { top(i + 1, j); top(i + 1, j + 1); top(i, j + 1); }
      }
      wall([i, 0], [i + 1, 0]); wall([0, i], [0, i + 1]); wall([i, N - i], [i + 1, N - i - 1]);
    }
  }
  // The dark body underneath.
  const A = 72, B = 32;
  const body = (i: number, j: number) => out.push((i / A) * TAU, (j / B) * TAU, 0, 1, -1, 0);
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) {
    body(i, j); body(i + 1, j); body(i, j + 1); body(i + 1, j); body(i + 1, j + 1); body(i, j + 1);
  }
  return out;
}

/** For every triangle: its middle on the bare surface, the way it moves when its tile rises, how much, and which tile. */
function middles(tiles: number[]) {
  const n = tiles.length / 18, at = new Float32Array(n * 3), up = new Float32Array(n * 3), share = new Float32Array(n), tile = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    let ring = 0, tube = 0;
    for (let c = 0; c < 3; c++) { ring += tiles[i * 18 + c * 6] / 3; tube += tiles[i * 18 + c * 6 + 1] / 3; share[i] += tiles[i * 18 + c * 6 + 2] / 3; }
    const out = [Math.cos(tube) * Math.sin(ring), Math.sin(tube), Math.cos(tube) * Math.cos(ring)];
    up.set(out, i * 3);
    at.set([RING * Math.sin(ring) + TUBE * out[0], TUBE * out[1], RING * Math.cos(ring) + TUBE * out[2]], i * 3);
    tile[i] = tiles[i * 18 + 4];
  }
  const bin = new Uint16Array(n), order = new Uint16Array(n * 3);
  const BINS = 4096, NEAR = 1.9, count = new Uint32Array(BINS + 1);
  /** Far to near, as glass has to be painted. Steps this fine are far smaller than a tile is thick. */
  return (eye: V3, far: number, levels: Float32Array) => {
    count.fill(0);
    for (let i = 0; i < n; i++) {
      // The tube lies just under the tiles, so it always counts as a little farther in.
      const h = tile[i] < 0 ? -0.06 : share[i] * (FLOOR + LIFT * levels[tile[i]]), j = i * 3;
      const d = Math.hypot(at[j] + up[j] * h - eye[0], at[j + 1] + up[j + 1] * h - eye[1], at[j + 2] + up[j + 2] * h - eye[2]);
      bin[i] = clamp(((far + NEAR - d) / (2 * NEAR)) * BINS, 0, BINS - 1);
      count[bin[i] + 1]++;
    }
    for (let b = 0; b < BINS; b++) count[b + 1] += count[b];
    for (let i = 0; i < n; i++) { const k = count[bin[i]]++ * 3; order[k] = i * 3; order[k + 1] = i * 3 + 1; order[k + 2] = i * 3 + 2; }
    return order;
  };
}

function lineMesh() {
  const out: number[] = [];
  const N = 20;
  EDGES.forEach(({ at, by }, line) => {
    for (let i = 0; i < N; i++) for (const [t, side] of [[i, -1], [i + 1, -1], [i, 1], [i + 1, -1], [i + 1, 1], [i, 1]]) out.push(...at, ...by, t / N, side, line);
  });
  return out;
}

const MIDDLES = Float32Array.from(Array.from({ length: TILES }, (_, t) => tileCentre(t)).flat());
/** Chord changes the trail remembers. */
const TRAIL = 5;
const noteHeight = (glow: number) => 0.03 + 0.09 * glow;
const ballSize = (glow: number) => 0.082 + 0.028 * glow;
const MAX_DOTS = 700;
const DARK = "#221700", FONT = '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif';
interface Box { l: number; r: number; t: number; b: number }
interface Tag {
  /** Where a floating name is tied to its tile. */
  root?: { x: number; y: number };
  key: string; lines: string[]; tail?: string; x: number; y: number; size: number; weight: number; alpha: number; depth: number; fill: string; pill?: string;
}
/** How strongly a name shows now. */
interface Shown { alpha: number; lines: string[]; }
type Paint = { bg: V3; card: V3; ink: V3; soft: V3; line: V3; accent: V3; play: V3; second: V3; onSecond: V3; tints: Float32Array; dark: boolean };

export class Scene {
  view = quiet();
  /** Keep the current chord in sight. Off while someone is looking around by hand. */
  follow = true;
  /** See-through, so the far side shows. */
  glass = true;
  /** Drawing stops while the other view is on show. */
  on = true;
  /** Frames drawn per second, averaged. */
  fps = 0;

  private stage: HTMLElement;
  private gl: WebGL2RenderingContext;
  private text: CanvasRenderingContext2D;
  private draw!: { tiles: ReturnType<typeof program>; lines: ReturnType<typeof program>; dots: ReturnType<typeof program>; tileMesh: ReturnType<typeof mesh>; lineMesh: ReturnType<typeof mesh>; dotVao: WebGLVertexArrayObject; dotBuffer: WebGLBuffer; sort: ReturnType<typeof middles>; order: WebGLBuffer };
  private paint!: Paint;
  private width = 1;
  private height = 1;
  private at = { ...START };
  private to = { ...START };
  private sway = 0;
  /** What the view last moved for. */
  private sought = "";
  private clock = 0;
  private last = 0;
  private levels = new Float32Array(TILES);
  private glow = new Float32Array(12);
  /** For each tile: how much it is the main chord, the second one, and hollow. */
  private roles = new Float32Array(TILES * 3);
  private blue = new Float32Array(12);
  /** For each line: strength, and how much it belongs to the second chord. */
  private lines = new Float32Array(EDGES.length * 2);
  private clearness = 1;
  private shown = new Map<string, Shown>();
  private widths = new Map<string, number>();
  private calm = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(stage: HTMLElement, solid: HTMLCanvasElement, labels: HTMLCanvasElement) {
    const gl = solid.getContext("webgl2", { antialias: true, premultipliedAlpha: true });
    if (!gl) throw new Error("This view needs WebGL 2, which this browser doesn't offer.");
    this.stage = stage;
    this.gl = gl;
    this.text = labels.getContext("2d")!;
    this.build();
    this.colours();
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => this.colours());
    solid.addEventListener("webglcontextlost", (e) => e.preventDefault());
    solid.addEventListener("webglcontextrestored", () => this.build());
    new ResizeObserver(() => this.resize()).observe(stage);
    this.resize();
    requestAnimationFrame((t) => this.frame(t));
  }

  /** Turn by hand, in radians. Looking from below as well as above is what brings every tile within reach. */
  turn(ring: number, tilt: number) {
    this.to.ring += ring;
    this.to.tilt = clamp(this.to.tilt + tilt, -MAX_TILT, MAX_TILT);
  }
  zoom(by: number) { this.to.zoom = clamp(this.to.zoom * by, 0.6, 2.6); }
  reset() { this.to = { ...this.to, tilt: START.tilt, zoom: 1 }; }

  private build() {
    const gl = this.gl;
    const tiles = program(gl, TILE_VS, TILE_FS), lines = program(gl, LINE_VS, LINE_FS), dots = program(gl, DOT_VS, DOT_FS);
    const dotVao = mesh(gl, dots.p, [-1, -1, 1, -1, -1, 1, 1, 1], [["a_corner", 2]]).vao!;
    const dotBuffer = gl.createBuffer()!, order = gl.createBuffer()!, triangles = tileMesh();
    gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, MAX_DOTS * 32, gl.DYNAMIC_DRAW);
    for (const [i, name] of ["a_dot", "a_paint"].entries()) {
      const at = gl.getAttribLocation(dots.p, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 32, i * 16);
      gl.vertexAttribDivisor(at, 1);
    }
    this.draw = {
      tiles, lines, dots, dotVao, dotBuffer, order, sort: middles(triangles),
      tileMesh: mesh(gl, tiles.p, triangles, [["a_at", 2], ["a_kind", 4]]),
      lineMesh: mesh(gl, lines.p, lineMesh(), [["a_line", 4], ["a_side", 3]]),
    };
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Reads the page's own colours, whichever theme is on. */
  private colours() {
    const probe = document.createElement("i");
    this.stage.append(probe);
    const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const read = (css: string): V3 => {
      probe.style.color = css;
      pixel.fillStyle = getComputedStyle(probe).color;
      pixel.fillRect(0, 0, 1, 1);
      const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data;
      return [r / 255, g / 255, b / 255];
    };
    const named = (name: string) => read(`var(--${name})`);
    const card = named("card");
    const dark = dot(card, [1, 1, 1]) < 1.5;
    // Hue follows the circle of fifths, as in the main page's grid.
    const tints = Float32Array.from(Array.from({ length: TILES }, (_, t) => read(`oklch(${dark ? 0.36 : 0.9} ${dark ? 0.05 : 0.055} ${(((t >> 1) * 7) % 12) * 30})`)).flat());
    this.paint = { bg: named("bg"), card, ink: named("ink"), soft: named("soft"), line: named("line"), accent: named("accent"), play: named("play"), second: named("second"), onSecond: named("on-second"), tints, dark };
    probe.remove();
  }

  private resize() {
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.width = Math.max(1, this.text.canvas.clientWidth);
    this.height = Math.max(1, this.text.canvas.clientHeight);
    for (const c of [this.gl.canvas as HTMLCanvasElement, this.text.canvas]) {
      c.width = Math.round(this.width * ratio);
      c.height = Math.round(this.height * ratio);
    }
    this.text.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  private frame(now: number) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = clamp((now - this.last) / 1000, 0.001, 0.1);
    this.last = now;
    if (!this.on) return;
    this.fps += (1 / dt - this.fps) * 0.05;
    this.move(dt);
    if (!this.gl.isContextLost()) this.render(dt);
  }

  private move(dt: number) {
    const { view: v, at, to } = this;
    const calm = this.calm.matches;
    this.clock += dt;
    if (this.follow) {
      const keep = v.keep ?? (v.current >= 0 ? [v.current] : []);
      const seek = JSON.stringify([v.stand, keep]);
      if (v.stand || keep.length) {
        // Like scrolling a list: move only when the chord is out of sight, and only as far as it takes.
        if (seek !== this.sought) Object.assign(to, v.stand ? { ring: to.ring + wrap(v.stand.ring - to.ring), tilt: v.stand.tilt } : standForAll(keep, to));
        this.sought = seek;
      } else if (!calm && !v.trail.length) to.ring += dt * 0.13;
    } else this.sought = "";
    const slow = calm ? 0 : 0.9;
    for (const k of ["ring", "tilt"] as const) at[k] = ease(at[k], to[k], dt, slow && this.follow ? slow : calm ? 0.01 : 0.15);
    at.zoom = ease(at.zoom, to.zoom, dt, calm ? 0.01 : 0.2);
    // A gentle sway, because depth is easiest to see when things move against each other.
    this.sway = ease(this.sway, calm || !this.follow || (v.current < 0 && !v.stand && !v.keep) ? 0 : 0.13 * Math.sin(this.clock * 0.55), dt, 0.8);
    for (let i = 0; i < TILES; i++) this.levels[i] = ease(this.levels[i], v.tiles[i], dt, 0.18);
    for (let i = 0; i < 12; i++) this.glow[i] = ease(this.glow[i], v.notes[i], dt, 0.2);
    for (let i = 0; i < 12; i++) if (this.glow[i] < 0.05 || v.noteKinds[i]) this.blue[i] = ease(this.blue[i], v.noteKinds[i] === SECOND ? 1 : 0, dt, 0.15);
    // Something that is fading out keeps the colour it had.
    for (let i = 0; i < TILES; i++) if (v.kinds[i] || v.tiles[i] > 0.03 || this.levels[i] < 0.05) {
      const role = [v.kinds[i] === MAIN ? 1 : 0, v.kinds[i] === SECOND ? 1 : 0, v.standIn && i === v.current ? 1 : 0];
      for (let k = 0; k < 3; k++) this.roles[i * 3 + k] = ease(this.roles[i * 3 + k], role[k], dt, 0.18);
    }
    for (let i = 0; i < EDGES.length; i++) {
      this.lines[i * 2] = ease(this.lines[i * 2], v.links[i], dt, 0.25);
      if (v.links[i]) this.lines[i * 2 + 1] = ease(this.lines[i * 2 + 1], v.linkKinds[i] === SECOND ? 1 : 0, dt, 0.15);
    }
    this.clearness = ease(this.clearness, this.glass ? 1 : 0, dt, calm ? 0.01 : 0.4);
  }

  /** The height of a tile's name. A raised tile has already lifted it clear, so there it settles onto the tile. */
  private over(t: number) { return this.top(t) + 0.02 + (FLOAT - 0.02) * (1 - Math.min(1, this.levels[t])); }
  private get turned() { return this.at.ring + this.sway; }
  private place([ring, tube]: Angles, h: number): V3 {
    const a = ring + this.turned;
    const q = TUBE + h, s = RING + q * Math.cos(tube);
    return [s * Math.sin(a), q * Math.sin(tube), s * Math.cos(a)];
  }

  private camera() {
    const c = Math.cos(this.at.tilt), s = Math.sin(this.at.tilt);
    const aspect = this.width / this.height;
    const far = Math.max(1.78 / FOV, 1.78 / (FOV * aspect)) / this.at.zoom;
    const back: V3 = [0, s, c], up: V3 = [0, c, -s];
    return { back, up, far, aspect, eye: back.map((x) => x * far) as V3 };
  }

  private render(dt: number) {
    const { gl, paint } = this;
    const { back, up, far, aspect, eye } = this.camera();
    const near = 0.1, end = 20, k = (end + near) / (near - end), m = (2 * end * near) / (near - end);
    // Column by column: x, height and depth as seen by the camera, then perspective.
    const f = 1 / FOV;
    const matrix = [
      f / aspect, 0, 0, 0,
      0, up[1] * f, k * back[1], -back[1],
      0, up[2] * f, k * back[2], -back[2],
      0, 0, m - k * far, far,
    ];
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const use = ({ p, at }: ReturnType<typeof program>) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(at("u_view"), false, matrix);
      gl.uniform1f(at("u_turn"), this.turned);
      gl.uniform3fv(at("u_eye"), eye);
      gl.uniform3fv(at("u_bg"), paint.bg);
      gl.uniform3fv(at("u_play"), paint.play);
      gl.uniform3fv(at("u_second"), paint.second);
      gl.uniform3fv(at("u_ink"), paint.ink);
      gl.uniform3fv(at("u_right"), [1, 0, 0]);
      gl.uniform3fv(at("u_up"), up);
      return at;
    };
    const { tiles, lines, dots, tileMesh: solid, lineMesh: strips, dotVao, dotBuffer } = this.draw;

    // Solid things first, so that glass can be laid over whatever is behind it.
    let at = use(lines);
    gl.uniform2fv(at("u_line"), this.lines);
    gl.uniform3fv(at("u_quiet"), paint.soft.map((x, i) => (x + paint.line[i]) / 2));
    gl.bindVertexArray(strips.vao);
    gl.drawArrays(gl.TRIANGLES, 0, strips.count);

    const { solids, halos } = this.dots();
    const all = new Float32Array([...solids, ...halos].slice(0, MAX_DOTS * 8));
    const first = Math.min(MAX_DOTS, solids.length / 8);
    use(dots);
    gl.bindVertexArray(dotVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, all);
    gl.enable(gl.BLEND);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, first);

    // Then the tiles and the tube, every triangle from the farthest to the nearest.
    const turn = this.turned, ground = Math.cos(this.at.tilt) * far;
    const order = this.draw.sort([-ground * Math.sin(turn), eye[1], ground * Math.cos(turn)], far, this.levels);
    at = use(tiles);
    gl.uniform1fv(at("u_level"), this.levels);
    gl.uniform3fv(at("u_tint"), paint.tints);
    gl.uniform3fv(at("u_role"), this.roles);
    gl.uniform3fv(at("u_base"), paint.dark ? paint.card.map((x) => x * 0.75) : paint.line);
    gl.uniform2fv(at("u_mid"), MIDDLES);
    gl.uniform1f(at("u_glass"), this.clearness);
    gl.uniform1f(at("u_dark"), paint.dark ? 1 : 0);
    gl.bindVertexArray(solid.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.draw.order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STREAM_DRAW);
    gl.drawElements(gl.TRIANGLES, order.length, gl.UNSIGNED_SHORT, 0);

    // Halos are light, not objects: they never hide anything.
    use(dots);
    gl.bindVertexArray(dotVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer);
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    for (const [i, name] of ["a_dot", "a_paint"].entries()) gl.vertexAttribPointer(gl.getAttribLocation(dots.p, name), 4, gl.FLOAT, false, 32, first * 32 + i * 16);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, all.length / 8 - first);
    for (const [i, name] of ["a_dot", "a_paint"].entries()) gl.vertexAttribPointer(gl.getAttribLocation(dots.p, name), 4, gl.FLOAT, false, 32, i * 16);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    this.names(eye, up, back, far, aspect, dt);
  }

  private top = (tile: number) => FLOOR + LIFT * this.levels[tile];

  private dots() {
    const { paint, view: v } = this;
    const solids: number[] = [], halos: number[] = [];
    const eye = this.camera().eye;
    for (let pc = 0; pc < 12; pc++) {
      const g = this.glow[pc];
      const quiet = paint.card.map((x, i) => x + (paint.soft[i] - x) * (paint.dark ? 0.22 : 0.1));
      const lit = paint.play.map((x, i) => x + (paint.second[i] - x) * this.blue[pc]);
      solids.push(...noteAt(pc), noteHeight(g), ballSize(g), ...quiet.map((x, i) => x + (lit[i] - x) * g), 1 + this.blue[pc] * g);
    }
    for (let t = 0; t < TILES; t++) {
      const p = this.levels[t];
      // Only the main chord shines.
      if (p < 0.03 || this.roles[t * 3] < 0.03) continue;
      const seen = clear(this.place(tileCentre(t), this.top(t) + 0.03), eye) ? 1 : 0.4 * this.clearness;
      halos.push(...tileCentre(t), this.top(t), 0.75, ...paint.play, -p * this.roles[t * 3] * (paint.dark ? 0.34 : 0.26) * seen);
    }
    // The way here: beads hopping from chord to chord, smaller the longer ago.
    const steps = v.trail.length - 1;
    for (let i = Math.max(0, steps - TRAIL); i < steps; i++) {
      const a = tileCentre(v.trail[i]), b = tileCentre(v.trail[i + 1]);
      const by: Angles = [wrap(b[0] - a[0]), wrap(b[1] - a[1])];
      const beads = Math.round(6 + 6 * Math.hypot(by[0], by[1] * TUBE));
      const done = i === steps - 1 && !this.calm.matches ? v.step : 1;
      for (let j = 0; j <= beads; j++) {
        const t = j / beads;
        if (t > done) break;
        const age = steps - 1 - i + (1 - t);
        const fade = Math.max(0, 1 - age / TRAIL);
        const h = this.top(v.trail[i]) * (1 - t) + this.top(v.trail[i + 1]) * t + 0.03 + 0.7 * Math.min(0.6, Math.hypot(by[0], by[1] * TUBE)) * t * (1 - t);
        solids.push(a[0] + by[0] * t, a[1] + by[1] * t, h, 0.008 + 0.014 * fade, ...paint.accent, fade ** 0.7);
      }
    }
    return { solids, halos };
  }

  /** Width of some text at 100 px, measured once. */
  private wide(words: string, weight: number) {
    const key = weight + words;
    let w = this.widths.get(key);
    if (w === undefined) {
      this.text.font = `${weight} 100px ${FONT}`;
      this.widths.set(key, (w = this.text.measureText(words).width));
    }
    return w;
  }

  private names(eye: V3, up: V3, back: V3, far: number, aspect: number, dt: number) {
    const { text: c, view: v, paint } = this;
    const rgb = (x: V3) => `rgb(${x.map((y) => Math.round(y * 255)).join()})`;
    const unit = this.height / 2 / FOV; // pixels per unit, one unit from the eye
    const place = (p: V3) => {
      const w = far - dot(p, back);
      return { x: this.width / 2 + (p[0] / w / aspect) * (this.width / 2 / FOV), y: this.height / 2 - (dot(p, up) / w) * unit, scale: unit / w };
    };
    const small = Math.min(1, 0.55 + Math.min(this.width, this.height) / 1400);
    const boxes: Box[] = [], tags: Tag[] = [];

    // Each tile's outline on the screen, to see what fits inside it and what it covers.
    const outlines = Array.from({ length: TILES }, (_, t) => {
      const mid = tileCentre(t), corners = tileCorners(t);
      /** Its rim part of the way up: 1 is the top, 0 the foot of its walls. */
      const rim = (up: number) => {
        const on = (a: Angles) => place(this.place(a.map((x, k) => mid[k] + (x - mid[k]) * (0.88 - TAPER * this.levels[t] * up)) as Angles, (this.top(t) + 0.02) * up));
        return corners.flatMap((a, i) => { const b = corners[(i + 1) % 3]; return [0, 0.33, 0.67].map((k) => on([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k])); });
      };
      const within = (round: ReturnType<typeof rim>) => (x: number, y: number) => {
        let odd = false;
        for (let i = 0, j = round.length - 1; i < round.length; j = i++) {
          const a = round[i], b = round[j];
          if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
        }
        return odd;
      };
      const covers = this.levels[t] > 0.7 && this.roles[t * 3] + this.roles[t * 3 + 1] > 0.5 && this.roles[t * 3 + 2] < 0.5;
      const inside = within(rim(1)), lower = covers ? [0, 0.35, 0.7].map((up) => within(rim(up))) : [];
      return { mid, near: place(this.place(mid, this.top(t) + 0.02)).scale, covers, hides: (x: number, y: number) => inside(x, y) || lower.some((f) => f(x, y)) };
    });
    /** Raised chords are too solid to see a quiet thing through. */
    const covered = (x: number, y: number, near: number) => outlines.some((o) => o.covers && o.near > near * 1.02 && o.hides(x, y));

    // ---- A letter stays in the middle of its ball, and a chord's name floats a fixed height straight above the middle of
    // its tile. A name may fade, but it never slides about on its own while the donut turns.
    const balls = Array.from({ length: 12 }, (_, pc) => {
      const g = this.glow[pc], r = ballSize(g), p = this.place(noteAt(pc), noteHeight(g)), s = place(p);
      // A ball peeping over the horizon is in plain sight although its middle isn't, so try its edges as well.
      const front = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].filter(([x, y]) => clear([p[0] + x, p[1] + y * up[1] + back[1] * r, p[2] + y * up[2] + back[2] * r], eye)).length / 5;
      return { pc, g, x: s.x, y: s.y, r: r * s.scale, near: s.scale, front, size: clamp(s.scale * 0.088, 11, 24) };
    }).sort((a, b) => b.near - a.near);
    const letter = (ball: (typeof balls)[number], i: number) => {
      const { pc, g, x, y, size } = ball, lit = g > 0.4, blue = this.blue[pc] > 0.5;
      // Behind a raised chord, or round the back of a solid donut, a letter brings its own disc to be read on.
      const behind = covered(x, y, ball.near), loose = behind || (lit && !ball.front && this.clearness < 0.5);
      // Right behind another ball two letters would be written on top of each other: the nearer one wins.
      const lost = !lit && (balls.slice(0, i).some((over) => Math.hypot(x - over.x, y - over.y) < over.r * 0.55 + size * 0.5)
        || (farSide(ball) && boxes.some((o) => x + size * 0.4 > o.l && x - size * 0.4 < o.r && y + size * 0.4 > o.t && y - size * 0.4 < o.b)));
      const seen = (ball.front >= 0.3 ? 1 : lit ? 0.92 : 0.62 * this.clearness) * (behind && !lit ? 0.6 : 1);
      if (!lost) boxes.push({ l: x - size * 0.55, r: x + size * 0.55, t: y - size * 0.55, b: y + size * 0.55 });
      tags.push({
        key: `n${pc}`, lines: [noteName(pc, v.flats)], x, y, size, weight: 650, alpha: lost ? 0 : seen, depth: lit ? 2.5 : 2,
        fill: lit ? (blue ? rgb(paint.onSecond) : DARK) : rgb(paint.ink), pill: loose ? rgb(lit ? (blue ? paint.second : paint.play) : paint.card) : undefined,
      });
    };
    // Near things first, so that nothing on the far side can push a name off the front.
    const farSide = (ball: (typeof balls)[number]) => ball.g <= 0.4 && ball.front < 0.3;
    balls.forEach((ball, i) => { if (!farSide(ball)) letter(ball, i); });
    let farLetters = () => { balls.forEach((ball, i) => { if (farSide(ball)) letter(ball, i); }); farLetters = () => {}; };

    // ---- Tiles, the most important first. Floating lets the names of edge-on tiles stand clear of the donut, and those
    // behind it look over the top. A name shows when nothing more important is in its place.
    const order = Array.from({ length: TILES }, (_, t) => {
      const main = t === v.current, level = this.levels[t], role = this.roles[t * 3] > 0.5 ? MAIN : this.roles[t * 3 + 1] > 0.5 ? SECOND : 0;
      const p = this.place(tileCentre(t), this.top(t)), front = clear(this.place(tileCentre(t), this.over(t)), eye);
      const d = eye.map((x, i) => x - p[i]) as V3, n = this.place(tileCentre(t), 1).map((x, i) => x - p[i]) as V3;
      const square = dot(n, d) / Math.hypot(...n) / Math.hypot(...d);
      return { t, main, level, role, front, square, rank: (main ? 100 : 0) + (level > 0.4 ? role * -1 + 20 * Math.sign(role) : 0) + level * 4 + (front ? 6 : 0) + square };
    }).sort((a, b) => b.rank - a.rank);
    for (const { t, main, level, role, front, square } of order) {
      const key = `t${t}`, was = (this.shown.get(key)?.alpha ?? 0) > 0.1, hot = level > 0.35, named = role > 0 && hot;
      if (!front && !named) farLetters();
      const { mid } = outlines[t], foot = place(this.place(mid, this.top(t) + 0.02)), { x, y, scale: near } = place(this.place(mid, this.over(t))), full = tileName(t, v.flats), weight = main ? 750 : named ? 700 : 600;
      const tail = role === SECOND && named && v.second ? v.second : undefined;
      const lines = main && v.name ? [v.name] : named ? [full] : full.split(" ");
      const size = main ? clamp(near * 0.13 * small, 17, 40) : clamp(near * (named ? 0.09 : 0.074) * small, 11, 24);
      const w = Math.max(...lines.map((l) => (this.wide(l, weight) * size) / 100), tail ? this.wide(tail, 600) * size * 0.0062 : 0) / 2 + (named ? size * 0.35 : 0);
      const h = ((lines.length + (tail ? 0.8 : 0)) * size * 1.02) / 2;
      // Once showing, a name needs a little less room to stay, so it doesn't flicker at the limit.
      const ease = was ? 0.76 : 0.9;
      const free = [[0, 0], [-w, -h], [w, -h], [-w, h], [w, h]].every(([a, b]) => !covered(x + a * ease, y + b * ease, near)) && boxes.every((o) => Math.min(x + w * ease, o.r) <= Math.max(x - w * ease, o.l) || Math.min(y + h * ease, o.b) <= Math.max(y - h * ease, o.t));
      const show = named || (free && (front || this.clearness > 0.5));
      if (show) boxes.push({ l: x - w, r: x + w, t: y - h, b: y + h });
      tags.push({
        key, lines, tail, x, y, size, weight, root: foot,
        alpha: !show ? 0 : named ? (front ? 1 : this.clearness) : front ? clamp(0.62 + square, 0.5, 1) : 0.38 * this.clearness, depth: main ? 4 : named ? 3 : front ? 1 : 0,
        fill: main || (role === MAIN && named) ? DARK : named ? rgb(paint.onSecond) : rgb(paint.ink), pill: named ? rgb(role === MAIN ? paint.play : paint.second) : undefined,
      });
    }

    farLetters();

    // ---- Write them, the farthest away first.
    c.clearRect(0, 0, this.width, this.height);
    c.textAlign = "center";
    c.textBaseline = "middle";
    const bg = rgb(paint.bg);
    for (const tag of tags.sort((a, b) => a.depth - b.depth)) {
      // The chord playing now appears at once; the rest come and go gently.
      const was = this.shown.get(tag.key)?.alpha ?? 0, now: Shown = { alpha: was + (tag.alpha - was) * (1 - Math.exp(-dt * (tag.depth > 2 ? 14 : 5))), lines: tag.lines };
      this.shown.set(tag.key, now);
      if (now.alpha < 0.03) continue;
      const { x, y, lines, size, tail, weight } = tag;
      const step = size * 1.02, height = (lines.length + (tail ? 0.8 : 0)) * step;
      if (tag.root) {
        // A thread down to the tile, only as far as the name has left it.
        const dx = tag.root.x - x, dy = tag.root.y - y, long = Math.hypot(dx, dy) || 1, from = height / 2 + size * 0.15;
        const wide = Math.max(...lines.map((l) => this.wide(l, weight) * size / 100)) / 2 + size * 0.2;
        const skip = Math.min(from / Math.max(0.01, Math.abs(dy / long)), wide / Math.max(0.01, Math.abs(dx / long)));
        if (long > skip) {
          c.globalAlpha = now.alpha * 0.55 * clamp((long - skip) / 12, 0, 1);
          c.strokeStyle = tag.pill ?? rgb(paint.ink); c.lineWidth = 1.2;
          c.beginPath(); c.moveTo(x + (dx / long) * skip, y + (dy / long) * skip); c.lineTo(tag.root.x, tag.root.y); c.stroke();
          c.beginPath(); c.arc(tag.root.x, tag.root.y, 1.8, 0, TAU); c.fillStyle = tag.pill ?? rgb(paint.ink); c.fill();
        }
      }
      c.globalAlpha = now.alpha;
      if (tag.pill) {
        const w = Math.max(...lines.map((l) => (this.wide(l, weight) * size) / 100), tail ? this.wide(tail, 600) * size * 0.0062 : 0) + size * 0.7, h = height + size * 0.24;
        c.beginPath();
        if (tag.key[0] === "n") c.arc(x, y, size * 0.78, 0, TAU);
        else c.roundRect(x - w / 2, y - h / 2, w, h, Math.min(h / 2, size * 0.4));
        c.fillStyle = tag.pill;
        c.fill();
      }
      c.fillStyle = tag.fill;
      if (!tag.pill && tag.key[0] === "t") { c.strokeStyle = bg; c.lineJoin = "round"; c.lineWidth = Math.max(2, size * 0.16); }
      lines.forEach((l, i) => {
        c.font = `${weight} ${size}px ${FONT}`;
        const at = y - height / 2 + step * (i + 0.5) + size * 0.03;
        if (!tag.pill && tag.key[0] === "t") { c.globalAlpha = now.alpha * 0.35; c.strokeText(l, x, at); c.globalAlpha = now.alpha; }
        c.fillText(l, x, at);
      });
      if (tail) { c.font = `600 ${size * 0.62}px ${FONT}`; c.fillText(tail, x, y + height / 2 - step * 0.42); }
    }
    c.globalAlpha = 1;
  }
}
