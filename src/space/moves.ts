// The same tours as patterns.ts, told in the space of note movement. Each has the same steps as its twin on the donut, so
// you can change view halfway. Every distance is worked out from the space itself, never typed in.

import { noteName } from "../analysis.ts";
import { mod } from "../family/geometry.ts";
import { full, keyPatch, list, settled, stacked, unhurried } from "./patterns.ts";
import { neighbours, tileNotes, tilesAround } from "./tonnetz.ts";
import { LINKS, PLACES, describe, movement, placeName, placeOf, placesInside } from "./triads.ts";

export interface MoveStep {
  name: string;
  say: string;
  /** The place wearing the name, or -1, other chords inside it, and places lit as a group. */
  main: number;
  inside: number[];
  group: number[];
  /** How strongly each place stands out: those already visited stay faintly marked. */
  levels: number[];
  /** Whether it has more notes than its place holds. */
  partial: boolean;
  /** Places visited so far, ending here. */
  trail: number[];
  pitches: number[];
  seconds: number;
}
export interface MovePattern { id: string; title: string; about: string; steps: MoveStep[]; flats?: boolean; /** The side of the ring to look at throughout, in radians. */ stand: number }

type Draft = Pick<MoveStep, "name" | "say" | "pitches" | "seconds"> & { at?: number; group?: number[]; tones?: readonly number[] };

const C = 0, G = 7, A = 9;
const maj = (root: number) => placeOf(mod(root, 12), [0, 4, 7].map((x) => mod(root + x, 12)));
const min = (root: number) => placeOf(mod(root, 12), [0, 3, 7].map((x) => mod(root + x, 12)));
const ofTile = (tile: number) => placeOf(tile >> 1, tileNotes(tile));
const semis = (n: number) => `${n} semitone${n === 1 ? "" : "s"}`;
const move = (from: number, to: number, flats = false) => { const { total, words } = describe(from, to, flats); return `${words}: ${semis(total)}.`; };
/** What it costs to go through chords in order. */
export const cost = (path: number[]) => path.slice(1).reduce((sum, p, i) => sum + movement(path[i], p).total, 0);
/** Where to stand to see some places at once: near the middle of their side of the ring, turned so that no name hides another. */
function facing(places: number[]) {
  const middle = Math.atan2(places.reduce((s, p) => s + Math.sin(PLACES[p].angle), 0), places.reduce((s, p) => s + Math.cos(PLACES[p].angle), 0));
  let best = middle, most = -Infinity;
  for (let off = -1.3; off <= 1.3; off += 0.05) {
    const [c, s] = [Math.cos(middle + off), Math.sin(-middle - off)];
    const seen = places.map((p) => { const [x, y, z] = PLACES[p].at; return [x * c + z * s, y * 0.75 - (z * c - x * s) * 0.66]; });
    // A name is about 0.42 wide and 0.14 high, measured like the ring, whose radius is 1.
    const gap = Math.min(...seen.flatMap(([x, y], i) => seen.slice(0, i).map(([a, b]) => Math.max(Math.abs(x - a) / 0.42, Math.abs(y - b) / 0.14))));
    const score = Math.min(1.25, gap) - 0.12 * Math.abs(off);
    if (score > most) { most = score; best = middle + off; }
  }
  return best;
}

/** Fills in what follows from the order of the chords: the trail, and the marks left on places already visited. */
function tour(id: string, title: string, about: string, drafts: Draft[], stand: number, flats = false): MovePattern {
  const trail: number[] = [];
  return {
    id, title, about, stand, flats,
    steps: drafts.map(({ at = -1, group = [], tones, ...rest }) => {
      if (at >= 0 && trail.at(-1) !== at) trail.push(at);
      const inside = tones ? placesInside(tones, at) : [];
      return { ...rest, main: at, group, inside, partial: (tones?.length ?? 3) > 3, trail: [...trail], levels: PLACES.map((_, p) => (p === at || group.includes(p) || inside.includes(p) ? 1 : trail.includes(p) ? 0.3 : 0)) };
    }),
  };
}

