// Short guided tours of the torus. Every tile, note and neighbour is worked out from the map itself, never typed in,
// so a sentence can't claim something the picture doesn't show.

import { noteName } from "../analysis.ts";
import { EDGES, GUESS, MAIN, SECOND, TILES, lights, neighbours, tileName, tileNotes, tilesAround, tilesInside } from "./tonnetz.ts";

export interface Step {
  /** What to call this moment, in large letters. */
  name: string;
  say: string;
  /** The tile wearing the name, or -1. */
  main: number;
  /** How high each tile stands, how brightly each ball and line is lit, and what for. */
  heights: number[];
  kinds: number[];
  notes: number[];
  noteKinds: number[];
  links: number[];
  linkKinds: number[];
  /** What sounds, as MIDI note numbers. */
  pitches: number[];
  seconds: number;
}
export interface Pattern {
  id: string;
  title: string;
  about: string;
  steps: Step[];
  /** Spell with flats, where that is how the chords are written. */
  flats?: boolean;
  /** Where to stand for the whole pattern; otherwise the view follows the chords. */
  stand?: { ring: number; tilt: number };
  /** Tiles that should all be in sight throughout. */
  keep?: number[];
  /** Draw the dotted trail between chords. */
  trail?: boolean;
}

const C = 0, G = 7, A = 9;
const major = (pc: number) => (((pc % 12) + 12) % 12) * 2, minor = (pc: number) => major(pc) + 1;
export const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);
const semitones = (n: number) => ["no semitones", "one semitone", "two semitones"][Math.abs(n)] + (n < 0 ? " down" : " up");

/** A chord stacked up from its root, and the same with every note where it is nearest the middle of the neck, so shared notes stay put. */
export const stacked = (tones: readonly number[]) => tones.map((pc) => 48 + tones[0] + ((pc - tones[0] + 12) % 12));
export const settled = (tones: readonly number[]) => tones.map((pc) => 55 + ((pc - G + 12) % 12));
/** With its root in the bass too. */
export const full = (tones: readonly number[]) => [40 + ((tones[0] - 4 + 12) % 12), ...settled(tones)];

const zeros = (n: number) => new Array<number>(n).fill(0);
const edgeOf = (a: number, b: number) => EDGES.findIndex((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));

type Look = Pick<Step, "main" | "heights" | "kinds" | "notes" | "noteKinds" | "links" | "linkKinds">;
/** One chord, lit exactly as it is when a song plays it. */
function chord(main: number, tones: readonly number[] = tileNotes(main)): Look {
  const { kinds, notes, links } = lights(main, tones);
  const on = (k: number) => (k ? 1 : 0);
  return { main, kinds, heights: kinds.map(on), noteKinds: notes, notes: notes.map(on), linkKinds: links, links: links.map(on) };
}
/** Several chords at once, all equal. */
function patch(tiles: number[]): Look {
  const tones = tiles.flatMap(tileNotes);
  const kinds = zeros(TILES).map((_, t) => (tiles.includes(t) ? MAIN : GUESS));
  const noteKinds = zeros(12).map((_, pc) => (tones.includes(pc) ? MAIN : GUESS));
  const linkKinds = EDGES.map(({ from, to }) => (tiles.some((t) => [from, to].every((n) => tileNotes(t).includes(n))) ? MAIN : GUESS));
  return { main: -1, kinds, heights: kinds.map((k) => k * 0.55), noteKinds, notes: noteKinds, linkKinds, links: linkKinds };
}
/** A walk from note to note: where it has been stays dimly lit, the latest step is bright. */
function walk(path: number[]): Look {
  const notes = zeros(12), links = zeros(EDGES.length);
  path.forEach((pc, i) => {
    notes[pc] = i === path.length - 1 ? 1 : Math.max(0.35, notes[pc]);
    if (i) links[edgeOf(path[i - 1], pc)] = i === path.length - 1 ? 1 : 0.5;
  });
  return { main: -1, heights: zeros(TILES), kinds: zeros(TILES), notes, noteKinds: notes.map((x) => (x ? MAIN : GUESS)), links, linkKinds: links.map((x) => (x ? MAIN : GUESS)) };
}
/** Leaves earlier tiles standing a little, so the shape they make is still there at the end. */
const after = (look: Look, before: number[]): Look => ({ ...look, heights: look.heights.map((h, t) => Math.max(h, before.includes(t) ? 0.3 : 0)) });

