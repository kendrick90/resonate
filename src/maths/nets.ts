// The usual net of notes is built from the gaps in a major chord: 3, 4 and 5 semitones. Any three gaps that fill an octave build one too.

import { flat, longName, named, type Kind, type Pair } from "../family/geometry.ts";
import { byDistance, line, list, shape, tag, voice } from "./honeycomb.ts";
import { COLOUR, NOTE, button, choice, drag, mod, noteColour, readout, row, sheet, sound, type Piece } from "./kit.ts";

export type Gaps = [number, number, number];
/** Every way to fill an octave with three gaps, smallest first: exactly 12. */
export const CHOICES: Gaps[] = [1, 2, 3, 4].flatMap((a) => [1, 2, 3, 4, 5].filter((b) => b >= a && 12 - a - b >= b).map((b): Gaps => [a, b, 12 - a - b]));

/** One way along the net adds the first gap, the other adds the first two. */
export const noteAt = ([a, b]: Gaps, [i, j]: Pair, start = 0) => mod(start + a * i + (a + b) * j, 12);
export interface Triangle { at: Pair; up: boolean }
export const corners = ({ at: [i, j], up }: Triangle): Pair[] => (up ? [[i, j], [i + 1, j], [i, j + 1]] : [[i + 1, j], [i + 1, j + 1], [i, j + 1]]);
/** The triangle on the other side of the edge facing corner k. */
export function across(t: Triangle, k: number): Triangle {
  const [i, j] = t.at;
  return t.up ? { up: false, at: [[i, j], [i - 1, j], [i, j - 1]][k] as Pair } : { up: true, at: [[i, j + 1], [i, j], [i + 1, j]][k] as Pair };
}

const sorted = (notes: number[]) => [...notes].sort((a, b) => a - b);
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
export interface Closed { notes: number; edges: number; triangles: number; parts: number; perEdge: number[]; rims: number; sets: number[][] }
/** Rolls the net up by gluing together everything made of the same notes, and counts what is left. */
export function closes(gaps: Gaps): Closed {
  const [a, b] = gaps, sets = new Map<string, number[]>(), edges = new Map<string, number>();
  for (let n = 0; n < 12; n++) for (const set of [[n, n + a, n + a + b], [n, n + b, n + a + b]]) { const s = sorted(set.map((x) => mod(x, 12))); sets.set(s.join(), s); }
  for (const [x, y, z] of sets.values()) for (const e of [[x, y], [y, z], [x, z]]) edges.set(e.join(), (edges.get(e.join()) ?? 0) + 1);
  // Edges with a triangle on one side only are the rim; count the loops they make.
  const parent = Array.from({ length: 12 }, (_, i) => i), root = (n: number): number => (parent[n] === n ? n : root(parent[n]));
  const rim = [...edges].filter(([, n]) => n === 1).map(([e]) => e.split(",").map(Number));
  for (const [x, y] of rim) parent[root(x)] = root(y);
  return { notes: 12, edges: edges.size, triangles: sets.size, parts: gcd(12, gcd(a, b)), perEdge: [...new Set(edges.values())].sort(), rims: new Set(rim.flat().map(root)).size, sets: [...sets.values()] };
}
/** The same in plain words, from the counts alone. */
export function inWords(c: Closed) {
  const { parts, perEdge, rims } = c, each = c.triangles / parts, many = parts > 1;
  if (each === 1) return `Nothing joins up: it falls apart into ${parts} separate triangles.`;
  if (perEdge.includes(4)) return `This is not a smooth surface. Every line across half an octave has 4 triangles meeting at it, like pages at the spine of a book. ${many ? `It is ${parts} separate rings, each` : "The whole is a ring"} of ${each / 4} small pyramids, joined edge to edge.`;
  if (rims) return `It rolls up into ${many ? `${parts} separate bands` : "one band"}, open like a napkin ring, with ${many ? "two rims each" : "two rims"}.`;
  if (each === 4) return `It folds up into ${parts} separate pyramids with four three-sided faces each.`;
  return "Two triangles meet at every line and nothing is left open: it closes into a donut (a torus).";
}
/** Where the flat drawing misleads. */
export function warning(gaps: Gaps, parts: number) {
  const out: string[] = [];
  if (gaps[0] === gaps[2]) out.push("All three gaps are equal, so the flat drawing shows the same chord many times over.");
  else if (gaps[0] === gaps[1] || gaps[1] === gaps[2]) out.push("Two gaps are equal, so a chord and its mirror image are the same, and the flat drawing shows each chord twice.");
  if (gaps.includes(6)) out.push("One gap is 6, half the octave, so it is the same step up or down, and the flat drawing splits those lines into separate copies.");
  if (parts > 1) out.push(`Only 1 of ${parts} separate pieces fits on one drawing.`);
  return out.join(" ");
}

