// The Tonnetz: a map of harmony that closes up into a torus.
//
// Going up the tube climbs in major thirds (three bring you back to the start), going round the
// ring moves in fifths and minor thirds. Every small triangle is then a major or minor chord, and
// chords on triangles that touch share notes. Angles are radians: [round the ring, round the tube].

import { chordQuality, chordRoot, noteName, simplify } from "../analysis.ts";

export type Angles = [ring: number, tube: number];

const DEG = Math.PI / 180;
const THIRD_UP: Angles = [0, 120 * DEG];
const MINOR_THIRD: Angles = [90 * DEG, -90 * DEG];
const FIFTH: Angles = [90 * DEG, 30 * DEG];

/** Major and minor chords: tile = 2 * root, plus 1 for minor. */
export const TILES = 24;

const add = (a: Angles, b: Angles): Angles => [a[0] + b[0], a[1] + b[1]];

export function noteAt(pc: number): Angles {
  const thirds = pc % 3, minorThirds = (3 * pc) % 4;
  return [minorThirds * 90 * DEG, (thirds * 120 - minorThirds * 90) * DEG];
}

/** The three notes of a tile's chord. */
export function tileNotes(tile: number) {
  const root = tile >> 1;
  return [root, (root + (tile & 1 ? 3 : 4)) % 12, (root + 7) % 12];
}

export function tileCorners(tile: number): Angles[] {
  const root = noteAt(tile >> 1);
  return [root, add(root, tile & 1 ? MINOR_THIRD : THIRD_UP), add(root, FIFTH)];
}

export function tileCentre(tile: number): Angles {
  const [a, b, c] = tileCorners(tile);
  return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
}

/** The 36 lines between notes a third or a fifth apart. */
export const EDGES = Array.from({ length: 12 }, (_, pc) => [
  { from: pc, to: (pc + 4) % 12, at: noteAt(pc), by: THIRD_UP },
  { from: pc, to: (pc + 3) % 12, at: noteAt(pc), by: MINOR_THIRD },
  { from: pc, to: (pc + 7) % 12, at: noteAt(pc), by: FIFTH },
]).flat();

/** Which tile a model class belongs to, or -1 for "no chord". */
export function tileOf(chord: number) {
  const plain = simplify(chord);
  return plain < 0 || plain >= 168 ? -1 : chordRoot(plain) * 2 + (chordQuality(plain) === 0 ? 1 : 0);
}

/** An angle brought into -half turn .. +half turn. */
export const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** A tile's name in full. A bare letter is only ever a note, so a chord always says which kind it is. */
export const tileName = (tile: number, flats = false) => `${noteName(tile >> 1, flats)} ${tile & 1 ? "minor" : "major"}`;

/** The same for any chord name: "D" becomes "D major" and "Dm" "D minor"; "Dm7" already can't be mistaken for a note. */
export const fullName = (name: string) => name.replace(/^([A-G][#b]?)(m?)$/, (_, root, minor) => `${root} ${minor ? "minor" : "major"}`);

export interface Neighbour { tile: number; kept: number[]; from: number; to: number; /** Semitones the one moving note moves: up is positive. */ by: number }
/** The tiles across a tile's three edges: each keeps two notes and moves the third. */
export function neighbours(tile: number): Neighbour[] {
  const mine = tileNotes(tile);
  return Array.from({ length: TILES }, (_, t) => t).flatMap((t) => {
    const theirs = tileNotes(t), kept = mine.filter((n) => theirs.includes(n));
    if (kept.length !== 2) return [];
    const from = mine.find((n) => !kept.includes(n))!, to = theirs.find((n) => !kept.includes(n))!;
    return [{ tile: t, kept, from, to, by: ((to - from + 18) % 12) - 6 }];
  });
}

/** The six tiles that touch a note, in the order you meet them going round its ball. */
export function tilesAround(pc: number) {
  const round = [pc * 2];
  while (round.length < 6) {
    const next = neighbours(round[round.length - 1]).filter((n) => n.kept.includes(pc) && !round.includes(n.tile));
    round.push(next[next.length - 1].tile);
  }
  return round;
}

/** The other tiles whose three notes are all among the notes sounding: C, E, G, B holds C major, and E minor too. */
export const tilesInside = (tones: readonly number[], main = -1) =>
  Array.from({ length: TILES }, (_, t) => t).filter((t) => t !== main && tileNotes(t).every((n) => tones.includes(n)));

/** What a tile, ball or line is lit up for. Anything raised without being one of these is only a guess. */
export const GUESS = 0, MAIN = 1, SECOND = 2;
export interface Lights { kinds: number[]; notes: number[]; links: number[]; /** The main tile stands in for a chord, such as Dsus4, that doesn't play all three of its notes. */ standIn: boolean }

/** Which tiles, balls and lines belong to the main chord, and which only to what its extra notes add. */
export function lights(main: number, tones: readonly number[]): Lights {
  const core = main < 0 ? [] : tileNotes(main);
  const inside = tilesInside(tones, main);
  // Loose notes that belong to no chord are simply what is playing.
  const loose = main < 0 && !inside.length;
  const kind = (pc: number) => (!tones.includes(pc) ? GUESS : loose || core.includes(pc) ? MAIN : SECOND);
  return {
    kinds: Array.from({ length: TILES }, (_, t) => (t === main ? MAIN : inside.includes(t) ? SECOND : GUESS)),
    notes: Array.from({ length: 12 }, (_, pc) => kind(pc)),
    links: EDGES.map(({ from, to }) => (kind(from) && kind(to) ? Math.max(kind(from), kind(to)) : GUESS)),
    standIn: main >= 0 && !core.every((n) => tones.includes(n)),
  };
}
