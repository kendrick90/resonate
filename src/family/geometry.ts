// The mathematics behind the figures: which note or chord sits where, and what is one step from what.
// Everything is worked out from the definition of each model; nothing here is placed by eye.
//
// Notes are numbered in semitones from C = 0. World axes: y is up, z is towards the viewer.

export type V3 = [x: number, y: number, z: number];
export type Pair = [a: number, b: number];

export const TAU = Math.PI * 2;
export const mod = (x: number, n: number) => ((x % n) + n) % n;
const DEG = Math.PI / 180;

// ---- Names ---------------------------------------------------------------------------------

export const NOTE = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
/** Roots of minor-type chords are usually written G#, not Ab. */
export const rootName = (pc: number, minor = false) => (minor && mod(pc, 12) === 8 ? "G#" : NOTE[mod(pc, 12)]);

/** The note k fifths above C, spelled out: ... Bb F C G D A E B F# C# ... This line never closes by itself. */
export function fifthsName(k: number) {
  const marks = Math.floor((k + 1) / 7);
  return "FCGDAEB"[mod(k + 1, 7)] + (marks < 0 ? "b".repeat(-marks) : "#".repeat(marks));
}

// ---- One note at a time --------------------------------------------------------------------

export const semitoneAngle = (pc: number) => mod(pc, 12) * 30 * DEG;
/** Multiplying by 7 turns steps of a semitone into steps of a fifth. */
export const times7 = (pc: number) => mod(pc * 7, 12);
export const fifthsAngle = (pc: number) => times7(pc) * 30 * DEG;

/** Clockwise from the top, like a clock face. */
export const onClock = (angle: number, r = 1): V3 => [r * Math.sin(angle), r * Math.cos(angle), 0];
const around = (angle: number, r: number, y: number): V3 => [r * Math.sin(angle), y, r * Math.cos(angle)];

export const OCTAVE = 1.15;
/** Drobisch's helix: once round per octave. */
export const helix = (semitones: number): V3 => around(semitones * 30 * DEG, 1, (semitones / 12) * OCTAVE);
/** Shepard's double helix: height is pitch, direction is the circle of fifths. Whole-tone scales form the two strands. */
export const doubleHelix = (semitones: number): V3 => around(semitones * 210 * DEG, 1, (semitones / 12) * OCTAVE);

// ---- Nets of fifths and thirds that close into a torus ---------------------------------------

/** Lays (fifths, major thirds) out so that every major and minor chord is an equal-sided triangle. */
export const flat = ([a, b]: Pair): V3 => [a + b / 2, (b * Math.sqrt(3)) / 2, 0];
const size2 = ([a, b]: Pair) => a * a + a * b + b * b;

export interface Net { notes: number; fifth: number; third: number; around: Pair; along: Pair }

/**
 * The shortest two journeys in fifths and thirds that lead back to the note you left.
 * They are what closes the endless net: `around` goes round the tube, `along` round the ring.
 */
export function net(notes: number, fifth: number, third: number): Net {
  const loops: Pair[] = [];
  for (let a = -12; a <= 12; a++) for (let b = -12; b <= 12; b++) if ((a || b) && mod(a * fifth + b * third, notes) === 0) loops.push([a, b]);
  loops.sort((p, q) => size2(p) - size2(q) || q[0] - p[0] || q[1] - p[1]);
  const around = loops[0];
  const along = loops.find((l) => Math.abs(around[0] * l[1] - around[1] * l[0]) === notes)!;
  return { notes, fifth, third, around, along };
}

/** Angles [round the ring, round the tube] of a place on the net. Places that are the same note get the same angles, give or take full turns. */
export function netAngles({ around: u, along: v }: Net, [a, b]: Pair): Pair {
  const det = v[0] * u[1] - v[1] * u[0];
  return [((a * u[1] - b * u[0]) / det) * TAU, ((v[0] * b - v[1] * a) / det) * TAU];
}

export const torus = ([ring, tube]: Pair, r: number, R = 1): V3 => around(ring, R + r * Math.cos(tube), r * Math.sin(tube));

/** One place (fifths, thirds) for every note, near the start. */
export function netPlaces({ notes, fifth, third }: Net) {
  const out: Pair[] = [];
  const all: Pair[] = [];
  for (let a = -notes; a <= notes; a++) for (let b = -notes; b <= notes; b++) all.push([a, b]);
  for (const p of all.sort((p, q) => size2(p) - size2(q))) out[mod(p[0] * fifth + p[1] * third, notes)] ??= p;
  return out;
}