const PLAIN_KINDS: [string, (r: number) => string][] = [
  ...(["maj", "min", "aug"] as Kind[]).map((k): [string, (r: number) => string] => [gapsOf(named(0, k).notes), (r) => longName(named(r, k))]),
  [gapsOf([0, 3, 6]), (r) => `${NOTE[r]} diminished`],
  [gapsOf([0, 2, 7]), (r) => `${NOTE[r]}sus2, the same notes as ${NOTE[mod(r + 7, 12)]}sus4`],
];
function gapsOf(notes: number[]) { return notes.map((n, i) => mod(notes[(i + 1) % 3] - n, 12)).join(); }
/** A chord's everyday name, or nothing if it has none. */
export function called(notes: number[]) {
  for (const root of notes) {
    const ordered = [...notes].sort((a, b) => mod(a - root, 12) - mod(b - root, 12)), kind = PLAIN_KINDS.find(([gaps]) => gaps === gapsOf(ordered));
    if (kind) return kind[1](root);
  }
}
/** What each choice sounds like, in the order of CHOICES. */
export const ABOUT = [
  "three neighbouring notes, a tight cluster", "a semitone and a whole tone, side by side", "a semitone next to a minor third", "part of a major seventh chord",
  "a semitone with a tritone, very tense", "three notes a whole tone apart", "part of a minor seventh chord", "part of a seventh chord such as C7, or of its darker cousin Cm7b5",
  "suspended chords", "diminished chords", "major and minor chords", "augmented chords",
];

