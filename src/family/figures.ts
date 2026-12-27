// The gallery itself: for each figure, what its points and steps are, where they sit, and what one can do there.

import * as g from "./geometry.ts";
import type { Named, Pair, V3 } from "./geometry.ts";
import type { Dot, Line, Model, Path, Tile } from "./stage.ts";

/** A chord of the shared progression: how many fifths its root is above C, and whether it is minor. */
export interface Step { k: number; minor: boolean }

export interface Place {
  name: string;
  lit: string[];
  /** Dots to join with a triangle. Left out: the marker is a single ball on the first lit dot. */
  join?: string[];
  /** The chord as a piece of the figure's own surface, cut small enough to follow the curve. */
  skin?: V3[][];
  /** Semitones above C, any fraction. The first is the root. */
  tones: number[];
  /** Exact pitches in MIDI numbers, for figures where the octave matters. */
  exact?: number[];
}
export interface Way { path?: Path; say: string; count?: number }
export interface Move<S> { label: string; to: S }

export interface Figure<S = any> {
  id: string;
  title: string;
  point: string;
  step: string;
  shape: string;
  /** Who introduced it, and when. */
  who: string;
  links: [name: string, url: string][];
  tryThis: string;
  modes?: string[];
  model(mode: number): Model;
  /** What is lit before anyone touches it. */
  start: S;
  place(s: S, mode: number): Place;
  /** Where a chord of the shared progression sits, or a reason why it has no place here. */
  chord(c: Step, from: S, mode: number): S | string;
  pick(id: string, from: S, mode: number): S | undefined;
  moves(s: S, mode: number): Move<S>[];
  way(a: S, b: S, mode: number): Way;
  /** What the distances count, for the table at the end. */
  unit?: string;
}
const figure = <S>(f: Figure<S>) => f as Figure;

const { mod } = g;
const hue = (pc: number) => g.times7(pc) * 30;
const pcOf = (c: Step) => mod(c.k * 7, 12);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const steps = (n: number, one = "step") => `${n} ${one}${n === 1 ? "" : "s"}`;
const FIFTH = 7.01955, THIRD = 3.86314, SEVENTH = 9.68826;

// ---- Building blocks shared by several figures -----------------------------------------------------

/** Notes only: a chord is three lit notes, and a step moves one note. */
interface Tones { notes: number[]; name: string }
const single = (n: number, name = g.NOTE[mod(n, 12)]): Tones => ({ notes: [n], name });
const triad = (c: Step, low = 0): Tones => {
  const r = low + pcOf(c);
  return { notes: [r, r + 7, r + (c.minor ? 3 : 4)], name: g.longName({ root: pcOf(c), kind: c.minor ? "min" : "maj" }) };
};
function shared(a: number[], b: number[]) {
  const same = b.filter((x) => a.some((y) => mod(x - y, 12) === 0)).length;
  return ["No notes stay", "1 note stays", "2 notes stay", "All 3 notes stay"][same];
}
const inKey = (c: Step) => {
  const d = g.SCALE.indexOf(pcOf(c));
  const minor = [1, 2, 5].includes(d);
  return d >= 0 && d < 6 && minor === c.minor ? d : -1;
};
const outside = (c: Step) => `${g.longName({ root: pcOf(c), kind: c.minor ? "min" : "maj" })} is not one of the seven chords of C major, so it has no place on this shape.`;