/** Corners of a chord on the net: root, fifth, third. */
export const corners = ([a, b]: Pair, minor: boolean): Pair[] => [[a, b], [a + 1, b], minor ? [a + 1, b - 1] : [a, b + 1]];
export const middle = (ps: Pair[]): Pair => [0, 1].map((i) => ps.reduce((s, p) => s + p[i], 0) / ps.length) as Pair;

// ---- Chords --------------------------------------------------------------------------------

export type Kind = "maj" | "min" | "aug" | "7" | "m7" | "m7b5" | "dim7";
export const SHAPE: Record<Kind, number[]> = {
  maj: [0, 4, 7], min: [0, 3, 7], aug: [0, 4, 8],
  "7": [0, 4, 7, 10], m7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9],
};
/** How many different roots a kind has: augmented and diminished 7th chords look the same from several roots. */
export const ROOTS: Record<Kind, number> = { maj: 12, min: 12, aug: 4, "7": 12, m7: 12, m7b5: 12, dim7: 3 };

export interface Named { id: string; root: number; kind: Kind; notes: number[] }
export const named = (root: number, kind: Kind): Named => {
  const r = mod(root, ROOTS[kind]);
  return { id: `${r}${kind}`, root: r, kind, notes: SHAPE[kind].map((x) => mod(x + r, 12)) };
};
export const everyChord = (kinds: Kind[]) => kinds.flatMap((k) => Array.from({ length: ROOTS[k] }, (_, r) => named(r, k)));

const LONG: Record<Kind, string> = { maj: " major", min: " minor", aug: " augmented", "7": "7", m7: "m7", m7b5: "m7b5", dim7: "dim7" };
const SHORT: Record<Kind, string> = { ...LONG, maj: "maj", min: "m", aug: "aug", m7b5: "ø" };
const isMinor = (k: Kind) => k === "min" || k === "m7" || k === "m7b5";
export const longName = (c: { root: number; kind: Kind }) => rootName(c.root, isMinor(c.kind)) + LONG[c.kind];
export const shortName = (c: { root: number; kind: Kind }) => rootName(c.root, isMinor(c.kind)) + SHORT[c.kind];

export const parallel = (c: Named) => named(c.root, c.kind === "maj" ? "min" : "maj");
export const relative = (c: Named) => (c.kind === "maj" ? named(c.root + 9, "min") : named(c.root + 3, "maj"));
/** The third neighbour (the "leading-tone exchange"): C major and E minor. */
export const exchange = (c: Named) => (c.kind === "maj" ? named(c.root + 4, "min") : named(c.root + 8, "maj"));

/** Follows two moves in turn until it is back where it started. */
export function loop(from: Named, moves: ((c: Named) => Named)[]) {
  const out = [from];
  for (let i = 0; ; i++) {
    const next = moves[i % moves.length](out[i]);
    if (next.id === from.id) return out;
    out.push(next);
  }
}

// ---- Moving the notes of a chord --------------------------------------------------------------

/**
 * The laziest way to turn one chord into another: how far each note moves, in semitones.
 * Notes may move past an octave line; which octave they are in does not matter.
 */
export function laziest(from: number[], to: number[]) {
  const near = (d: number) => mod(d + 6, 12) - 6;
  let best: number[] = [], least = Infinity;
  const go = (i: number, left: number[], moves: number[], cost: number) => {
    if (cost >= least) return;
    if (i === from.length) { best = moves; least = cost; return; }
    left.forEach((t, j) => { const d = near(t - from[i]); go(i + 1, left.filter((_, k) => k !== j), [...moves, d], cost + Math.abs(d)); });
  };
  go(0, to, [], 0);
  return { moves: best, total: least };
}

export type Graph = Map<string, string[]>;
/** Joins every pair of chords where exactly one note moves, by one semitone. */
export function oneSemitone(chords: Named[]): Graph {
  return new Map(chords.map((c) => [c.id, chords.filter((d) => d.id !== c.id && laziest(c.notes, d.notes).total === 1).map((d) => d.id)]));
}