export const nets: Piece = {
  id: "nets",
  title: "Twelve nets from three notes",
  see: "Choose the gaps in a three-note chord, counted in semitones. Every dot is a note, every shaded triangle is that chord, and every plain triangle is its mirror image, with the gaps in the other order.",
  tryThis: "Start with 3-4-5, the usual net of major and minor chords. Then try 2-5-5 for sus chords and 1-4-7 for a jazzier colour, and step across the lines to hear two notes stay while one moves.",
  why: "The famous map of major and minor chords is one of a family. There are exactly 12 ways to fill an octave with three gaps, and each lays out its own net, where one step across a line keeps two notes. Some close into a donut, others into bands or small pyramids.",
  limits: "The flat drawing is only honest while all three gaps are different and none is 6. Otherwise it repeats chords or splits pieces that belong together, and a note under the drawing says so. Nearness here means shared notes; it does not promise that two chords sound good together.",
  who: "Michael Catanzaro worked out what every such net closes into (2011), building on Richard Cohn's work from 1997.",
  links: [["Catanzaro 2011", "https://arxiv.org/abs/1612.03519"]],
  mount(box) {
    let gaps: Gaps = [3, 4, 5], start = 0, chosen: Triangle = { at: [0, 0], up: true }, scale = 90, middleX = 0, middleY = 0;
    const cells: Pair[] = [], all: Triangle[] = [];
    for (let i = -12; i <= 12; i++) for (let j = -7; j <= 7; j++) { cells.push([i, j]); all.push({ at: [i, j], up: true }, { at: [i, j], up: false }); }
    const pc = (p: Pair) => noteAt(gaps, p, start), notesOf = (t: Triangle) => corners(t).map(pc);
    const xy = (p: Pair): Pair => { const [x, y] = flat(p); return [middleX + (x - 0.5) * scale, middleY - (y - 0.3) * scale]; };
    const centre = (t: Triangle) => { const ps = corners(t).map(xy); return [0, 1].map((k) => (ps[0][k] + ps[1][k] + ps[2][k]) / 3) as Pair; };
    const onSheet = ([x, y]: Pair, edge: number) => x > edge && x < 2 * middleX - edge && y > edge && y < 2 * middleY - edge;
    const key = (t: Triangle) => sorted(notesOf(t)).join();

    const board = sheet(box, "A net of triangles with a note at every corner", innerWidth < 720 ? 1 : 0.72, (c, w, h) => {
      scale = Math.max(70, w / 7.5);
      [middleX, middleY] = [w / 2, h / 2];
      const tone = COLOUR.dark ? "rgb(255 255 255 / .08)" : "rgb(0 0 0 / .055)", own = key(chosen), lit = notesOf(chosen);
      for (const t of all) {
        if (!onSheet(centre(t), -scale)) continue;
        const ps = corners(t).map(xy), here = t.up === chosen.up && t.at.join() === chosen.at.join();
        if (t.up) shape(c, ps, tone);
        if (key(t) === own) shape(c, ps, noteColour(notesOf(t)[0], here ? 0.45 : 0.16));
        if (t.up) for (let k = 0; k < 3; k++) line(c, ps[k], ps[(k + 1) % 3], COLOUR.line, 1.5);
      }
      const ps = corners(chosen).map(xy);
      ps.forEach((p, k) => line(c, p, ps[(k + 1) % 3], COLOUR.ink, 3));
      for (const p of cells) if (onSheet(xy(p), 17)) tag(c, ...xy(p), NOTE[pc(p)], pc(p), corners(chosen).some((q) => q.join() === p.join()) ? 3 : lit.includes(pc(p)) ? 1 : 0, true);
    });
    drag(board.canvas, (x, y, first) => { if (first) choose(byDistance(all, centre, [x, y])); });

    choice(row(box), "Gaps", CHOICES.map((g) => g.join("-")), CHOICES.findIndex((g) => g[0] === 3 && g[1] === 4), (i) => {
      gaps = CHOICES[i];
      start = 0;
      choose({ at: [0, 0], up: true });
    });
    const steps = row(box);
    const buttons = [0, 1, 2].map((k) => button(steps, "", () => choose(across(chosen, k))));
    button(steps, "Hear it again", () => play());
    const other = button(steps, "Show the next piece", () => { start = mod(start + 1, closes(gaps).parts); choose({ at: [0, 0], up: true }); });
    const says = readout(box), shapeSays = readout(box);

    function choose(t: Triangle, aloud = true) {
      // Walked off the edge: carry on from the copy nearest the middle. It is the same chord, facing the same way.
      chosen = middleX && !onSheet(centre(t), 30) ? byDistance(all.filter((q) => q.up === t.up && key(q) === key(t)), centre, [middleX, middleY]) : t;
      const c = closes(gaps), notes = notesOf(chosen), names = notes.map((n) => NOTE[n]), name = called(notes), about = ABOUT[CHOICES.findIndex((g) => g.join() === gaps.join())];
      buttons.forEach((b, k) => { b.textContent = `Keep ${list(names.filter((_, i) => i !== k))}`; });
      other.hidden = c.parts === 1;
      says(`${list(names)}${name ? `: ${name}` : ""}. The ${gaps.join("-")} net is made of ${about}.`);
      shapeSays(`Rolled up, it has ${c.notes} notes, ${c.edges} lines and ${c.triangles} triangles. ${inWords(c)} ${warning(gaps, c.parts)}`.trim());
      if (aloud) play();
      board.redraw();
    }
    /** The notes one by one, then together. */
    function play() {
      const pitches = voice(notesOf(chosen)).sort((a, b) => a - b);
      pitches.forEach((p, i) => sound([p], { at: i * 0.22, seconds: 0.9, keep: i > 0 }));
      sound(pitches, { at: 0.75, seconds: 2, keep: true });
    }
    choose(chosen, false);
    return {
      redraw: board.redraw,
      // Only the net of thirds is made of major and minor chords; the others stay as they are.
      chord(root, minor) {
        const wanted = sorted([root, root + (minor ? 3 : 4), root + 7].map((n) => mod(n, 12))).join(), found = all.filter((t) => key(t) === wanted);
        if (found.length) choose(byDistance(found, centre, centre(chosen)), false);
      },
    };
  },
};