function oneNote(pc: number): Pattern {
  const round = tilesAround(pc);
  const place = ["lowest", "middle", "top"];
  return {
    id: "note", title: "One note, six chords", flats: true, keep: round,
    about: "Every ball is touched by six tiles, because every note is part of six major and minor chords.",
    steps: [
      { ...walk([pc]), name: noteName(pc), say: `This ball is the note ${noteName(pc)}. Which chords need it?`, pitches: [60 + pc], seconds: 2.2 },
      ...round.map((t, i): Step => ({
        ...after(chord(t), round.slice(0, i)), name: tileName(t, true), pitches: stacked(tileNotes(t)), seconds: 1.8,
        say: `${tileName(t, true)} is ${list(tileNotes(t).map((n) => noteName(n, true)))}. ${noteName(pc)} is its ${place[tileNotes(t).indexOf(pc)]} note.`,
      })),
      { ...patch(round), name: `All six`, say: `Six chords, one shared note. Swap any of them for another and ${noteName(pc)} can keep ringing.`, pitches: [60 + pc], seconds: 3 },
    ],
  };
}

function threeNeighbours(tile: number): Pattern {
  const home = tileName(tile, true), next = neighbours(tile);
  const start = (say: string): Step => ({ ...chord(tile), name: home, say, pitches: settled(tileNotes(tile)), seconds: 2 });
  return {
    id: "neighbours", title: "Change one note", flats: true, keep: [tile, ...next.map((n) => n.tile)],
    about: "A tile has three edges. Cross one and two notes stay while a single note moves, so the change sounds smooth.",
    steps: [
      start(`${home} is ${list(tileNotes(tile).map((n) => noteName(n, true)))}.`),
      ...next.flatMap((n, i): Step[] => {
        const look = chord(n.tile);
        look.noteKinds = look.noteKinds.map((k, pc) => (pc === n.to ? SECOND : k));
        const name = tileName(n.tile, true);
        return [
          { ...look, name, pitches: settled(tileNotes(n.tile)), seconds: 2.8, say: `Keep ${list(n.kept.map((k) => noteName(k, true)))}, move ${noteName(n.from, true)} ${semitones(n.by)} to ${noteName(n.to, true)} (blue): ${name}.` },
          ...(i < next.length - 1 ? [start(`Back to ${home}.`)] : []),
        ];
      }),
      { ...patch(next.map((n) => n.tile)), name: "Three neighbours", say: `${list(next.map((n) => tileName(n.tile, true)))} are the only major or minor chords that share two notes with ${home}. Every tile has exactly three such neighbours.`, pitches: settled(tileNotes(tile)), seconds: 3 },
    ],
  };
}

const lap = (start: number, by: number) => Array.from({ length: 12 / gcd(12, by) + 1 }, (_, i) => (start + i * by) % 12);
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

function fifths(): Pattern {
  const path = lap(C, 7);
  let midi = 60;
  return {
    id: "fifths", title: "Round the ring in fifths", stand: { ring: -0.35, tilt: 1.02 },
    about: "A fifth is seven semitones up. Walk in fifths and you meet all 12 notes, going three times round the ring, before you are home.",
    steps: path.map((pc, i): Step => {
      // Up a fifth each time, dropping an octave whenever it would climb out of reach.
      if (i) midi += midi + 7 > 72 ? -5 : 7;
      const home = i === path.length - 1;
      return {
        ...walk(path.slice(0, i + 1)), name: noteName(pc), pitches: [midi], seconds: home ? 3 : i ? 0.95 : 1.6,
        say: !i ? `Start on ${noteName(pc)}. Notes that would climb too high are played an octave lower.` : home ? `Home on ${noteName(pc)} after ${i} fifths, with every note met once.` : `Seven semitones up from ${noteName(path[i - 1])} is ${noteName(pc)}.`,
      };
    }),
  };
}