function oneNote(pc: number) {
  const round = tilesAround(pc).map(ofTile), name = noteName(pc);
  return tour("note", "One note, six chords", "Every note is part of six major and minor chords. They all sit on one side of the ring, because one of their notes never has to move.", [
    { name, say: `These six chords use the note ${name}. How far is it from one to the next?`, group: round, pitches: [60 + pc], seconds: 2.2 },
    ...round.map((at, i): Draft => ({ at, name: placeName(at, true), pitches: stacked(PLACES[at].notes), seconds: 1.8, say: i ? move(round[i - 1], at, true) : `Start on ${placeName(at, true)}.` })),
    { name: "All six", say: `${name} stays put all the way round. The whole loop, back to ${placeName(round[0], true)}, moves the other notes only ${semis(cost([...round, round[0]]))}.`, group: round, pitches: [60 + pc], seconds: 3 },
  ], facing(round), true);
}

function threeNeighbours(tile: number) {
  const home = ofTile(tile), next = neighbours(tile).map((n) => ofTile(n.tile)), name = (p: number) => placeName(p, true);
  const near = LINKS.flatMap(([a, b]) => (a === home ? [b] : b === home ? [a] : [])), far = next.filter((p) => !near.includes(p));
  const start = (say: string): Draft => ({ at: home, name: name(home), say, pitches: settled(tileNotes(tile)), seconds: 2 });
  return tour("neighbours", "Move one finger", "On the donut three chords touch each chord, and all look equally close. Here you can see how far the moving note really goes.", [
    start(`${name(home)} is ${list(PLACES[home].notes.map((n) => noteName(n, true)))}.`),
    ...next.flatMap((at, i): Draft[] => [
      { at, name: name(at), pitches: settled(PLACES[at].notes), seconds: 2.8, say: move(home, at, true) },
      ...(i < next.length - 1 ? [start(`Back to ${name(home)}.`)] : []),
    ]),
    { name: "One semitone away", group: near, pitches: settled(tileNotes(tile)), seconds: 3, say: `${list(near.map(name))} are each one semitone from ${name(home)}.${far.length ? ` ${list(far.map(name))} is not among them: its note moves two.` : ""}` },
  ], facing([home, ...near, ...far]), true);
}

function oneKey(key: number) {
  const strip = keyPatch(key).map(ofTile), seventh = placeOf(mod(key + 11, 12), [11, 2, 5].map((x) => mod(key + x, 12))), all = [...strip, seventh], name = noteName(key);
  return tour("key", `The chords of ${name} major`, `Take the chords of ${name} major in thirds, each sharing two notes with the last. They lead right round the ring.`, [
    ...strip.map((at, i): Draft => ({ at, name: placeName(at), pitches: full(PLACES[at].notes), seconds: 1.9, say: i ? move(strip[i - 1], at) : `Start with ${placeName(at)}.` })),
    { name: `Key of ${name} major`, group: all, pitches: full(PLACES[maj(key)].notes), seconds: 4, say: `${placeName(seventh)} has a place here, though it has no tile on the donut. With it the seven chords close a loop, once round the ring, in ${semis(cost([...all, all[0]]))}.` },
  ], facing(all));
}

function fourChords(key: number) {
  const loop = [maj(key), maj(key + 7), min(key + 9), maj(key + 5), maj(key)];
  return tour("pop", "The four-chord song", "The chords I, V, vi and IV carry countless pop songs. The longer the line between two of them, the further the notes travel.", loop.map((at, i): Draft => ({
    at, name: placeName(at), pitches: full(PLACES[at].notes), seconds: i === 4 ? 3.5 : 2,
    say: !i ? `Start on ${placeName(at)}.` : `${move(loop[i - 1], at)}${i === 4 ? ` The whole loop takes ${semis(cost(loop))}.` : ""}`,
  })), facing(loop.slice(0, 4)));
}

function twoFiveOne(key: number) {
  const parts = [{ at: min(key + 2), extra: 10, end: "m7" }, { at: maj(key + 7), extra: 10, end: "7" }, { at: maj(key), extra: 11, end: "maj7" }];
  return tour("jazz", "The jazz ending: 2, 5, 1", "These chords have four notes and this view holds three, so each is drawn at the three that name it. Blue marks the other chord inside.", parts.map(({ at, extra, end }, i): Draft => {
    const { root, notes } = PLACES[at], tones = [...notes, mod(root + extra, 12)], inside = placesInside(tones, at).map((p) => placeName(p)), name = noteName(root) + end;
    return {
      at, tones, name, pitches: full(tones), seconds: i === 2 ? 3.5 : 2.4,
      say: `${name} is drawn at ${placeName(at)}, with ${list(inside)} inside.${i ? ` From ${placeName(parts[i - 1].at)} to ${placeName(at)} is ${semis(movement(parts[i - 1].at, at).total)}.` : ""}`,
    };
  }), facing(parts.map((p) => p.at)));
}

