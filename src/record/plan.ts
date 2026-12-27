// What gets recorded, in what order, and how the files are named.

import type { Shape } from "../shapes.ts";
import type { Way } from "./taker.ts";

/** Frets from the low E string to the high E. x = don't play. */
const FRETS: Record<string, string> = {
  C: "x32010", A: "x02220", G: "320003", E: "022100", D: "xx0232", Am: "x02210", Em: "022000", Dm: "xx0231",
  F: "133211", Bm: "x24432", "F#m": "244222",
  A7: "x02020", B7: "x21202", C7: "x32310", D7: "xx0212", E7: "020100", G7: "320001",
  Cmaj7: "x32000", Fmaj7: "xx3210", Am7: "x02010", Dm7: "xx0211", Em7: "020000",
  Dsus2: "xx0230", Dsus4: "xx0233", Asus2: "x02200", Asus4: "x02230", Esus4: "022200", Cadd9: "x32030",
  "D/F#": "200232", "G/B": "x20003", "C/G": "332010", "Am/D": "xx0210",
};
export const CHORDS = Object.keys(FRETS);
export const fretsOf = (chord: string): Shape => [...FRETS[chord]].map((f) => (f === "x" ? -1 : Number(f)));

export interface Item {
  /** Unique, and the start of the file name. */
  id: string;
  way: Way;
  /** One chord, or one per bar. */
  chords: string[];
  bpm?: number;
}
export interface RecordingSet { id: string; name: string; about: string; items: Item[] }

const slug = (chord: string) => chord.toLowerCase().replace("#", "sharp").replace("/", "-over-");
const single = (way: Way) => (chord: string): Item => ({ id: `${way}-${slug(chord)}`, way, chords: [chord] });
const twice = (bpm: number, ...chords: string[]): Item => ({ id: `changes-${chords.map(slug).join("-")}`, way: "changes", chords: [...chords, ...chords], bpm });

export const SETS: RecordingSet[] = [
  { id: "strums", name: "Single strums", about: "32 chords, one strum each. About 4 minutes.", items: CHORDS.map(single("strum")) },
  {
    id: "touch", name: "Picked and soft", about: "8 chords one string at a time, then 8 strummed softly. About 3 minutes.",
    items: [..."C G D Am Em Cmaj7 D7 G/B".split(" ").map(single("picked")), ..."A E Dm F Bm G7 Cadd9 D/F#".split(" ").map(single("soft"))],
  },
  {
    id: "changes", name: "Chord changes", about: "6 short progressions in time with a silent beat. About 4 minutes.",
    items: [
      twice(70, "G", "D", "Em", "C"), twice(80, "C", "Am", "F", "G"), twice(90, "Am", "Dm", "E7", "Am"),
      twice(75, "Cmaj7", "Am7", "Dm7", "G7"), twice(100, "A7", "D7", "E7", "A7"), twice(110, "D", "A", "Bm", "G"),
    ],
  },
];

const two = (n: number) => String(n).padStart(2, "0");
/** File name without its ending: what was played, and when. */
export const baseName = (item: Item, d: Date) =>
  `${item.id}-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;

/** Which items already have a good take, from the names of the saved files: id to file base name. */
export function finished(names: string[]) {
  const all = new Set(names), done = new Map<string, string>();
  for (const name of [...names].sort()) {
    const m = /^((.+)-\d{8}-\d{6})\.json$/.exec(name);
    if (m && all.has(`${m[1]}.wav`) && !all.has(`${m[1]}.replaced.json`)) done.set(m[2], m[1]);
  }
  return done;
}