function thirds(by: 3 | 4): Pattern {
  const flats = by === 3, path = lap(C, by), n = path.length - 1, names = path.slice(0, n).map((pc) => noteName(pc, flats));
  const all = walk(path), sound = path.slice(0, n).map((_, i) => 60 + i * by);
  return {
    id: by === 4 ? "major-thirds" : "minor-thirds", title: by === 4 ? "Round the tube in 3 steps" : "Round the ring in 4 steps", flats,
    // Three major thirds make one hoop of the tube, clearest from the side; four minor thirds go once round the ring.
    stand: by === 4 ? { ring: -1.15, tilt: 0.42 } : { ring: -0.35, tilt: 1.02 },
    about: by === 4 ? "A major third is four semitones up. Three of them go once round the tube and land where they began."
      : "A minor third is three semitones up. Four of them go once round the ring and land where they began.",
    steps: [
      ...path.map((pc, i): Step => ({
        ...walk(path.slice(0, i + 1)), name: noteName(pc, flats), pitches: [60 + i * by], seconds: 1.5,
        say: !i ? `Start on ${names[0]}.` : i === n ? `${by === 4 ? "Four" : "Three"} more and you are home on ${names[0]}, an octave higher.` : `${by === 4 ? "Four" : "Three"} semitones up is ${noteName(pc, flats)}.`,
      })),
      {
        ...all, notes: all.notes.map((x) => (x ? 1 : 0)), links: all.links.map((x) => (x ? 1 : 0)), name: `${names[0]}${by === 4 ? "aug" : "dim7"}`, pitches: sound, seconds: 3.5,
        say: `Play ${list(names)} together and you get ${names[0]} ${by === 4 ? "augmented" : "diminished 7th"}. It is a ${by === 4 ? "hoop" : "circle"}, not a tile, and any of its notes could be the root.`,
      },
    ],
  };
}

/** The major and minor chords of a major key, in the order they lie side by side. */
export const keyPatch = (key: number) => [minor(key + 2), major(key + 5), minor(key + 9), major(key), minor(key + 4), major(key + 7)];

function oneKey(key: number): Pattern {
  const strip = keyPatch(key), name = noteName(key);
  return {
    id: "key", title: `The chords of ${name} major`, keep: strip,
    about: `Six of the seven chords built from the ${name} major scale are major or minor, and they lie side by side.`,
    steps: [
      ...strip.map((t, i): Step => {
        const shared = i ? tileNotes(t).filter((n) => tileNotes(strip[i - 1]).includes(n)) : [];
        return {
          ...after(chord(t), strip.slice(0, i)), name: tileName(t), pitches: full(tileNotes(t)), seconds: 1.9,
          say: i ? `${tileName(t)} shares ${list(shared.map((n) => noteName(n)))} with ${tileName(strip[i - 1])}.` : `Start at one end of the patch, with ${tileName(t)}.`,
        };
      }),
      { ...patch(strip), name: `Key of ${name} major`, say: `One patch, seven notes: ${list([0, 2, 4, 5, 7, 9, 11].map((n) => noteName(key + n)))}. The seventh chord, ${noteName(key + 11)} diminished, is neither major nor minor, so it has no tile.`, pitches: full(tileNotes(major(key))), seconds: 4 },
    ],
  };
}

const ORDINAL = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th"];
const SCALE = [0, 0, 2, 4, 5, 7, 9, 11];