export function route(graph: Graph, from: string, to: string): string[] {
  const came = new Map([[from, ""]]);
  for (const at of came.keys()) {
    if (at === to) break;
    for (const next of graph.get(at) ?? []) if (!came.has(next)) came.set(next, at);
  }
  if (!came.has(to)) return [];
  const path = [to];
  while (path[0] !== from) path.unshift(came.get(path[0])!);
  return path;
}

// ---- The space of all chords (Tymoczko) --------------------------------------------------------

export interface Spot { sum: number; gaps: number[] }
/**
 * Where a chord of any notes, even ones tuned in between, sits in the space of all chords of that size.
 * `sum` (0 to 12) says how high it is overall; `gaps` are the distances between neighbouring notes round the octave.
 * Going up 12 in sum brings back the same chord with its gaps shifted one place, which is why the ends join with a twist.
 */
export function spot(notes: number[]): Spot {
  let xs = notes.map((x) => mod(x, 12)).sort((a, b) => a - b);
  let sum = xs.reduce((a, b) => a + b, 0);
  while (sum >= 12 - 1e-9) { xs = [xs[xs.length - 1] - 12, ...xs.slice(0, -1)]; sum -= 12; }
  return { sum, gaps: xs.map((x, i) => (i + 1 < xs.length ? xs[i + 1] : xs[0] + 12) - x) };
}

/** Unevenness as an arrow: zero for a chord that divides the octave evenly, longest when all notes are the same. */
export function lean(gaps: number[]): Pair {
  const n = gaps.length;
  return [gaps.reduce((s, g, i) => s + g * Math.cos((TAU * i) / n), 0), gaps.reduce((s, g, i) => s + g * Math.sin((TAU * i) / n), 0)];
}

/** The space joined into a ring. The slow turn as `sum` grows is what makes the two ends meet exactly. */
export function ringSpot({ sum, gaps }: Spot, scale: number, R = 1): V3 {
  const [x, y] = lean(gaps), turn = (TAU * sum) / (12 * gaps.length);
  const u = x * Math.cos(turn) - y * Math.sin(turn), v = x * Math.sin(turn) + y * Math.cos(turn);
  return around((TAU * sum) / 12, R + scale * u, scale * v);
}
/** The same space before its ends are joined: a flat strip for two notes, a column for three. */
export function straightSpot({ sum, gaps }: Spot, scale: number, length: number): V3 {
  const [x, y] = lean(gaps), along = (sum / 12 - 0.5) * length;
  return gaps.length === 2 ? [along, scale * x, 0] : [scale * x, along, scale * y];
}

/** All ways to pick n notes out of 12, repeats allowed. */
export function multisets(n: number, from = 0): number[][] {
  if (!n) return [[]];
  return Array.from({ length: 12 - from }, (_, i) => multisets(n - 1, from + i).map((r) => [from + i, ...r])).flat();
}

/** A kind of three-note chord, whatever its root: its gaps, started from the same place each time. */
export function gapKind(gaps: number[]) {
  const turns = gaps.map((_, i) => [...gaps.slice(i), ...gaps.slice(0, i)]);
  return turns.sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0];
}
/** The triangle of gaps rolled into a cone. No distance is stretched: a third of a turn becomes the full circle. */
export function coneSpot(gaps: number[]): V3 {
  const [x, y] = lean(gaps), r = Math.hypot(x, y);
  return around(3 * Math.atan2(y, x), r / 3, (-r * Math.sqrt(8)) / 3);
}

// ---- Möbius strip -------------------------------------------------------------------------------

/** A strip with one half twist. u counts turns, w runs from -1 to 1 across it; (u + 1, -w) is the same point as (u, w). */
export const strip = (u: number, w: number, half: number, R = 1): V3 => around(TAU * u, R + half * w * Math.cos(Math.PI * u), half * w * Math.sin(Math.PI * u));

// ---- Keys --------------------------------------------------------------------------------------

/** Average ratings, 1 to 7, of how well each note fits a key, starting on the key's own note (Krumhansl and Kessler, 1982). */
export const RATINGS = {
  maj: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  min: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};
/** How strongly, and in which direction, a pattern repeats `times` times round the octave. */
export function wave(profile: number[], times: number) {
  const x = profile.reduce((s, p, i) => s + p * Math.cos((TAU * times * i) / 12), 0);
  const y = profile.reduce((s, p, i) => s + p * Math.sin((TAU * times * i) / 12), 0);
  return { size: Math.hypot(x, y), angle: Math.atan2(y, x) };
}
/**
 * A key's two angles. The ratings contain two strong patterns: one that runs round the circle of fifths,
 * and one that repeats every major third. Two circles at once make a torus.
 */
