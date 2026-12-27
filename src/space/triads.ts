// The space of three-note chords (Tymoczko 2006): every chord has one place, and distance is how far its notes move.
// Only its middle is used here, where all the chords with everyday names are.

import { CLASSES, chordTones, noteName } from "../analysis.ts";
import { TAU, laziest, mod, ringSpot, spot, type V3 } from "../family/geometry.ts";

const SHAPES = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], sus4: [0, 5, 7] } as const;
export type TriadKind = keyof typeof SHAPES;
export interface Place { root: number; kind: TriadKind; notes: number[]; at: V3; /** Direction round the ring, in radians. */ angle: number }

/** World units for one semitone of unevenness. The ring itself has radius 1. */
export const SCALE = 0.13;
export const spotAt = (notes: number[]): V3 => ringSpot(spot(notes), SCALE);

/** 12 major, 12 minor, 12 diminished, 4 augmented and 12 suspended chords. A sus2 is a sus4 seen from another root. */
export const PLACES: Place[] = (Object.keys(SHAPES) as TriadKind[]).flatMap((kind) =>
  Array.from({ length: kind === "aug" ? 4 : 12 }, (_, root) => {
    const notes = SHAPES[kind].map((x) => (x + root) % 12);
    return { root, kind, notes, at: spotAt(notes), angle: (TAU * spot(notes).sum) / 12 };
  }));
const idOf = (notes: readonly number[]) => [...notes].sort((a, b) => a - b).join();
const FIND = new Map(PLACES.map((p, i) => [idOf(p.notes), i]));

/** The three-note chord that carries a chord's name: for Cmaj7 that is C, E, G. -1 if there is none, as for a power chord. */
export function placeOf(root: number, tones: readonly number[]) {
  for (const shape of [SHAPES.maj, SHAPES.min, SHAPES.dim, SHAPES.aug, SHAPES.sus4, [0, 2, 7]]) {
    const notes = shape.map((x) => (x + root) % 12);
    if (notes.every((n) => tones.includes(n))) return FIND.get(idOf(notes))!;
  }
  return -1;
}
export const placeOfClass = (chord: number) => { const tones = chordTones(chord); return tones.length ? placeOf(tones[0], tones) : -1; };

/** The other named three-note chords among the notes sounding: G7 holds G major, and B diminished too. */
export const placesInside = (tones: readonly number[], main = -1) =>
  PLACES.flatMap((p, i) => (i !== main && p.notes.every((n) => tones.includes(n)) ? [i] : []));

const WITHIN = Array.from({ length: CLASSES }, (_, k) => placesInside(chordTones(k)));
/** For each place, how sure the model is that all three of its notes are sounding, whichever chord they are part of. */
export function toPlaces(probs: ArrayLike<number>) {
  const out = new Float32Array(PLACES.length);
  for (let k = 0; k < CLASSES; k++) for (const p of WITHIN[k]) out[p] += probs[k];
  return out.map((x) => Math.min(1, x));
}

const LONG: Record<TriadKind, string> = { maj: " major", min: " minor", dim: " diminished", aug: " augmented", sus4: "sus4" };
const SHORT: Record<TriadKind, string> = { maj: "maj", min: "m", dim: "dim", aug: "aug", sus4: "sus4" };
/** Diminished chords on C#, F# and G# are written that way even among flats. */
const rootName = ({ root, kind }: Place, flats: boolean) => noteName(root, flats && !(kind === "dim" && [1, 6, 8].includes(root)));
export const placeName = (p: number, flats = false) => rootName(PLACES[p], flats) + LONG[PLACES[p].kind];
export const shortName = (p: number, flats = false) => rootName(PLACES[p], flats) + SHORT[PLACES[p].kind];

export interface Voice { from: number; to: number; by: number }
/** The least the three notes can move to turn one chord into the other. */
export function movement(from: number, to: number): { voices: Voice[]; total: number } {
  const { moves, total } = laziest(PLACES[from].notes, PLACES[to].notes);
  return { total, voices: PLACES[from].notes.map((n, i) => ({ from: n, to: mod(n + moves[i], 12), by: moves[i] })) };
}
/** The straight line between two chords. It is as long as the notes' movement. */
export function pathBetween(from: number, to: number, pieces = 24): V3[] {
  const { notes } = PLACES[from], { voices } = movement(from, to);
  return Array.from({ length: pieces + 1 }, (_, i) => spotAt(notes.map((n, k) => n + (voices[k].by * i) / pieces)));
}

/** Every pair of places where one note moves by one semitone. */
export const LINKS = PLACES.flatMap((_, a) => PLACES.flatMap((_, b) => (a < b && movement(a, b).total === 1 ? [[a, b] as const] : [])));

/** The movement in words: "E up 1 to F, G up 1 to Ab, C stays." */
export function describe(from: number, to: number, flats = false) {
  const { voices, total } = movement(from, to), name = (n: number) => noteName(n, flats);
  const moved = voices.filter((v) => v.by).map((v) => `${name(v.from)} ${v.by > 0 ? "up" : "down"} ${Math.abs(v.by)} to ${name(v.to)}`);
  const kept = voices.filter((v) => !v.by).map((v) => name(v.from));
  return { total, words: [...moved, ...(kept.length ? [`${kept.join(" and ")} ${kept.length > 1 ? "stay" : "stays"}`] : [])].join(", ") };
}