function fourChords(key: number): Pattern {
  const degrees = [1, 5, 6, 4], tiles = degrees.map((d) => (d === 6 ? minor : major)(key + SCALE[d]));
  return {
    id: "pop", title: "The four-chord song", keep: tiles, trail: true,
    about: `Number the notes of the ${noteName(key)} major scale 1 to 7. Chords on 1, 5, 6 and 4 (written I, V, vi, IV) carry countless pop songs.`,
    steps: [...tiles, tiles[0]].map((t, i): Step => {
      const last = i === tiles.length, d = degrees[i % degrees.length];
      return {
        ...chord(t), name: tileName(t), pitches: full(tileNotes(t)), seconds: last ? 3.5 : 2,
        say: last ? "And round again. The dotted trail shows the loop never leaves one small patch of tiles." : `${tileName(t)}, built on the ${ORDINAL[d]} note of the scale.`,
      };
    }),
  };
}

function twoFiveOne(key: number): Pattern {
  const parts = [{ d: 2, tile: minor(key + 2), extra: 10, end: "m7" }, { d: 5, tile: major(key + 7), extra: 10, end: "7" }, { d: 1, tile: major(key), extra: 11, end: "maj7" }];
  return {
    id: "jazz", title: "The jazz ending: 2, 5, 1", keep: parts.map((p) => p.tile), trail: true,
    about: "Chords on the 2nd, 5th and 1st notes of the scale (written ii, V, I). Each root drops a fifth, so the music rolls one way round the ring.",
    steps: parts.map(({ d, tile, extra, end }, i): Step => {
      const root = tile >> 1, tones = [...tileNotes(tile), (root + extra) % 12], name = noteName(root) + end, inside = tilesInside(tones, tile);
      return {
        ...chord(tile, tones), name, pitches: full(tones), seconds: i === 2 ? 3.5 : 2.4,
        say: `${name}, on the ${ORDINAL[d]} note. ${i ? `Its root ${noteName(root)} is a fifth below ${noteName(parts[i - 1].tile >> 1)}.` : `It is ${tileName(tile)} with ${tileName(inside[0])} inside.`}`,
      };
    }),
  };
}

function sevenths(): Pattern {
  const show = (tile: number, extra: number, end: string): Step[] => {
    const root = tile >> 1, seventh = (root + extra) % 12, tones = [...tileNotes(tile), seventh], name = noteName(root) + end;
    const [hidden] = tilesInside(tones, tile), look = chord(tile, tones), add = noteName(seventh);
    return [
      { ...chord(tile), name: tileName(tile), pitches: full(tileNotes(tile)), seconds: 1.8, say: `Start with ${tileName(tile)}.` },
      { ...look, name, pitches: full(tones), seconds: 3.4, say: hidden === undefined
        ? `Add ${add} for ${name}. No second major or minor chord appears: ${add} is just an extra note.`
        : `Add ${add} for ${name}. Now ${list(tileNotes(hidden).map((n) => noteName(n)))} are all sounding, and that is ${tileName(hidden)}.` },
    ];
  };
  return {
    id: "sevenths", title: "Chords hiding in 7ths", keep: [major(C), minor(4), minor(A), major(G)],
    about: "A 7th chord is a three-note chord with one more note on top. Sometimes that extra note finishes a second chord.",
    steps: [...show(major(C), 11, "maj7"), ...show(minor(A), 10, "m7"), ...show(major(G), 10, "7")],
  };
}

/** Every sentence stays long enough to be read. */
export const unhurried = <P extends { steps: { say: string; seconds: number }[] }>(p: P): P => ({ ...p, steps: p.steps.map((s) => ({ ...s, seconds: Math.max(s.seconds, 0.9 + 0.27 * s.say.split(" ").length) })) });

export const PATTERNS: Pattern[] = [
  ...[oneNote(C), threeNeighbours(major(C)), oneKey(C), fourChords(C), twoFiveOne(C), sevenths()].map(unhurried),
  fifths(), thirds(4), thirds(3),
];