export function keyAngles(root: number, kind: "maj" | "min"): Pair {
  const p = RATINGS[kind];
  return [-(wave(p, 5).angle - wave(RATINGS.maj, 5).angle) - (TAU * 5 * root) / 12, wave(p, 3).angle - wave(RATINGS.maj, 3).angle + (TAU * 3 * root) / 12].map((a) => mod(a, TAU)) as Pair;
}
/** How alike two keys' ratings are: 1 is identical, 0 unrelated. */
export function alike(a: { root: number; kind: "maj" | "min" }, b: { root: number; kind: "maj" | "min" }) {
  const of = (k: typeof a) => Array.from({ length: 12 }, (_, i) => RATINGS[k.kind][mod(i - k.root, 12)]);
  const centre = (p: number[]) => p.map((x) => x - p.reduce((s, y) => s + y, 0) / 12);
  const [p, q] = [centre(of(a)), centre(of(b))];
  const dot = (u: number[], v: number[]) => u.reduce((s, x, i) => s + x * v[i], 0);
  return dot(p, q) / Math.sqrt(dot(p, p) * dot(q, q));
}

/** Chew's spiral array: a quarter turn and a small rise per fifth. This rise makes a fifth and a major third equally close. */
export const RISE = Math.sqrt(2 / 15);
const WEIGHTS = [0.516, 0.315, 0.168];
export const spiral = (k: number): V3 => around((k * Math.PI) / 2, 1, k * RISE);
const blend = (ps: V3[]): V3 => [0, 1, 2].map((i) => ps.reduce((s, p, j) => s + p[i] * WEIGHTS[j], 0) / WEIGHTS.reduce((a, b) => a + b)) as V3;
/** Fifths from C of a chord's root, fifth and third. */
export const spelled = (k: number, minor: boolean) => [k, k + 1, minor ? k - 3 : k + 4];
/** A chord is the balance point of its notes, the root weighing most; a key is the balance point of its three main chords. */
export const spiralChord = (k: number, minor: boolean) => blend(spelled(k, minor).map(spiral));
export const spiralKey = (k: number) => blend([k, k + 1, k - 1].map((x) => spiralChord(x, false)));
export const gapBetween = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// ---- Seven chords of one key ---------------------------------------------------------------------

export const SCALE = [0, 2, 4, 5, 7, 9, 11];
export const degreeNotes = (d: number) => [0, 2, 4].map((i) => SCALE[mod(d + i, 7)]);
/** Lerdahl's levels for a chord in C major, from the bottom up: all 12 notes, the scale, the chord, root and fifth, root. */
export function levels(d: number) {
  const [root, third, fifth] = degreeNotes(d);
  return [Array.from({ length: 12 }, (_, i) => i), SCALE, [root, third, fifth], [root, fifth], [root]];
}
/** Lerdahl's distance inside a key: steps round the key's own circle of fifths, plus every entry in the new chord's levels that was not there before. */
export function lerdahl(from: number, to: number) {
  const step = mod((to - from) * 2, 7); // a fifth is 4 scale steps, and 4 x 2 = 1 (mod 7)
  const [a, b] = [levels(from), levels(to)];
  return Math.min(step, 7 - step) + b.reduce((n, level, i) => n + level.filter((x) => !a[i].includes(x)).length, 0);
}

// ---- Pure tuning -----------------------------------------------------------------------------------

/** Frequency ratio of a place on the pure net, brought into one octave. */
export function ratio(a: number, b: number, c = 0) {
  const r = 3 ** a * 5 ** b * 7 ** c;
  return r / 2 ** Math.floor(Math.log2(r) + 1e-12);
}
export const cents = (r: number) => 1200 * Math.log2(r);
/** How far a pure note is from the nearest of the 12 equal notes, in cents (hundredths of a semitone). */
export const offFret = (r: number) => cents(r) - 100 * Math.round(cents(r) / 100);
/** Fifths, thirds and harmonic sevenths as three directions with equal steps, so 4:5:6:7 is a regular pyramid. */
export const solid = (a: number, b: number, c: number): V3 => [a + b / 2 + c / 2, c * Math.sqrt(2 / 3), -((b * Math.sqrt(3)) / 2 + (c * Math.sqrt(3)) / 6)];