/** A polygon on a surface, pulled in a little from its neighbours, with enough points to follow the curve. */
function patch(ps: Pair[], to: (p: Pair) => V3, inset = 0.9, n = 6): V3[] {
  const mid = g.middle(ps), pulled = ps.map((p) => [0, 1].map((i) => mid[i] + inset * (p[i] - mid[i])) as Pair);
  return pulled.flatMap((p, i) => {
    const q = pulled[(i + 1) % pulled.length];
    return range(0, n - 1).map((j) => to([p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n]));
  });
}
/** The same polygon cut into small pieces, so that it bulges with the surface instead of cutting through it. */
function skin(ps: Pair[], to: (p: Pair) => V3, inset = 0.965, n = 5): V3[][] {
  const mid = g.middle(ps), out: V3[][] = [];
  const p = ps.map((q) => [0, 1].map((i) => mid[i] + inset * (q[i] - mid[i])) as Pair);
  const cut = ([a, b, c]: Pair[]) => {
    const at = (i: number, j: number) => to([0, 1].map((k) => a[k] + ((b[k] - a[k]) * i + (c[k] - a[k]) * j) / n) as Pair);
    for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) {
      out.push([at(i, j), at(i + 1, j), at(i, j + 1)]);
      if (i + j < n - 1) out.push([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
    }
  };
  if (p.length === 3) cut(p); else p.forEach((q, i) => cut([mid, q, p[(i + 1) % p.length]]));
  return out;
}
/** A glassy ring behind the dots, to show the surface they lie on. */
const glass = (r: number): Tile[] => range(0, 23).flatMap((i) => range(0, 11).map((j): Tile => ({ at: ([[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as Pair[]).map(([x, y]) => g.torus([(x / 24) * g.TAU, (y / 12) * g.TAU], r)), clear: 0.045 })));
const curve = (a: Pair, b: Pair, to: (p: Pair) => V3, n = 10) => range(0, n).map((i) => to([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]));
/** The short way between two angles. */
const near = (from: Pair, to: Pair) => [0, 1].map((i) => from[i] + mod(to[i] - from[i] + Math.PI, g.TAU) - Math.PI) as Pair;

/** A net of fifths and thirds in any equal tuning, rolled up. */
function rolled(notes: number, fifth: number, third: number) {
  const net = g.net(notes, fifth, third), places = g.netPlaces(net);
  const long = (p: Pair) => Math.sqrt(p[0] ** 2 + p[0] * p[1] + p[1] ** 2);
  const r = Math.max(0.3, Math.min(0.48, long(net.around) / long(net.along)));
  const on = (p: Pair) => g.torus(g.netAngles(net, p), r);
  return { net, places, on, r };
}

/** Moves every note in a straight line at once, and shows where that takes the chord. The pen lifts where a cut edge is crossed. */
function glide(notes: number[], moves: number[], to: (notes: number[]) => V3, n = 28): Path {
  const out: Path = [];
  let last: V3 | null = null;
  for (let i = 0; i <= n; i++) {
    const p = to(notes.map((x, j) => x + (moves[j] * i) / n));
    if (last && g.gapBetween(last, p) > 0.6) out.push(null);
    out.push((last = p));
  }
  return out;
}

const chordDot = (c: Named, at: V3, size = 1): Dot => ({ id: c.id, at, label: g.shortName(c), hue: c.kind === "aug" || c.kind === "dim7" ? undefined : hue(c.root), size });
const chordPlace = (c: Named): Place => ({ name: g.longName(c), lit: [c.id], tones: c.notes });
const plain = (c: Step) => g.named(pcOf(c), c.minor ? "min" : "maj");
const TRIADS = g.everyChord(["maj", "min"]);
const byId = (list: Named[]) => new Map(list.map((c) => [c.id, c]));

/** A map whose dots are chords and whose lines all mean "one note moves by one semitone". */
function semitoneMap(chords: Named[], at: (notes: number[]) => V3) {
  const graph = g.oneSemitone(chords), find = byId(chords);
  const line = (a: Named, b: Named, n = 6) => glide(a.notes, g.laziest(a.notes, b.notes).moves, at, n) as V3[];
  // Which block between two evenly spaced chords (a cube, or a tower) an edge belongs to.
  const joints = chords.filter((c) => c.kind === "aug" || c.kind === "dim7").length;
  const block = (...cs: Named[]) => { const at = cs.map((c) => { const s = g.spot(c.notes).sum; return (s / 12) * g.TAU; }); return Math.floor(mod((Math.atan2(at.reduce((s, a) => s + Math.sin(a), 0), at.reduce((s, a) => s + Math.cos(a), 0)) / g.TAU) * joints - (joints === 3 ? 0.5 : 0), joints) + 1e-6); };
  const tint = (...cs: Named[]) => 30 + (360 / joints) * block(...cs);
  // Four chords in a loop of single semitones are the face of a cube.
  const faces = new Map<string, Named[]>();
  for (const a of chords) for (const b of graph.get(a.id)!) for (const c of graph.get(b)!) for (const d of graph.get(c)!) {
    const ids = [a.id, b, c, d];
    if (new Set(ids).size === 4 && graph.get(d)!.includes(a.id)) faces.set([...ids].sort().join(), ids.map((id) => find.get(id)!));
  }
  return {
    graph, find,
    lines: chords.flatMap((a) => graph.get(a.id)!.filter((b) => a.id < b).map((b): Line => ({ at: line(a, find.get(b)!), hue: tint(a, find.get(b)!), strong: true }))),
    tiles: [...faces.values()].map((f): Tile => ({ at: f.flatMap((c, i) => line(c, f[(i + 1) % 4], 4).slice(0, -1)), hue: tint(...f), clear: 0.09 })),
    moves: (c: Named) => graph.get(c.id)!.map((id) => ({ label: g.longName(find.get(id)!), to: find.get(id)! })),
    way: (a: Named, b: Named): Way => {
      const path = g.route(graph, a.id, b.id), n = path.length - 1;
      return { path: path.slice(1).flatMap((id, i) => line(find.get(path[i])!, find.get(id)!)), count: n, say: n ? `${steps(n)}: the notes move ${steps(n, "semitone")} in all.` : "The same chord again." };
    },
  };
}

// ---- One note at a time -----------------------------------------------------------------------------

const circles = figure<Tones>({
  id: "circles",
  title: "Two circles of 12 notes",
  point: "one note, whichever octave it is in.",
  step: "a semitone (one fret) on the first circle, a fifth (seven frets) on the second.",
  shape: "Twelve semitones, or twelve fifths, bring you back to the letter you started on, so either line closes into a circle. Number the notes 0 to 11 and multiply by 7, dropping whole octaves, and one circle turns into the other. The star you see is the other circle's path.",
  who: "Mykola Diletsky drew the circle of fifths in the late 1670s; Johann David Heinichen drew his own in 1711. Counting notes as 0 to 11, and multiplying by 7, is 20th-century music theory.",
  links: [["Circle of fifths", "https://en.wikipedia.org/wiki/Circle_of_fifths"], ["Multiplying notes by 7", "https://en.wikipedia.org/wiki/Multiplication_(music)"]],
  tryThis: "Switch between the two circles and watch the star untangle.",
  modes: ["Semitones", "Fifths"],
  model: (mode) => ({
    flat: true, tiles: [],
    dots: range(0, 11).map((n) => ({ id: `${n}`, at: g.onClock(mode ? g.fifthsAngle(n) : g.semitoneAngle(n)), label: g.NOTE[n], hue: hue(n), size: 1.35 })),
    lines: range(0, 11).flatMap((n): Line[] => [{ ends: [`${n}`, `${mod(n + 1, 12)}`], strong: !mode }, { ends: [`${n}`, `${mod(n + 7, 12)}`], strong: !!mode }]),
  }),
  start: triad({ k: 0, minor: false }),
  place: (s) => ({ name: s.name, lit: s.notes.map((n) => `${mod(n, 12)}`), join: s.notes.map((n) => `${mod(n, 12)}`), tones: s.notes }),
  chord: (c) => triad(c),
  pick: (id) => single(+id),
  moves: ({ notes: [r] }) => [["Up a semitone", 1], ["Down a semitone", -1], ["Up a fifth", 7], ["Down a fifth", -7]].map(([label, by]) => ({ label: label as string, to: single(mod(r + (by as number), 12)) })),
  way: (a, b, mode) => {
    if (b.notes.length > 1) return { say: `${shared(a.notes, b.notes)}. A major or minor chord makes the same triangle every time, only turned or flipped.` };
    const d = mod((b.notes[0] - a.notes[0]) * (mode ? 7 : 1), 12), n = Math.min(d, 12 - d);
    return { say: `${steps(n)} round this circle.` };
  },
});

const STRANDS = range(0, 24);
const highDot = (n: number, at: V3, dim = false): Dot => ({ id: `${n}`, at, label: g.NOTE[mod(n, 12)], hue: hue(n), dim });
const tall = {
  start: triad({ k: 0, minor: false }),
  place: (s: Tones): Place => ({ name: s.name, lit: s.notes.map(String), join: s.notes.map(String), tones: s.notes, exact: s.notes.map((n) => n + 48) }),
  chord: (c: Step) => triad(c),
  pick: (id: string) => single(+id),
};
const rise = (r: number, options: [string, number][]) => options.filter(([, by]) => r + by >= 0 && r + by <= 24).map(([label, by]) => ({ label, to: single(r + by) }));

const helix = figure<Tones>({
  id: "helix",
  title: "The pitch helix",
  point: "one note in one particular octave.",
  step: "a semitone along the coil, or a whole octave straight up.",
  shape: "Pitch only ever goes up, but every octave the same letter comes round again. A line that rises and comes round is a helix, like a spring. Look straight down it and you see the circle of semitones.",
  who: "Moritz Drobisch, around 1850 (sources give 1846, 1852 or 1855). Roger Shepard evened it out in 1982 and built richer shapes on it. Tests published in 2025 found that musicians do hear notes an octave apart as alike, while people with no musical training mostly hear only higher and lower.",
  links: [["Shepard 1982", "https://doi.org/10.1037/0033-295X.89.4.305"], ["History, in Krumhansl and Kessler 1982", "https://doi.org/10.1037/0033-295X.89.4.334"], ["Who hears a helix? (Marjieh and others, 2025 preprint)", "https://www.biorxiv.org/content/10.1101/2023.06.13.544763v4"]],
  tryThis: "Go up an octave: the marker rises, but it stays over the same spot.",
  model: () => ({
    pitch: 0.35, tiles: [], dots: STRANDS.map((n) => highDot(n, g.helix(n))),
    lines: [...STRANDS.slice(1).map((n): Line => ({ at: range(0, 6).map((i) => g.helix(n - 1 + i / 6)), hue: hue(n), strong: true })), ...range(0, 12).map((n): Line => ({ at: [g.helix(n), g.helix(n + 12)] }))],
  }),
  ...tall,
  moves: ({ notes: [r] }) => rise(r, [["Up a semitone", 1], ["Down a semitone", -1], ["Up an octave", 12], ["Down an octave", -12]]),
  way: (a, b) => (b.notes.length > 1 ? { say: `${shared(a.notes, b.notes)}, give or take an octave.` } : { say: Math.abs(b.notes[0] - a.notes[0]) === 12 ? "Straight up or down: the same letter, 12 semitones away." : `${steps(Math.abs(b.notes[0] - a.notes[0]), "semitone")} along the coil.` }),
});

const doubleHelix = figure<Tones>({
  id: "double-helix",
  title: "Shepard's double helix",
  point: "one note in one particular octave.",
  step: "a whole tone (two frets) along a strand, or a semitone across to the other strand.",
  shape: "Keep height for pitch, but let direction follow the circle of fifths instead. The 12 notes then split into two strands, each a whole-tone scale, winding round each other. The seven notes of a major key all land on one side, because they sit next to each other on the circle of fifths.",
  who: "Roger Shepard, 1982. Fifths are close here but semitones are far apart, so he went on to wind it round a torus in four dimensions, which brings the circle of semitones back. In the 2025 tests musicians' ratings also rose at fourths and fifths, as this shape predicts. Untrained listeners' ratings did not.",
  links: [["Shepard 1982", "https://doi.org/10.1037/0033-295X.89.4.305"], ["Who hears a helix? (Marjieh and others, 2025 preprint)", "https://www.biorxiv.org/content/10.1101/2023.06.13.544763v4"]],
  tryThis: "Choose C major: one flat cut separates the key from the five notes outside it.",
  modes: ["All notes", "C major"],
  model: (mode) => {
    const cut = 60 * (Math.PI / 180), off = -0.13, wide = 1.12, top = 2 * g.OCTAVE + 0.15;
    const at = (side: number, y: number): V3 => [off * Math.sin(cut) + side * wide * Math.cos(cut), y, off * Math.cos(cut) - side * wide * Math.sin(cut)];
    return {
      pitch: 0.3, yaw: mode ? -0.1 : -0.4,
      dots: STRANDS.map((n) => highDot(n, g.doubleHelix(n), !!mode && !g.SCALE.includes(mod(n, 12)))),
      lines: [
        ...STRANDS.slice(2).map((n): Line => ({ at: range(0, 6).map((i) => { const [p, q] = [g.doubleHelix(n - 2), g.doubleHelix(n)], a = Math.atan2(p[0], p[2]) + (i / 6) * (Math.PI / 3); return [Math.sin(a), p[1] + ((q[1] - p[1]) * i) / 6, Math.cos(a)] as V3; }), hue: n % 2 ? 30 : 210, strong: true })),
        ...STRANDS.slice(1).map((n): Line => ({ at: [g.doubleHelix(n - 1), g.doubleHelix(n)] })),
      ],
      tiles: mode ? [{ at: [at(-1, -0.15), at(1, -0.15), at(1, top), at(-1, top)], clear: 0.16 }] : [],
    };
  },
  ...tall,
  moves: ({ notes: [r] }) => rise(r, [["Up a whole tone", 2], ["Down a whole tone", -2], ["Up a semitone", 1], ["Down a semitone", -1], ["Up a fifth", 7]]),
  way: (a, b) => {
    if (b.notes.length > 1) return { say: `${shared(a.notes, b.notes)}, give or take an octave.` };
    const d = Math.abs(b.notes[0] - a.notes[0]);
    const round = Math.min(mod(7 * d, 12), mod(-7 * d, 12));
    return { say: !d ? "The same note again." : !round ? `Straight up or down: the same letter, ${steps(d / 12, "octave")} away.` : d === 1 ? "Across to the other strand, nearly opposite." : d === 2 ? "One step along the same strand." : round === 1 ? `${steps(d, "semitone")}, but only a twelfth of a turn round: fifths are neighbours here.` : `${steps(d, "semitone")}, and ${round} twelfths of a turn round.` };
  },
});

const LEVELS = [1, 0.8, 0.6, 0.4, 0.2].map((r, i) => ({ r, y: (i - 2) * 0.42 }));
const DEGREES = range(0, 6).map((d): Named | { name: string; notes: number[] } => {
  const [root, third, fifth] = g.degreeNotes(d);
  return d === 6 ? { name: "B diminished", notes: [root, fifth, third] } : g.named(root, mod(third - root, 12) === 3 ? "min" : "maj");
});
const degreeName = (d: number) => (d === 6 ? "B diminished" : g.longName(DEGREES[d] as Named));
const cone = figure<number>({
  id: "cone",
  title: "The cone inside a key",
  point: "a note, placed higher the more at home it feels.",
  step: "up a level: all 12 notes, then the key's scale, then the chord, then its root and fifth, then the root alone.",
  shape: "Each level is a circle of fewer notes than the one below, so the stack narrows to a tip. The distance between two chords counts steps round the key's own circle of fifths, plus every entry that is new in the levels. One thing no such shape can show: listeners feel a pair of notes fits better when it ends on the more settled one, and a distance is the same both ways.",
  who: "The five levels drawn here are Fred Lerdahl's, from 1988 and his 2001 book Tonal Pitch Space. They echo an earlier cone: in 1979 Carol Krumhansl asked ten trained musicians how alike pairs of notes sounded inside a key. A computer turned their answers into a cone, with the three notes of the home chord together near the tip, the rest of the scale farther out and the notes outside the key farthest.",
  links: [["Lerdahl's book", "https://academic.oup.com/book/32497"], ["The levels, and a slightly changed distance rule (de Haas and others, 2008)", "https://zenodo.org/records/1418069/files/HaasVW08.pdf"], ["Krumhansl's cone (1979, saved copy from her lab)", "https://web.archive.org/web/20230621030403/http://music.psych.cornell.edu/articles/tonality/The_psychological_representation_of_musical_pitch_in_a_tonal_context.pdf"]],
  tryThis: "Change the chord: the two wide circles stay put, and only the top of the cone moves.",
  model: () => ({
    pitch: 0.42, yaw: -0.25,
    dots: LEVELS.flatMap(({ r, y }, i) => (i ? g.SCALE : range(0, 11)).map((pc): Dot => {
      const [x, z] = [r * Math.sin(g.semitoneAngle(pc)), r * Math.cos(g.semitoneAngle(pc))];
      return i > 1 ? { id: `${i}:${pc}`, at: [x, y, z], size: 0.8, tag: g.NOTE[pc] } : { id: `${i}:${pc}`, at: [x, y, z], label: g.NOTE[pc], hue: hue(pc), size: i ? 1 : 0.9 };
    })),
    lines: LEVELS.flatMap(({ r, y }, i): Line[] => [
      { at: range(0, 48).map((j) => [r * Math.sin((j / 48) * g.TAU), y, r * Math.cos((j / 48) * g.TAU)] as V3), strong: i < 2 },
      ...(i ? g.SCALE.map((pc): Line => ({ ends: [`${i - 1}:${pc}`, `${i}:${pc}`] })) : []),
    ]),
    tiles: LEVELS.slice(1).flatMap(({ r, y }, i) => range(0, 23).map((j): Tile => {
      const at = (k: number, up: boolean): V3 => { const q = up ? r : LEVELS[i].r, a = (k / 24) * g.TAU; return [q * Math.sin(a), up ? y : LEVELS[i].y, q * Math.cos(a)]; };
      return { at: [at(j, false), at(j + 1, false), at(j + 1, true), at(j, true)] };
    })),
  }),
  start: 0,
  place: (d) => ({ name: degreeName(d), lit: g.levels(d).flatMap((l, i) => (i > 1 ? l.map((pc) => `${i}:${pc}`) : l.filter((pc) => g.degreeNotes(d).includes(pc)).map((pc) => `${i}:${pc}`))), join: [`4:${g.degreeNotes(d)[0]}`, ...g.degreeNotes(d).map((pc) => `2:${pc}`)], tones: DEGREES[d].notes }),
  chord: (c) => (inKey(c) < 0 ? outside(c) : inKey(c)),
  pick: (id) => { const d = g.SCALE.indexOf(+id.split(":")[1]); return d < 0 ? undefined : d; },
  moves: (d) => range(0, 6).filter((x) => x !== d).map((x) => ({ label: `${degreeName(x)}: ${g.lerdahl(d, x)}`, to: x })),
  way: (a, b) => ({ count: g.lerdahl(a, b), say: a === b ? "The same chord again." : `Lerdahl's distance is ${g.lerdahl(a, b)}.` }),
  unit: "Lerdahl's units",
});

// ---- Nets where triangles are chords --------------------------------------------------------------------

interface Pure { a: number; b: number; c?: number; kind?: "maj" | "min" }
const pureTone = (a: number, b: number, c = 0) => a * FIFTH + b * THIRD + c * SEVENTH;
const pureId = (a: number, b: number, c = 0) => `${a},${b}${c ? ",7" : ""}`;
const signed = (x: number) => (Math.round(x) === 0 ? "0" : `${x > 0 ? "+" : "−"}${Math.abs(Math.round(x))}`);
const pureName = (s: Pure) => (s.kind ? `${g.fifthsName(s.a + 4 * s.b)} ${s.kind === "maj" ? "major" : "minor"}` : g.fifthsName(s.a + 4 * s.b + (s.c ? -2 : 0)));
/** The spot for this chord that keeps the most notes of the last one ringing, or failing that the closest. */
function nearestPure(c: Step, from: Pure): Pure {
  const kind = c.minor ? "min" : "maj";
  const was = from.kind ? g.corners([from.a, from.b], from.kind === "min") : [[from.a, from.b] as Pair];
  const options = range(-4, 4).map((i): Pure => ({ a: c.k - 4 * (i + from.b), b: i + from.b, kind }));
  const cost = (s: Pure) => {
    const now = g.corners([s.a, s.b], s.kind === "min");
    const kept = now.filter((p) => was.some((q) => q[0] === p[0] && q[1] === p[1])).length;
    return -10 * kept + g.gapBetween(g.flat(g.middle(now)), g.flat(g.middle(was)));
  };
  return options.reduce((x, y) => (cost(y) < cost(x) - 1e-9 ? y : x));
}
const A = [-5, 3], B = [-1, 2];
const inNet = (a: number, b: number) => a >= A[0] && a <= A[1] && b >= B[0] && b <= B[1];
const pureCorners = (s: Pure) => g.corners([s.a, s.b], s.kind === "min");

const pure = figure<Pure>({
  id: "pure-net",
  title: "The endless net of pure notes",
  point: "one note, tuned by ear so that it rings without beating. The small number is how far it is from your nearest fret, in cents (100 cents is one fret).",
  step: "right: a pure fifth (3:2). Up to the right: a pure major third (5:4).",
  shape: "It does not close at all. Pure fifths and thirds never land exactly where they began, so the same letter keeps coming back at a slightly different pitch and the net runs on for ever. To close it, the notes must be nudged slightly out of tune, as a guitar's equal frets do.",
  who: "Leonhard Euler drew the first one in 1739. In the 1800s Arthur von Oettingen and Hugo Riemann made it a map of harmony, the Tonnetz (German for tone net).",
  links: [["Tonnetz", "https://en.wikipedia.org/wiki/Tonnetz"], ["Euler's figure (Nicolas Meeùs)", "https://europeanmusictheory.eu/eulers-tonnetz/"], ["Do singers really drift? (Devaney and others, 2012)", "https://archives.ismir.net/ismir2012/paper/000511.pdf"]],
  tryThis: "Play C, Am, Dm, G at the bottom of the page. Each chord keeps the notes it shares with the last, yet the next C arrives 22 cents flat, somewhere else on the net. Real singers mostly correct for this and drift much less.",
  model: () => {
    const all = range(B[0], B[1]).flatMap((b) => range(A[0], A[1]).map((a): Pair => [a, b]));
    const link = (p: Pair, q: Pair): Line[] => (inNet(...q) ? [{ ends: [pureId(...p), pureId(...q)] }] : []);
    return {
      flat: true,
      dots: all.map(([a, b]) => ({ id: pureId(a, b), at: g.flat([a, b]), label: g.fifthsName(a + 4 * b), sub: signed(g.offFret(g.ratio(a, b))), hue: mod(a + 4 * b, 12) * 30, size: 1.05 })),
      lines: all.flatMap((p) => [...link(p, [p[0] + 1, p[1]]), ...link(p, [p[0], p[1] + 1]), ...link(p, [p[0] + 1, p[1] - 1])]),
      tiles: all.flatMap((p) => [false, true].map((minor) => ({ p, minor, at: g.corners(p, minor) }))).filter((t) => t.at.every((q) => inNet(...q))).map(({ p, minor, at }) => ({ at: at.map(g.flat), hue: mod(p[0] + 4 * p[1], 12) * 30, clear: minor ? 0.1 : 0.24 })),
    };
  },
  start: { a: 0, b: 0, kind: "maj" },
  place: (s) => {
    const at = s.kind ? pureCorners(s) : [[s.a, s.b] as Pair], ids = at.map((p) => pureId(...p));
    return { name: pureName(s), lit: ids, join: ids, tones: at.map((p) => pureTone(...p)) };
  },
  chord: (c, from) => {
    const to = nearestPure(c, from);
    // Walked off the part that is drawn: begin again in the middle.
    return pureCorners(to).every((p) => inNet(...p)) ? to : nearestPure(c, { a: 0, b: 0, kind: "maj" });
  },
  pick: (id) => { const [a, b] = id.split(",").map(Number); return { a, b }; },
  moves: ({ a, b }) => ([["Up a fifth", 1, 0], ["Down a fifth", -1, 0], ["Up a major third", 0, 1], ["Down a major third", 0, -1]] as const).filter(([, x, y]) => inNet(a + x, b + y)).map(([label, x, y]) => ({ label, to: { a: a + x, b: b + y } })),
  way: (a, b) => {
    const drift = g.cents(g.ratio(b.a, b.b)) - g.cents(g.ratio(0, 0)) - (b.kind && b.a + 4 * b.b === 0 ? 0 : NaN), wrapped = mod(drift + 600, 1200) - 600;
    if (Math.abs(wrapped) > 1) return { say: `This C is ${Math.abs(Math.round(wrapped))} cents ${wrapped < 0 ? "lower" : "higher"} than the C you began on.` };
    const kept = b.kind && a.kind ? pureCorners(b).filter((p) => pureCorners(a).some((q) => q[0] === p[0] && q[1] === p[1])).length : -1;
    return { say: kept < 0 ? `${pureName(b)}, ${signed(g.offFret(g.ratio(b.a, b.b)))} cents from the fret.` : ["No notes stay.", "1 note stays, at exactly the same pitch.", "2 notes stay, at exactly the same pitch.", "The same chord again."][kept] };
  },
});

const SOLID = range(-1, 2).flatMap((b) => range(-2, 2).map((a): [number, number, number] => [a, b, 0])).concat(range(-1, 1).flatMap((b) => range(-1, 1).map((a): [number, number, number] => [a, b, 1])));
const inSolid = (a: number, b: number, c = 0) => SOLID.some((p) => p[0] === a && p[1] === b && p[2] === c);
const seven = figure<Pure>({
  id: "seventh-dimension",
  title: "Pure notes in three dimensions",
  point: "one pure note, as in the net above. The lower layer is that same net.",
  step: "a pure fifth, a pure major third or, new here, up a layer by a harmonic seventh (7:4), a note about a third of a fret flat of the usual seventh.",
  shape: "Fifths, thirds and harmonic sevenths are built on the prime numbers 3, 5 and 7, and no amount of one ever adds up to another. Three independent directions need three dimensions. With equal steps, a seventh chord tuned 4:5:6:7 is a pyramid with four equal sides.",
  who: "Euler counted 7 among the pillars of harmony in the 1770s. Adriaan Fokker described this three-dimensional lattice in 1969, and Martin Vogel built a theory of harmony on it in 1976. Others, such as Christopher Longuet-Higgins, held that ordinary Western harmony needs only fifths and thirds.",
  links: [["Fokker's own article, 1969", "https://www.huygens-fokker.org/docs/fokkerpb.html"], ["The case for only fifths and thirds (Steedman 2002)", "https://homepages.inf.ed.ac.uk/steedman/papers/music/l_h_theory.pdf"], ["The lattice with equal steps", "https://en.wikipedia.org/wiki/Modulatory_space"]],
  tryThis: "Play the chords: each major chord takes its harmonic seventh along as the tip of a pyramid.",
  model: () => {
    const link = (p: number[], q: [number, number, number]): Line[] => (inSolid(...q) ? [{ ends: [pureId(p[0], p[1], p[2]), pureId(...q)], strong: p[2] !== q[2] }] : []);
    return {
      yaw: -0.3, pitch: 0.5,
      dots: SOLID.map(([a, b, c]) => ({ id: pureId(a, b, c), at: g.solid(a, b, c), label: pureName({ a, b, c }), sub: signed(g.offFret(g.ratio(a, b, c))), hue: mod(a + 4 * b - 2 * c, 12) * 30, size: 0.95 })),
      lines: SOLID.flatMap(([a, b, c]) => [...link([a, b, c], [a + 1, b, c]), ...link([a, b, c], [a, b + 1, c]), ...link([a, b, c], [a + 1, b - 1, c]), ...(c ? [] : link([a, b, c], [a, b, 1]))]),
      tiles: SOLID.filter(([a, b, c]) => !c && inSolid(a + 1, b) && inSolid(a, b + 1)).map(([a, b]) => ({ at: [g.solid(a, b, 0), g.solid(a + 1, b, 0), g.solid(a, b + 1, 0)], hue: mod(a + 4 * b, 12) * 30, clear: 0.16 })),
    };
  },
  start: { a: 0, b: 0, kind: "maj" },
  place: (s) => {
    const at: [number, number, number][] = s.kind ? pureCorners(s).map(([a, b]) => [a, b, 0]) : [[s.a, s.b, s.c ?? 0]];
    if (s.kind === "maj" && inSolid(s.a, s.b, 1)) at.push([s.a, s.b, 1]);
    const ids = at.map((p) => pureId(...p));
    return { name: pureName(s) + (at.length === 4 ? " with its harmonic seventh" : ""), lit: ids, join: ids, tones: at.map((p) => pureTone(...p)) };
  },
  chord: (c, from) => {
    const ok = (s: Pure) => pureCorners(s).every((p) => inSolid(...p));
    const [to, home] = [nearestPure(c, from), nearestPure(c, { a: 0, b: 0, kind: "maj" })];
    return ok(to) ? to : ok(home) ? home : `${pureName(home)} lies just outside the part drawn here.`;
  },
  pick: (id) => { const [a, b, c] = id.split(",").map(Number); return { a, b, c: c ? 1 : 0 }; },
  moves: ({ a, b, c = 0 }) => ([["Up a fifth", 1, 0, 0], ["Down a fifth", -1, 0, 0], ["Up a major third", 0, 1, 0], ["Down a major third", 0, -1, 0], ["Up a harmonic seventh", 0, 0, 1], ["Down a harmonic seventh", 0, 0, -1]] as const).filter(([, x, y, z]) => inSolid(a + x, b + y, c + z)).map(([label, x, y, z]) => ({ label, to: { a: a + x, b: b + y, c: c + z } })),
  way: (_, b) => ({ say: b.kind === "maj" ? "Four notes in the simple ratio 4:5:6:7." : b.kind ? "Three notes, all on the lower layer." : `${pureName(b)}, ${signed(g.offFret(g.ratio(b.a, b.b, b.c)))} cents from the fret.` }),
});

/** A chord or a single note in an equal tuning of any size; root counted in that tuning's own steps. */
interface Tuned { root: number; kind?: "maj" | "min" }
interface Tuning { notes: number; fifth: number; third: number; names: string[]; shape: ReturnType<typeof rolled> }
function tuning(notes: number, fifth: number, third: number, names?: string[]): Tuning {
  // Spell each note by the shortest walk along the line of fifths, centred on D as the plain letters are.
  const spell = names ?? [];
  if (!names) for (const k of range(-notes, notes + 4).sort((a, b) => Math.abs(a - 2) - Math.abs(b - 2))) spell[mod(k * fifth, notes)] ??= g.fifthsName(k);
  return { notes, fifth, third, names: spell, shape: rolled(notes, fifth, third) };
}
const T12 = tuning(12, 7, 4, g.NOTE), T19 = tuning(19, 11, 6), T31 = tuning(31, 18, 10);

const tunedNotes = (t: Tuning, s: Tuned) => (s.kind ? [s.root, s.root + t.fifth, s.root + (s.kind === "maj" ? t.third : t.fifth - t.third)] : [s.root]).map((n) => mod(n, t.notes));
const tunedName = (t: Tuning, s: Tuned) => t.names[mod(s.root, t.notes)] + (s.kind ? (s.kind === "maj" ? " major" : " minor") : "");
function tunedModel(t: Tuning): Model {
  const { places, on } = t.shape, small = t.notes > 12;
  return {
    pitch: 0.72, yaw: -0.3,
    dots: places.map((p, n) => ({ id: `${n}`, at: on(p), label: t.names[n], hue: mod(places[n][0] + 4 * places[n][1], 12) * 30, size: small ? 0.85 : 1.1 })),
    lines: places.flatMap((p): Line[] => ([[1, 0], [0, 1], [1, -1]] as Pair[]).map((d) => ({ at: curve(p, [p[0] + d[0], p[1] + d[1]], on, 8) }))),
    tiles: places.flatMap(([a, b]) => [false, true].flatMap((minor) => skin(g.corners([a, b], minor), on, small ? 0.95 : 0.965, small ? 3 : 6).map((at): Tile => ({ at, part: true, hue: mod(a + 4 * b, 12) * 30, clear: minor ? 0.12 : 0.34 })))),
  };
}
function tuned(pick: (mode: number) => Tuning) {
  const T = pick;
  return {
    model: (mode: number) => tunedModel(T(mode)),
    start: { root: 0, kind: "maj" } as Tuned,
    place: (s: Tuned, mode: number): Place => { const t = T(mode), n = tunedNotes(t, s); return { name: tunedName(t, s), lit: n.map(String), join: n.map(String), tones: n.map((x) => (x * 12) / t.notes), skin: s.kind && skin(g.corners(t.shape.places[mod(s.root, t.notes)], s.kind === "min"), t.shape.on) }; },
    chord: (c: Step, _: Tuned, mode: number): Tuned => ({ root: mod(c.k * T(mode).fifth, T(mode).notes), kind: c.minor ? "min" : "maj" }),
    pick: (id: string): Tuned => ({ root: +id }),
    moves: (s: Tuned, mode: number): Move<Tuned>[] => {
      const t = T(mode), at = (root: number, kind?: "maj" | "min"): Tuned => ({ root: mod(root, t.notes), kind }), third = t.fifth - t.third;
      if (!s.kind) return ([["Up a fifth", t.fifth], ["Down a fifth", -t.fifth], ["Up a major third", t.third], ["Up a minor third", third]] as const).map(([label, by]) => ({ label, to: at(s.root + by) }));
      const next = s.kind === "maj" ? [at(s.root, "min"), at(s.root - third, "min"), at(s.root + t.third, "min")] : [at(s.root, "maj"), at(s.root + third, "maj"), at(s.root - t.third, "maj")];
      return next.map((to) => ({ label: tunedName(t, to), to }));
    },
    way: (a: Tuned, b: Tuned, mode: number): Way => {
      const t = T(mode), was = tunedNotes(t, a), now = tunedNotes(t, b);
      if (!b.kind || !a.kind) return { say: `${t.names[mod(b.root, t.notes)]} is ${Math.round((mod(b.root, t.notes) * 1200) / t.notes)} cents above C.` };
      return { say: ["No notes stay.", "1 note stays: the triangles touch at a corner.", "2 notes stay: the triangles share an edge.", "The same chord again."][now.filter((x) => was.includes(x)).length] };
    },
  };
}

const tonnetz = figure<Tuned>({
  id: "tonnetz",
  title: "The Tonnetz, rolled into a ring",
  point: "one of the 12 notes. Each triangle is then a chord: strong colour for major, pale for minor.",
  step: "a fifth, a major third or a minor third.",
  shape: "With equal frets, three major thirds bring you back to the same note, and so do four minor thirds. The endless net above can therefore be rolled up one way into a tube and the other way into a ring. That shape, a doughnut's surface, is called a torus. It shows which chords share notes, not how far notes move: F major is two tiles from C major and F minor three, yet F minor takes less movement. Dmitri Tymoczko argues that as a map of moving notes it is not truly a torus. For that, see Cube Dance.",
  who: "Euler's net of 1739, closed up by modern theorists such as David Lewin, Brian Hyer and Richard Cohn, who read it in equal tuning. In 2016 Andrew Milne and Simon Holland asked 35 listeners how alike pairs of chords sounded: steps on this net matched their answers well, and how far the notes move added nothing.",
  links: [["Tonnetz", "https://en.wikipedia.org/wiki/Tonnetz"], ["Three kinds of distance (Tymoczko 2009)", "https://dmitri.mycpanel.princeton.edu/files/publications/distance.pdf"], ["Is it really a torus? (Tymoczko 2012)", "https://dmitri.mycpanel.princeton.edu/tonnetzes.pdf"], ["Tested on listeners (Milne and Holland 2016)", "https://oro.open.ac.uk/45862/"], ["In its defence: nets of shared notes (Yust)", "https://people.bu.edu/jyust/yustTonnetzSub.pdf"], ["Open it full size as Chord space", "space.html"]],
  tryThis: "Step to a neighbouring chord: only one corner of the triangle moves.",
  ...tuned(() => T12),
});

const tunings = figure<Tuned>({
  id: "other-tunings",
  title: "The same net with 19 or 31 notes",
  point: "one note of an octave cut into 19 or 31 equal steps instead of 12.",
  step: "that tuning's nearest fifth, major third or minor third.",
  shape: "Still a torus, tiled differently. Four fifths up and a major third down still lead home, as on a guitar. But three major thirds do not: in these tunings G# and Ab are two different notes, so the ring has to be longer. With 31 steps the thirds are almost pure.",
  who: "31 notes: Nicola Vicentino's keyboard of 1555 came close, and Christiaan Huygens described 31 equal steps in 1691. Michael Catanzaro proved in 2011 which nets close into a torus: nearly all, as the number of notes grows.",
  links: [["Which nets make a torus", "https://arxiv.org/abs/1612.03519"], ["31 equal steps", "https://en.wikipedia.org/wiki/31_equal_temperament"], ["Fitting the 12-note net into 19 (preprint)", "https://arxiv.org/abs/2606.11246"]],
  tryThis: "Play C major in each tuning. In 31 it sounds stiller, because its third is nearly pure.",
  modes: ["19 notes", "31 notes"],
  ...tuned((mode) => (mode ? T31 : T19)),
});

const HALF = 0.42;
// Along the strip the notes come in thirds, alternating between its edges.
const thirds = range(0, 6).map((k) => mod(2 * k, 7));
const onStrip = (k: number): Pair => [k / 7, mod(k, 2) ? -1 : 1];
const toStrip = ([u, w]: Pair) => g.strip(u, w, HALF);
interface Degree { d: number; note?: boolean }
const thirdsAt = (d: number) => thirds.indexOf(d);
const harmonicStrip = figure<Degree>({
  id: "harmonic-strip",
  title: "The seven chords of one key",
  point: "one of the seven notes of C major. Each triangle is one of the key's seven chords.",
  step: "along an edge: a third within the scale. Chords that touch along an edge share two notes.",
  shape: "Put the notes in thirds: C E G B D F A, then C again. Each three in a row make a chord, and the row of triangles makes a strip. Seven is odd, so when the row comes back to C it arrives on the other edge, and the strip only joins up with half a twist: a Möbius strip.",
  who: "Guerino Mazzola, 1985, who called it the harmonic strip after an idea of Arnold Schoenberg's. In his version the seven chords are the points, and each triangle is a note that three chords share. Swapping the two, as here, gives the same strip.",
  links: [["Mazzola's strip explained", "https://arxiv.org/abs/1809.04755"], ["Where it fits among other nets", "https://arxiv.org/abs/1612.03519"]],
  tryThis: "Step from chord to chord sharing two notes: C, Am, F, Dm, Bdim, G, Em, C. Seven steps, one lap.",
  model: () => ({
    pitch: 0.75, yaw: 0.5,
    dots: [
      ...range(0, 6).map((k): Dot => ({ id: `n${thirds[k]}`, at: toStrip(onStrip(k)), label: g.NOTE[g.SCALE[thirds[k]]], hue: hue(g.SCALE[thirds[k]]), size: 1.2 })),
      ...range(0, 6).map((k): Dot => ({ id: `c${thirds[k]}`, at: toStrip(g.middle([onStrip(k), onStrip(k + 1), onStrip(k + 2)])), label: thirds[k] === 6 ? "Bdim" : g.shortName(DEGREES[thirds[k]] as Named), bare: true })),
    ],
    lines: range(0, 6).flatMap((k): Line[] => [{ at: curve(onStrip(k), onStrip(k + 1), toStrip, 8) }, { at: curve(onStrip(k), onStrip(k + 2), toStrip, 12), strong: true }]),
    tiles: range(0, 6).map((k) => ({ at: patch([onStrip(k), onStrip(k + 1), onStrip(k + 2)], toStrip, 0.965, 8), hue: hue(g.SCALE[thirds[k]]), clear: 0.32 })),
  }),
  start: { d: 0 },
  place: ({ d, note }) => {
    if (note) return { name: g.NOTE[g.SCALE[d]], lit: [`n${d}`], join: [`n${d}`], tones: [g.SCALE[d]] };
    const ids = [0, 2, 4].map((i) => `n${mod(d + i, 7)}`);
    const k = thirdsAt(d);
    return { name: degreeName(d), lit: [...ids, `c${d}`], join: ids, tones: DEGREES[d].notes, skin: skin([onStrip(k), onStrip(k + 1), onStrip(k + 2)], toStrip, 0.965) };
  },
  chord: (c) => (inKey(c) < 0 ? outside(c) : { d: inKey(c) }),
  pick: (id) => ({ d: +id[1], note: id[0] === "n" }),
  moves: ({ d }) => [5, 2, 3, 4].map((by) => mod(d + by, 7)).map((x) => ({ label: degreeName(x), to: { d: x } })),
  way: (a, b) => {
    if (b.note) return { say: `${g.NOTE[g.SCALE[b.d]]} belongs to three of the seven chords.` };
    const s = mod(thirdsAt(b.d) - thirdsAt(a.d), 7), n = Math.min(s, 7 - s);
    return { count: n, say: n ? `${steps(n)} along the strip, sharing ${n > 2 ? "no" : 3 - n} ${n === 2 ? "note" : "notes"}.` : "The same chord again." };
  },
  unit: "steps along the strip",
});

// Lerdahl's chordal space: chords of one key by fifths one way and by thirds the other.
const SEVEN = rolled(7, 4, 2);
const chordal = figure<number>({
  id: "chordal-space",
  title: "The same seven chords as a ring",
  point: "one of the seven chords of C major.",
  step: "one way: a root move of a fifth. The other way: a root move of a third, which keeps two notes.",
  shape: "Seven fifths bring you home, and so do seven thirds, so the sheet of chords closes in two directions into a torus. The two directions are not independent, though: two thirds make a fifth. For that reason Dmitri Tymoczko argued in 2020 that a simple circle of thirds, as on the strip above, shows better how the notes move. The torus shows Lerdahl's own idea of distance, in which a fifth is the closest move.",
  who: "Fred Lerdahl, in Tonal Pitch Space: 1988 as an article, 2001 as a book.",
  links: [["Lerdahl's book", "https://academic.oup.com/book/32497"], ["The chordal space described (de Haas and others, 2008)", "https://zenodo.org/records/1418069/files/HaasVW08.pdf"], ["The case against it (Tymoczko 2020)", "https://mtosmt.org/issues/mto.20.26.1/mto.20.26.1.tymoczko.html"]],
  tryThis: "Compare C to G here (a direct step) with the same change on the strip above.",
  model: () => {
    const { places, on } = SEVEN;
    return {
      pitch: 0.72, yaw: 0.2,
      dots: places.map((p, d) => ({ id: `${d}`, at: on(p), label: d === 6 ? "Bdim" : g.shortName(DEGREES[d] as Named), hue: hue(g.SCALE[d]), size: 1.15 })),
      lines: places.flatMap((p): Line[] => [{ at: curve(p, [p[0] + 1, p[1]], on, 14), strong: true }, { at: curve(p, [p[0], p[1] + 1], on, 14), hue: 60 }]),
      tiles: glass(SEVEN.r),
    };
  },
  start: 0,
  place: (d) => ({ name: degreeName(d), lit: [`${d}`], tones: DEGREES[d].notes }),
  chord: (c) => (inKey(c) < 0 ? outside(c) : inKey(c)),
  pick: (id) => +id,
  moves: (d) => ([["Up a fifth", 4], ["Down a fifth", 3], ["Up a third", 2], ["Down a third", 5]] as const).map(([label, by]) => ({ label: `${label}: ${degreeName(mod(d + by, 7))}`, to: mod(d + by, 7) })),
  way: (a, b) => {
    // Fewest root moves by fifth or third, and the route they take.
    let best: Pair = [9, 9];
    for (const x of range(-3, 3)) for (const y of range(-3, 3)) if (mod(x * 4 + y * 2 - (b - a), 7) === 0 && Math.abs(x) + Math.abs(y) < Math.abs(best[0]) + Math.abs(best[1])) best = [x, y];
    const p = SEVEN.places[a], n = Math.abs(best[0]) + Math.abs(best[1]);
    const path = [...curve(p, [p[0] + best[0], p[1]], SEVEN.on, 16), ...curve([p[0] + best[0], p[1]], [p[0] + best[0], p[1] + best[1]], SEVEN.on, 16)];
    return { path, count: n, say: n ? `${steps(n, "root move")}.` : "The same chord again." };
  },
  unit: "root moves",
});

// ---- Maps where each dot is a chord ----------------------------------------------------------------------

const PLR: [string, (c: Named) => Named][] = [["same root", g.parallel], ["relative", g.relative], ["other shared pair", g.exchange]];
const plr: g.Graph = new Map(TRIADS.map((c) => [c.id, PLR.map(([, m]) => m(c).id)]));
const triadById = byId(TRIADS);
const centreOf = (c: Named) => g.netAngles(T12.shape.net, g.middle(g.corners(T12.shape.places[c.root], c.kind === "min")));
const onRing = (a: Pair) => g.torus(a, T12.shape.r);
const chicken = figure<Named>({
  id: "chicken-wire",
  title: "The chicken-wire torus",
  point: "one of the 24 major and minor chords.",
  step: "keep two notes and move the third, by one or two frets, to make another major or minor chord. Every chord has exactly three such neighbours.",
  shape: "This is the Tonnetz turned inside out: put a dot in every triangle and join the triangles that touch. It closes for the same reason. Each six-sided cell is one note, ringed by the six chords that contain it.",
  who: "Derek Waller drew this graph on a torus in 1978; Jack Douthett and Peter Steinbach gave it its name in 1998. The three moves go back to Hugo Riemann in the 1880s. In 1998 Carol Krumhansl checked them against listeners: counting these moves predicts well how far apart chords seem, and it predicts better still if a jump of a fifth also counts as one move.",
  links: [["Waller 1978", "https://www.cambridge.org/core/journals/mathematical-gazette/article/some-combinatorial-aspects-of-the-musical-chords/FCC4737D092C7F5ED85B08630C4301A8"], ["Waller and Douthett–Steinbach in context", "https://arxiv.org/abs/0711.1873"], ["The three moves", "https://en.wikipedia.org/wiki/Neo-Riemannian_theory"], ["Tested on listeners (Krumhansl 1998, saved copy)", "https://web.archive.org/web/20230621030403/http://music.psych.cornell.edu/articles/tonality/PerceivedTriadDistance.pdf"], ["Is it really a torus? (Tymoczko 2012)", "https://dmitri.mycpanel.princeton.edu/tonnetzes.pdf"]],
  tryThis: "Walk C major, C minor, Eb major, Eb minor and on. Going by same root, then relative, you are home in eight.",
  model: () => {
    const { places, on } = T12.shape;
    return {
      pitch: 0.75, yaw: -0.3,
      dots: [...TRIADS.map((c) => chordDot(c, onRing(centreOf(c)), 0.92)), ...places.map((p, n): Dot => ({ id: `n${n}`, at: on(p), label: g.NOTE[n], bare: true, size: 1.15 }))],
      lines: TRIADS.filter((c) => c.kind === "maj").flatMap((c) => PLR.map(([, m]): Line => { const a = centreOf(c); return { at: curve(a, near(a, centreOf(m(c))), onRing, 8), strong: true }; })),
      tiles: places.flatMap(([a, b], n): Tile[] => {
        const cell = [[[a, b], 0], [[a, b], 1], [[a, b - 1], 0], [[a - 1, b], 1], [[a - 1, b], 0], [[a - 1, b + 1], 1]] as [Pair, number][];
        // The six chords round a note, in order.
        const mids = cell.map(([p, minor]) => g.middle(g.corners(p, !!minor))).sort((p, q) => { const t = (x: Pair) => { const f = g.flat([x[0] - a, x[1] - b]); return Math.atan2(f[1], f[0]); }; return t(p) - t(q); });
        return skin(mids, on, 0.96, 3).map((at) => ({ at, part: true, hue: hue(n), clear: 0.24 }));
      }),
    };
  },
  start: g.named(0, "maj"),
  place: chordPlace,
  chord: plain,
  pick: (id) => triadById.get(id),
  moves: (c) => PLR.map(([why, m]) => ({ label: `${g.longName(m(c))} (${why})`, to: m(c) })),
  way: (a, b) => {
    const path = g.route(plr, a.id, b.id).map((id) => triadById.get(id)!), out: V3[] = [];
    let at = centreOf(a);
    for (const c of path.slice(1)) { const next = near(at, centreOf(c)); out.push(...curve(at, next, onRing, 8)); at = next; }
    return { path: out, count: path.length - 1, say: path.length > 1 ? `${steps(path.length - 1)}, moving one note at a time.` : "The same chord again." };
  },
  unit: "steps, one note each",
});

const AUG = g.everyChord(["aug"]);
const LOOPS = [
  { name: "loops of six", moves: [g.parallel, g.exchange] },
  { name: "loops of eight", moves: [g.parallel, g.relative] },
].map(({ name, moves }) => {
  const rings: Named[][] = [];
  for (const c of TRIADS) if (!rings.some((r) => r.some((x) => x.id === c.id))) rings.push(g.loop(c, moves));
  return { name, rings, moves };
});
/** The six chords one semitone from an augmented chord, in order round it. */
const REGIONS = AUG.map((a) => [0, 4, 8].flatMap((x) => [g.named(a.root + x, "maj"), g.named(a.root + x + 9, "min")]));
const groupsOf = (mode: number) => (mode < 2 ? LOOPS[mode].rings : REGIONS);
const HUB = (mode: number, i: number): Pair => (mode === 1 ? [[-1.45, 0], [1.45, 0], [0, 0]][[0, 2, 1][i]] as Pair : [(i % 2 ? 1 : -1) * 1.45, i < 2 ? 1.2 : -1.2]);
const loopSpot = (mode: number, c: Named): V3 => {
  const groups = groupsOf(mode), i = groups.findIndex((r) => r.some((x) => x.id === c.id)), j = groups[i].findIndex((x) => x.id === c.id);
  const [x, y] = mode === 1 ? [[-2.5, 0], [0, 0], [2.5, 0]][i] : HUB(mode, i);
  const p = g.onClock((j / groups[i].length) * g.TAU, 1);
  return [p[0] + x, p[1] + y, 0];
};
const loops = figure<Named>({
  id: "small-loops",
  title: "Small loops and spiders",
  point: "one of the 24 major and minor chords; in the third view, also the four augmented chords (C, E and G#, evenly spaced).",
  step: "one note moves by one fret, or in the loops of eight sometimes two frets.",
  shape: "Take the same-root move and one other chicken-wire move in turn and you soon come round. Same root then other shared pair closes after six chords, using only six different notes: a hexatonic loop, and there are four. Same root then relative closes after eight: an octatonic loop, and there are three. A Weitzmann region is the six chords one semitone away from a single augmented chord.",
  who: "Carl Friedrich Weitzmann described his regions in 1853; Richard Cohn mapped the hexatonic loops in 1996 and brought Weitzmann back in 2000. Loops of eight: Cohn followed one through Schubert in 1997, and Douthett and Steinbach charted them in 1998.",
  links: [["Cohn's loops and Weitzmann's regions", "https://arxiv.org/abs/1805.11087"], ["Review of Cohn's book", "https://www.mtosmt.org/issues/mto.12.18.3/mto.12.18.3.yust.php"], ["Loops of six and eight on the net", "https://arxiv.org/abs/2505.08752"]],
  tryThis: "Switch views and see the same 24 chords regroup.",
  modes: ["Loops of six", "Loops of eight", "Weitzmann regions"],
  model: (mode) => ({
    flat: true,
    dots: [...TRIADS.map((c) => chordDot(c, loopSpot(mode, c), mode === 1 ? 0.9 : 1)), ...(mode === 2 ? AUG.map((a, i) => chordDot(a, [...HUB(2, i), 0] as V3)) : [])],
    lines: groupsOf(mode).flatMap((ring, i) => ring.map((c, j): Line => (mode === 2 ? { ends: [AUG[i].id, c.id], hue: 90 * i, strong: true } : { ends: [c.id, ring[(j + 1) % ring.length].id], hue: 40 + 90 * i, strong: true }))),
    tiles: [],
  }),
  start: g.named(0, "maj"),
  place: chordPlace,
  chord: plain,
  pick: (id) => triadById.get(id) ?? AUG.find((a) => a.id === id),
  moves: (c, mode) => {
    if (mode < 2) { const ring = LOOPS[mode].rings.find((r) => r.some((x) => x.id === c.id)) ?? LOOPS[mode].rings[0], i = ring.findIndex((x) => x.id === c.id); return [["Clockwise", 1], ["Back", -1]].map(([way, by]) => { const to = ring[mod(i + (by as number), ring.length)]; return { label: `${way}: ${g.longName(to)}`, to }; }); }
    const i = c.kind === "aug" ? AUG.findIndex((a) => a.id === c.id) : REGIONS.findIndex((r) => r.some((x) => x.id === c.id));
    return (c.kind === "aug" ? REGIONS[i] : [AUG[i]]).map((to) => ({ label: g.longName(to), to }));
  },
  way: (a, b, mode) => {
    const groups = groupsOf(mode), of = (c: Named) => (c.kind === "aug" ? AUG.findIndex((x) => x.id === c.id) : groups.findIndex((r) => r.some((x) => x.id === c.id)));
    const at = (c: Named): V3 => (c.kind === "aug" ? [...HUB(2, of(c)), 0] as V3 : loopSpot(mode, c));
    const what = mode === 2 ? "region" : "loop";
    if (of(a) !== of(b)) return { path: [at(a), at(b)], say: `A jump: ${g.longName(b)} is in another ${what}.` };
    if (mode === 2) return { path: a.kind === "aug" || b.kind === "aug" ? [at(a), at(b)] : [at(a), [...HUB(2, of(a)), 0] as V3, at(b)], say: "Within one region, by way of the augmented chord." };
    const n = groups[of(a)].length, i = groups[of(a)].findIndex((x) => x.id === a.id), s = mod(groups[of(a)].findIndex((x) => x.id === b.id) - i, n), go = s <= n / 2 ? s : s - n;
    return { path: range(0, Math.abs(go)).map((j) => at(groups[of(a)][mod(i + j * Math.sign(go), n)])), say: `${steps(Math.abs(go))} round the same loop.` };
  },
});

const cubeAt = (notes: number[]) => g.ringSpot(g.spot(notes), 0.25);
const CUBES = semitoneMap(g.everyChord(["maj", "min", "aug"]), cubeAt);
const cubes = figure<Named>({
  id: "cube-dance",
  title: "Cube Dance",
  point: "a major, minor or augmented chord.",
  step: "one note moves by one semitone (one fret). Nothing else counts as a step.",
  shape: "Each hexatonic loop of six fits between two augmented chords to make the eight corners of a cube. The four cubes meet corner to corner in a ring, because raising every note by four frets, one fret at a time, ends on the same augmented chord. Here the number of steps really is how far the fingers' notes travel.",
  who: "Jack Douthett and Peter Steinbach, published in 1998. Later work showed that it sits exactly at the heart of the three-note space further down.",
  links: [["Cube Dance and its one rule (Popoff and others)", "https://arxiv.org/abs/1611.02249"], ["Why its distances can be trusted (Tymoczko 2010)", "https://www.mtosmt.org/issues/mto.10.16.1/mto.10.16.1.tymoczko.html"]],
  tryThis: "From C major, choose C augmented. From there six chords are one fret away.",
  model: () => ({ pitch: 0.85, yaw: -0.2, tiles: CUBES.tiles, dots: [...CUBES.find.values()].map((c) => chordDot(c, cubeAt(c.notes), c.kind === "aug" ? 1.05 : 0.9)), lines: CUBES.lines }),
  start: g.named(0, "maj"),
  place: chordPlace,
  chord: plain,
  pick: (id) => CUBES.find.get(id),
  moves: CUBES.moves,
  way: CUBES.way,
  unit: "semitones moved",
});

const towerAt = (notes: number[]) => g.ringSpot(g.spot(notes), 0.24);
const TOWERS = semitoneMap(g.everyChord(["7", "m7", "m7b5", "dim7"]), towerAt);
const towers = figure<Named>({
  id: "power-towers",
  title: "Power Towers",
  point: "a four-note chord: dominant (C7), minor seventh (Cm7), half-diminished (Cm7b5, written Cø on the drawing) or diminished seventh (Cdim7).",
  step: "again, one note moves by one semitone.",
  shape: "It is the Cube Dance of seventh chords. Diminished sevenths divide the octave evenly, as augmented chords do, so they become the joints: only three exist, and three towers of twelve chords hang between them in a ring. Four-note chords really need four dimensions. This is that shape's shadow in three.",
  who: "Jack Douthett and Peter Steinbach, 1998. Their map leaves out major sevenths and French sixths.",
  links: [["Power Towers in the context of jazz", "https://mtosmt.org/ojs/index.php/mto/article/view/244/121"], ["Why its distances can be trusted (Tymoczko 2010)", "https://www.mtosmt.org/issues/mto.10.16.1/mto.10.16.1.tymoczko.html"]],
  tryThis: "The shared chords are played here as C7, Am7, F7 and G7. From a dim7 chord, try its eight neighbours.",
  model: () => ({ pitch: 0.9, yaw: 0.2, tiles: TOWERS.tiles.map((t) => ({ ...t, clear: 0.05 })), dots: [...TOWERS.find.values()].map((c) => chordDot(c, towerAt(c.notes), c.kind === "dim7" ? 1 : 0.82)), lines: TOWERS.lines }),
  start: g.named(0, "7"),
  place: chordPlace,
  chord: (c) => g.named(pcOf(c), c.minor ? "m7" : "7"),
  pick: (id) => TOWERS.find.get(id),
  moves: TOWERS.moves,
  way: TOWERS.way,
  unit: "semitones moved",
});

// ---- The space of every possible chord ---------------------------------------------------------------------

const WIDE = 0.05;
const pairAt = (mode: number) => (notes: number[]) => (mode ? g.straightSpot(g.spot(notes), 0.085, 5) : g.ringSpot(g.spot(notes), WIDE));
const pairId = (n: number[]) => n.map((x) => mod(x, 12)).sort((a, b) => a - b).join();
const pairName = (n: number[]) => (mod(n[1] - n[0], 12) === 7 ? `${g.NOTE[mod(n[0], 12)]}5 (${n.map((x) => g.NOTE[mod(x, 12)]).join(" and ")})` : n.map((x) => g.NOTE[mod(x, 12)]).join(" and "));
const stripTile = (mode: number, s: number, ds: number, a: number, b: number): Tile => {
  const at = (sum: number, w: number) => (mode ? g.straightSpot : g.ringSpot)({ sum, gaps: [6 + 6 * w, 6 - 6 * w] }, mode ? 0.085 : WIDE, mode ? 5 : 1);
  return { at: [at(s, a), at(s + ds, a), at(s + ds, b), at(s, b)] };
};
const mobius = figure<number[]>({
  id: "mobius",
  title: "Every two-note chord",
  point: "two notes sounding together, whichever octave each is in. Points between the dots are pairs between the frets.",
  step: "one of the two notes moves by a semitone.",
  shape: "The order of two notes does not matter: C with G is the same sound as G with C. So the square of all pairs is folded in half. The two ends of the folded sheet hold the same pairs in opposite order, so they only join with half a twist. That makes a Möbius strip. Its single edge is made of doubled notes (C with C), and down the middle run the tritones, the most even pairs.",
  who: "Dmitri Tymoczko, in Science, 2006.",
  links: [["Tymoczko 2006, The Geometry of Musical Chords", "https://dmitri.mycpanel.princeton.edu/files/publications/science.pdf"], ["A review of his book", "https://www.mtosmt.org/issues/mto.11.17.3/mto.11.17.3.hook.php"]],
  tryThis: "Slide the shape up one fret again and again. After six frets you have been once round, and are on the other side of the middle.",
  modes: ["Joined up", "Cut open"],
  model: (mode) => {
    const at = pairAt(mode), pairs = g.multisets(2);
    const wide = (sum: number, w: number): V3 => (mode ? g.straightSpot : g.ringSpot)({ sum, gaps: [6 + 6 * w, 6 - 6 * w] }, mode ? 0.085 : WIDE, mode ? 5 : 1);
    return {
      flat: !!mode, pitch: 0.8, yaw: 0.5,
      dots: pairs.map((n) => { const gap = Math.min(n[1] - n[0], 12 - n[1] + n[0]); return { id: pairId(n), at: at(n), label: gap ? n.map((x) => g.NOTE[x]).join(" ") : g.NOTE[n[0]] + " " + g.NOTE[n[0]], hue: gap === 6 ? undefined : 20 + gap * 52, size: mode ? 0.74 : 0.72 }; }),
      lines: [
        ...pairs.flatMap((n) => [[1, 0], [0, 1]].map((d): Line => ({ at: glide(n, d, at, 3).filter((p, i, all) => p && !all.slice(0, i).includes(null)) as V3[] }))),
        ...[1, -1].map((w): Line => ({ at: range(0, 60).map((i) => wide(i / 5, w)), strong: true })),
      ],
      tiles: range(0, 35).map((i) => stripTile(mode, i / 3, 1 / 3, -1, 1)),
    };
  },
  start: [0, 7],
  place: (n) => ({ name: pairName(n), lit: [pairId(n)], tones: n }),
  chord: (c) => [pcOf(c), pcOf(c) + 7],
  pick: (id) => { const [a, b] = id.split(",").map(Number); return b - a === 5 ? [b, a + 12] : [a, b]; },
  moves: (n) => [["Both up a fret", 1, 1], ["Both down a fret", -1, -1], [`${g.NOTE[mod(n[0], 12)]} up a semitone`, 1, 0], [`${g.NOTE[mod(n[0], 12)]} down a semitone`, -1, 0], [`${g.NOTE[mod(n[1], 12)]} up a semitone`, 0, 1], [`${g.NOTE[mod(n[1], 12)]} down a semitone`, 0, -1]].map(([label, a, b]) => ({ label: label as string, to: [n[0] + (a as number), n[1] + (b as number)] })),
  way: (a, b, mode) => { const l = g.laziest(a, b); return { path: glide(a, l.moves, pairAt(mode)), count: l.total, say: `The two notes move ${steps(l.total, "semitone")} in all.` }; },
  unit: "semitones moved, as power chords",
});

const THICK = 0.062;
const threeAt = (mode: number) => (notes: number[]) => (mode ? g.straightSpot(g.spot(notes), 0.12, 4) : g.ringSpot(g.spot(notes), THICK));
const CORE = g.everyChord(["maj", "min", "aug"]);
const EDGE = [[12, 0, 0], [0, 12, 0], [0, 0, 12]];
const prism = figure<Named>({
  id: "three-note-space",
  title: "Every three-note chord",
  point: "three notes sounding together, whichever octaves they are in. The faint dots are all the chords with no everyday name.",
  step: "one note moves by a semitone. Lines are drawn for the named chords only.",
  shape: "Three notes need three dimensions. Any order counts as the same chord, which folds the space into a column with three sides. Climb it and after a while the same chords come round again with their notes in new places, so the top joins the bottom after a third of a turn: a twisted, three-sided doughnut. Even chords live in the middle: augmented chords exactly on the centre line, major and minor right beside it. The walls are chords with a doubled note, the edges a single note three times. Real pieces often double notes or leave some out, and such chords lie out by the walls, as Dave Headlam and Matthew Brown pointed out in 2007.",
  who: "Dmitri Tymoczko 2006; Clifton Callender, Ian Quinn and Tymoczko 2008, both in Science. The same recipe with four notes gives a four-dimensional space, with diminished sevenths down its middle.",
  links: [["Tymoczko 2006", "https://dmitri.mycpanel.princeton.edu/files/publications/science.pdf"], ["Callender, Quinn, Tymoczko 2008", "https://doi.org/10.1126/science.1153021"], ["The free PDF of the 2008 paper", "https://dmitri.mycpanel.princeton.edu/files/publications/science2.pdf"], ["Headlam and Brown's comment", "https://doi.org/10.1126/science.1134013"], ["In plain words", "https://www.eurekalert.org/news-releases/651284"], ["Open its middle full size in Chord space", "space.html#movement"]],
  tryThis: "Play the chords: they stay close to the centre line. That closeness is why they can follow each other so smoothly. The lines there are the Cube Dance.",
  modes: ["Joined up", "Straight column"],
  model: (mode) => {
    const at = threeAt(mode), named = new Set(CORE.map((c) => pairId(c.notes)));
    const wall = (sum: number, w: number[]) => (mode ? g.straightSpot : g.ringSpot)({ sum, gaps: w }, mode ? 0.12 : THICK, mode ? 4 : 1);
    return {
      pitch: mode ? 0.3 : 0.7, yaw: mode ? 0.3 : -0.2,
      dots: [...g.multisets(3).filter((n) => !named.has(pairId(n))).map((n): Dot => ({ id: pairId(n), at: at(n), size: 0.62, dim: true })), ...CORE.map((c) => chordDot(c, at(c.notes), mode ? 0.72 : 0.8))],
      lines: [
        ...CORE.flatMap((a) => CUBES.graph.get(a.id)!.filter((b) => a.id < b).map((b): Line => { const p = glide(a.notes, g.laziest(a.notes, CUBES.find.get(b)!.notes).moves, at, 4); return { at: p.includes(null) ? [p[0]!, p[0]!] : (p as V3[]) }; })),
        ...EDGE.map((e): Line => ({ at: range(0, 48).map((i) => wall(i / 4, e)), strong: true })),
        ...(mode ? [0, 12 - 1e-6].map((s): Line => ({ at: [...EDGE, EDGE[0]].map((e) => wall(s, e)), hue: 60, strong: true })) : []),
      ],
      tiles: range(0, 23).flatMap((i) => EDGE.map((e, j): Tile => ({ at: [wall(i / 2, e), wall(i / 2 + 0.5, e), wall(i / 2 + 0.5, EDGE[(j + 1) % 3]), wall(i / 2, EDGE[(j + 1) % 3])], clear: 0.055 }))),
    };
  },
  start: g.named(0, "maj"),
  place: chordPlace,
  chord: plain,
  pick: (id) => CUBES.find.get(id) ?? undefined,
  moves: CUBES.moves,
  way: (a, b, mode) => { const l = g.laziest(a.notes, b.notes); return { path: glide(a.notes, l.moves, threeAt(mode)), count: l.total, say: `The three notes move ${steps(l.total, "semitone")} in all.` }; },
  unit: "semitones moved",
});

const KINDS = new Map(g.multisets(3).map((n) => { const k = g.gapKind(g.spot(n).gaps); return [k.join("-"), k]; }));
const KNOWN: Record<string, [short: string, long: string, notes: number[]]> = {
  "4-4-4": ["aug", "augmented", [0, 4, 8]], "5-4-3": ["major", "major", [0, 4, 7]], "5-3-4": ["minor", "minor", [0, 3, 7]], "6-3-3": ["dim", "diminished", [0, 3, 6]],
  "5-5-2": ["sus", "suspended (sus2 or sus4)", [0, 5, 7]], "10-1-1": ["cluster", "a cluster of semitones", [0, 1, 2]], "12-0-0": ["one note", "one note three times", [0, 0, 0]],
};
const kindNotes = (id: string) => KNOWN[id]?.[2] ?? [0, KINDS.get(id)![1], KINDS.get(id)![1] + KINDS.get(id)![2]];
const kindName = (id: string) => KNOWN[id]?.[1] ?? `the kind ${kindNotes(id).map((x) => g.NOTE[mod(x, 12)]).join(" ")}`;
const kindOf = (notes: number[]) => g.gapKind(g.spot(notes).gaps).join("-");
const kindGraph: g.Graph = new Map([...KINDS.keys()].map((id) => [id, [...new Set(range(0, 2).flatMap((i) => [1, -1].map((d) => kindOf(kindNotes(id).map((x, j) => (i === j ? x + d : x))))))].filter((x) => x !== id)]));
const types = figure<string>({
  id: "cone-of-kinds",
  title: "The cone of chord kinds",
  point: "a kind of three-note chord, such as major, whatever its root. Tap an unnamed one to see example notes starting from C.",
  step: "one note moves by a semitone and the kind changes.",
  shape: "Take the three-sided column above and forget the root, so all heights merge into one triangle. A third of a turn now changes nothing either, so the triangle rolls up into a cone. The most even chord, augmented, is the tip; the rim is chords with a doubled note. Major and minor are mirror images, side by side near the top.",
  who: "Clifton Callender, Ian Quinn and Dmitri Tymoczko, in Science, 2008.",
  links: [["Callender, Quinn, Tymoczko 2008", "https://doi.org/10.1126/science.1153021"], ["The free PDF of the 2008 paper", "https://dmitri.mycpanel.princeton.edu/files/publications/science2.pdf"], ["In plain words", "https://www.eurekalert.org/news-releases/651284"]],
  tryThis: "Play C, Am, F, G: here F to G is no move at all, since both are simply major.",
  model: () => {
    const rim = (t: number) => { const a = (t - 0.5) * (g.TAU / 3); return 6 / Math.cos(Math.PI / 3 - Math.abs(a)); };
    const at = (t: number, share: number): V3 => { const r = rim(t) * share, a = 3 * (t - 0.5) * (g.TAU / 3); return [(r / 3) * Math.sin(a), (-r * Math.sqrt(8)) / 3, (r / 3) * Math.cos(a)]; };
    return {
      pitch: 0.28, yaw: 2.6,
      dots: [...KINDS].map(([id, k]): Dot => (KNOWN[id] ? { id, at: g.coneSpot(k), label: KNOWN[id][0], size: 0.78 } : { id, at: g.coneSpot(k), tag: kindNotes(id).map((x) => g.NOTE[mod(x, 12)]).join(" "), size: 0.8 })),
      lines: [...[...kindGraph].flatMap(([a, bs]) => bs.filter((b) => a < b).map((b): Line => ({ ends: [a, b] }))), { at: range(0, 72).map((i) => at(i / 72, 1)), strong: true }],
      tiles: range(0, 23).flatMap((i) => range(0, 3).map((j): Tile => ({ at: [at(i / 24, j / 4), at((i + 1) / 24, j / 4), at((i + 1) / 24, (j + 1) / 4), at(i / 24, (j + 1) / 4)] }))),
    };
  },
  start: "5-4-3",
  place: (id) => ({ name: kindName(id), lit: [id], tones: kindNotes(id) }),
  chord: (c) => (c.minor ? "5-3-4" : "5-4-3"),
  pick: (id) => id,
  moves: (id) => kindGraph.get(id)!.map((to) => ({ label: kindName(to), to })),
  way: (a, b) => { const path = g.route(kindGraph, a, b), n = path.length - 1; return { path: path.map((id) => g.coneSpot(KINDS.get(id)!)), count: n, say: n ? `${steps(n)}: the kind of chord changes.` : "No move: the same kind of chord at another pitch." }; },
  unit: "semitones, root forgotten",
});

// ---- Maps of keys ----------------------------------------------------------------------------------------------

interface Cell { c: number; r: number }
const cellKey = ({ c, r }: Cell) => ({ root: mod(7 * r + 3 * Math.floor(c / 2), 12), kind: mod(c, 2) ? "min" : "maj" } as { root: number; kind: "maj" | "min" });
const COLS = range(-3, 3), ROWS = range(-3, 3);
const cellAt = ({ c, r }: Cell): V3 => [c * 1.15, r * 0.72, 0];
const cells = COLS.flatMap((c) => ROWS.map((r): Cell => ({ c, r })));
const weber = figure<Cell>({
  id: "weber",
  title: "Weber's chart of keys",
  point: "a key (or its home chord).",
  step: "up or down: to the key a fifth away. Sideways: to the relative key, which has the same notes, or the parallel key, which has the same root.",
  shape: "It is a flat sheet that repeats. Follow it far enough and the same keys come round, as you can see here with A major. Weber's own table ran on for twelve fifths one way and four minor thirds the other. Join the repeats and you get a torus, the next figure.",
  who: "Gottfried Weber, between 1817 and 1821; F. G. Vial had drawn a similar grid in 1767. Arnold Schoenberg's Chart of the Regions is laid out the same way.",
  links: [["Weber's key relationships (Nicolas Meeùs)", "https://europeanmusictheory.eu/webers-key-relationships/"], ["Charts of this kind before and after Weber", "https://en.wikipedia.org/wiki/Chordal_space"]],
  tryThis: "Go right three times from C major: C minor, Eb major, Eb minor. Each step changes little, yet you end up far from home.",
  model: () => ({
    flat: true,
    dots: cells.map((cell) => { const k = cellKey(cell); return { id: `${cell.c},${cell.r}`, at: cellAt(cell), label: g.shortName(k), hue: hue(k.root), size: 1.05 }; }),
    lines: cells.flatMap(({ c, r }): Line[] => [...(r < 3 ? [{ ends: [`${c},${r}`, `${c},${r + 1}`] as [string, string], strong: true }] : []), ...(c < 3 ? [{ ends: [`${c},${r}`, `${c + 1},${r}`] as [string, string], hue: mod(c, 2) ? 60 : 300, strong: true }] : [])]),
    tiles: [],
  }),
  start: { c: 0, r: 0 },
  place: (s) => { const k = g.named(cellKey(s).root, cellKey(s).kind); return { name: g.longName(k), lit: [`${s.c},${s.r}`], tones: k.notes }; },
  chord: (c, from) => {
    const want = plain(c), all = cells.filter((x) => cellKey(x).root === want.root && cellKey(x).kind === want.kind);
    const far = (x: Cell) => Math.abs(x.c - from.c) + Math.abs(x.r - from.r) + 0.01 * (Math.abs(x.c) + Math.abs(x.r));
    return all.length ? all.reduce((x, y) => (far(y) < far(x) ? y : x)) : `${g.longName(want)} lies outside the part drawn here.`;
  },
  pick: (id) => { const [c, r] = id.split(",").map(Number); return { c, r }; },
  moves: ({ c, r }) => ([["Up a fifth", 0, 1], ["Down a fifth", 0, -1], ["Left", -1, 0], ["Right", 1, 0]] as const).map(([label, x, y]) => ({ label, to: { c: c + x, r: r + y } })).filter(({ to }) => Math.abs(to.c) < 4 && Math.abs(to.r) < 4).map(({ label, to }) => ({ label: `${label}: ${g.longName(cellKey(to))}`, to })),
  way: (a, b) => { const n = Math.abs(a.c - b.c) + Math.abs(a.r - b.r); return { path: [cellAt(a), cellAt({ c: b.c, r: a.r }), cellAt(b)], count: n, say: n ? `${steps(n)} on the chart.` : "The same key again." }; },
  unit: "steps on the chart",
});

const KEYS = TRIADS.map((c) => ({ ...c, angles: g.keyAngles(c.root, c.kind as "maj" | "min") }));
const keyOf = new Map(KEYS.map((k) => [k.id, k]));
// The circle of fifths is the stronger of the two patterns in the ratings, so it gets the bigger circle.
const KEY_TUBE = g.wave(g.RATINGS.maj, 3).size / g.wave(g.RATINGS.maj, 5).size;
const onKeys = (a: Pair) => g.torus(a, Math.min(0.5, KEY_TUBE));
const listeners = figure<Named>({
  id: "key-torus",
  title: "The torus from listeners' ratings",
  point: "one of the 24 major and minor keys.",
  step: "there are no fixed steps: closeness is how alike listeners' ratings of the 12 notes were in the two keys. The lines mark fifths, relatives and parallels to show how the map turned out.",
  shape: "A computer placed the keys so that similar ratings lay close together, and a torus came out. The ratings hold two strong patterns at once: one goes round the circle of fifths, the other repeats every major third. Two circles at once make a torus. Follow the fifths and they wind three times round the tube before they close. Some of this was bound to happen, because one major and one minor pattern were shifted to all twelve roots. The listeners decided which two circles matter and where the minor keys sit. The doughnut also bends the distances, so trust the likeness numbers more than the picture.",
  who: "Carol Krumhansl and Edward Kessler, 1982, from experiments. The dots are computed here from their published average ratings. Critics such as David Butler (1989) and Marc Leman (2000) argue that listeners may partly have been remembering the chords they had just heard. Krumhansl replied in 1990 that different tasks and sounds kept giving the same picture.",
  links: [["Krumhansl and Kessler 1982", "https://doi.org/10.1037/0033-295X.89.4.334"], ["Why two circles (Yust)", "https://people.bu.edu/jyust/tonalDist_rev.pdf"], ["Krumhansl's reply to Butler (1990, saved copy)", "https://web.archive.org/web/20230621030403/http://music.psych.cornell.edu/articles/tonality/TonalHierarchiesRareIntervals.pdf"], ["The ratings and memory (Parncutt 2011)", "https://static.uni-graz.at/fileadmin/_Persoenliche_Webseite/parncutt_richard/Pdfs/Pa11_tonic.pdf"]],
  tryThis: "Compare it with the chicken-wire torus: made from listening instead of from definitions, it puts the same neighbours side by side.",
  model: () => ({
    pitch: 0.75, yaw: -0.3,
    dots: KEYS.map((k) => chordDot(k, onKeys(k.angles), 0.95)),
    lines: KEYS.flatMap((k): Line[] => {
      const to = (c: Named, look: Partial<Line>): Line => ({ at: curve(k.angles, near(k.angles, keyOf.get(c.id)!.angles), onKeys, 10), ...look });
      return [to(g.named(k.root + 7, k.kind), { strong: k.kind === "maj", hue: k.kind === "maj" ? undefined : 60 }), ...(k.kind === "maj" ? [to(g.relative(k), {}), to(g.parallel(k), {})] : [])];
    }),
    tiles: glass(Math.min(0.5, KEY_TUBE)),
  }),
  start: g.named(0, "maj"),
  place: chordPlace,
  chord: plain,
  pick: (id) => triadById.get(id),
  moves: (c) => [g.named(c.root + 7, c.kind), g.named(c.root - 7, c.kind), g.relative(c), g.parallel(c)].map((to, i) => ({ label: `${["Up a fifth", "Down a fifth", "Relative", "Parallel"][i]}: ${g.longName(to)}`, to })),
  way: (a, b) => {
    const [p, q] = [keyOf.get(a.id)!.angles, keyOf.get(b.id)!.angles], like = g.alike(a as { root: number; kind: "maj" }, b as { root: number; kind: "maj" });
    return { path: curve(p, near(p, q), onKeys, 24), count: Math.round(100 * (1 - like)), say: a.id === b.id ? "The same key again." : `Likeness of the ratings: ${like.toFixed(2)}, where 1 is identical and below 0 is opposed.` };
  },
  unit: "points less alike in the ratings",
});

interface Spelled { k: number; kind?: "maj" | "min" }
const LINE = range(-4, 8), MAJ = range(-4, 4), MIN = range(-1, 5);
const spId = (s: Spelled) => (s.kind ? `${s.k}${s.kind}` : `${s.k}`);
const spName = (s: Spelled) => g.fifthsName(s.k) + (s.kind ? (s.kind === "maj" ? " major" : " minor") : "");
const spAt = (s: Spelled) => (s.kind ? g.spiralChord(s.k, s.kind === "min") : g.spiral(s.k));
const coil = (at: (k: number) => V3, from: number, to: number, look: Partial<Line>): Line[] => range(from * 6, to * 6 - 1).map((i) => ({ at: [at(i / 6), at((i + 1) / 6)], ...look }));
const spiralArray = figure<Spelled>({
  id: "spiral-array",
  title: "Chew's spiral array",
  point: "a note on the outer coil, a chord on the inner coils, or a key inside those.",
  step: "a fifth, which is a quarter turn along the coil. Four of them bring you straight above where you began, a major third up.",
  shape: "It is the Tonnetz rolled into a tube but left open at the ends, so G# and Ab stay different notes, as they are in written music. A chord sits at the balance point of its three notes, and a key at the balance point of its three main chords. So a computer can place any handful of notes and see which key is nearest.",
  who: "Elaine Chew, in her thesis at MIT, 2000. Sizes and weights here are the ones she used in 2001 to find the keys of Bach's fugue themes.",
  links: [["Chew's thesis", "https://dspace.mit.edu/handle/1721.1/9139"], ["The paper with these settings", "https://escholarship.org/uc/item/58w8w472"], ["Formulas", "https://en.wikipedia.org/wiki/Spiral_array_model"]],
  tryThis: "Play the chords: they circle round the point marked “key of C”.",
  model: () => ({
    pitch: 0.2, yaw: -0.5,
    dots: [
      ...LINE.map((k): Dot => ({ id: `${k}`, at: g.spiral(k), label: g.fifthsName(k), hue: mod(k, 12) * 30, size: 1.05 })),
      ...MAJ.map((k): Dot => ({ id: `${k}maj`, at: spAt({ k, kind: "maj" }), label: `${g.fifthsName(k)}maj`, hue: mod(k, 12) * 30, size: 0.72 })),
      ...MIN.map((k): Dot => ({ id: `${k}min`, at: spAt({ k, kind: "min" }), label: `${g.fifthsName(k)}m`, hue: mod(k, 12) * 30, size: 0.72 })),
      { id: "key", at: g.spiralKey(0), label: "key of C", size: 0.85 },
    ],
    lines: [...coil(g.spiral, -4, 8, { strong: true }), ...coil((k) => g.spiralChord(k, false), -4, 4, { hue: 210 }), ...coil((k) => g.spiralChord(k, true), -1, 5, { hue: 60 }), ...range(-4, 4).map((k): Line => ({ at: [g.spiral(k), g.spiral(k + 4)] }))],
    tiles: [],
  }),
  start: { k: 0, kind: "maj" },
  place: (s) => { const ks = s.kind ? g.spelled(s.k, s.kind === "min") : [s.k]; return { name: spName(s), lit: [...ks.map(String), ...(s.kind ? [spId(s)] : [])], join: ks.map(String), tones: ks.map((k) => mod(7 * k, 12)) }; },
  chord: (c) => ({ k: c.k, kind: c.minor ? "min" : "maj" }),
  pick: (id) => (id === "key" ? undefined : { k: parseInt(id), kind: id.endsWith("maj") ? "maj" : id.endsWith("min") ? "min" : undefined }),
  moves: ({ k, kind }) => {
    const list = kind ? (kind === "maj" ? MAJ : MIN) : LINE, other: Spelled[] = kind === "maj" ? [{ k: k + 3, kind: "min" }] : kind === "min" ? [{ k: k - 3, kind: "maj" }] : [];
    const steps: [string, number][] = kind ? [["Up a fifth", 1], ["Down a fifth", -1]] : [["Up a fifth", 1], ["Down a fifth", -1], ["Up a major third", 4], ["Down a major third", -4]];
    return [...steps.map(([label, by]) => ({ label, to: { k: k + by, kind } })).filter(({ to }) => list.includes(to.k)), ...other.filter((o) => (o.kind === "min" ? MIN : MAJ).includes(o.k)).map((to) => ({ label: "Relative", to }))].map(({ label, to }) => ({ label: `${label}: ${spName(to)}`, to }));
  },
  way: (a, b) => { const d = g.gapBetween(spAt(a), spAt(b)); return { count: Math.round(d * 10) / 10, say: d < 1e-6 ? "The same chord again." : `${d.toFixed(1)} apart, where the coil's radius is 1.` }; },
  unit: "times the coil's radius",
});

export const FAMILIES: { title: string; intro: string; figures: Figure[] }[] = [
  { title: "Notes", intro: "Each dot is a single note.", figures: [circles, helix, doubleHelix, cone] },
  { title: "Nets of notes", intro: "Each dot is still a note, but now three neighbours make a chord.", figures: [pure, seven, tonnetz, tunings, harmonicStrip] },
  { title: "Maps of chords", intro: "Each dot is a whole chord, and lines join chords that are one small change apart.", figures: [chicken, loops, cubes, towers, chordal] },
  { title: "Every chord there could be", intro: "Here even the gaps between the dots are chords, with notes between the frets.", figures: [mobius, prism, types] },
  { title: "Maps of keys", intro: "Each dot is a whole key, or the chord that stands for it.", figures: [weber, listeners, spiralArray] },
];
export const FIGURES = FAMILIES.flatMap((f) => f.figures);