function sevenths() {
  const show = (at: number, extra: number, end: string): Draft[] => {
    const { root, notes } = PLACES[at], tones = [...notes, mod(root + extra, 12)], add = noteName(mod(root + extra, 12)), [hidden] = placesInside(tones, at), way = movement(at, hidden).total;
    return [
      { at, name: placeName(at), pitches: full(notes), seconds: 1.8, say: `Start with ${placeName(at)}.` },
      { at, tones, name: noteName(root) + end, pitches: full(tones), seconds: 3.4, say: `Add ${add} for ${noteName(root) + end}. Now ${list(PLACES[hidden].notes.map((n) => noteName(n)))} are all sounding too, and that is ${placeName(hidden)}, ${semis(way)} away.` },
    ];
  };
  const chords = [maj(C), min(A), maj(G)];
  return tour("sevenths", "Chords hiding in 7ths", "A 7th chord is a three-note chord with one more note on top. Leave out its root and a second chord is left.", [...show(chords[0], 11, "maj7"), ...show(chords[1], 10, "m7"), ...show(chords[2], 10, "7")], facing(chords));
}

/** Major chords a fixed step apart, until they come home. */
const lap = (by: number) => { const out = [maj(C)]; do out.push(maj(PLACES[out[out.length - 1]].root + by)); while (out[out.length - 1] !== out[0]); return out; };

function fifths() {
  const path = lap(7), step = movement(path[0], path[1]).total;
  return tour("fifths", "Round the ring in fifths", "Major chords this time, because a single note has no place here. Each fifth is a quarter turn round the ring, so all 12 take three laps.", path.map((at, i): Draft => ({
    at, name: placeName(at), pitches: settled(PLACES[at].notes), seconds: !i || i === path.length - 1 ? 3 : 1.7,
    say: !i ? `Start on ${placeName(at)}. One note stays at every step.` : i === path.length - 1 ? `Home on ${placeName(at)} after ${i} fifths and three laps.` : `Up a fifth to ${placeName(at)}: ${semis(step)}.`,
  })), PLACES[path[0]].angle);
}

function thirds(by: 3 | 4) {
  const flats = by === 3, path = lap(by), n = path.length - 1, name = (p: number) => placeName(p, flats), step = movement(path[0], path[1]).total;
  const hub = placeOf(C, [0, 4, 8]), round = path.slice(0, n);
  return tour(by === 4 ? "major-thirds" : "minor-thirds", by === 4 ? "Round the column in 3 steps" : "Round the ring in 4 steps", by === 4
    ? "Major chords four frets apart sit at the same point of the ring, on the three sides of the column."
    : "Major chords three frets apart are a quarter turn from each other. Four of them go once round the ring.", [
    ...path.map((at, i): Draft => ({
      at, name: name(at), pitches: settled(PLACES[at].notes), seconds: 2,
      say: !i ? `Start on ${name(at)}.` : i === n ? `${by === 4 ? "Four" : "Three"} more and you are home on ${name(at)}.` : move(path[i - 1], at, flats),
    })),
    by === 4 ? { at: hub, group: round, name: name(hub), pitches: settled(PLACES[hub].notes), seconds: 4, say: `${name(hub)} sits between them, ${semis(movement(hub, path[0]).total)} from each. That makes it a crossroads between distant keys.` }
      : { name: "All four", group: round, pitches: settled(PLACES[path[0]].notes), seconds: 4, say: `${list(round.map(name))}: ${semis(step)} each time, and one lap of the ring.` },
  ], facing(by === 4 ? [...round, hub] : round), flats);
}

export const MOVES: MovePattern[] = [
  ...[oneNote(C), threeNeighbours(C * 2), oneKey(C), fourChords(C), twoFiveOne(C), sevenths()].map(unhurried),
  fifths(), ...[thirds(4), thirds(3)].map(unhurried),
];
