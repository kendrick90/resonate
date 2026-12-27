import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NO_CHORD, UNKNOWN, chordName, chordRoot, chordTones, findKey, nameChord, simplify, trackBeats, transpose } from "../src/analysis.ts";
import { SAMPLE_RATE, estimateTuning } from "../src/dsp.ts";
import { shapeFor } from "../src/shapes.ts";

const TUNING = [40, 45, 50, 55, 59, 64];

test("every guitar shape plays exactly its chord, root in the bass", () => {
  for (let c = 0; c < UNKNOWN; c++) {
    const notes = shapeFor(c)!.flatMap((f, s) => (f < 0 ? [] : [(TUNING[s] + f) % 12]));
    assert.equal(notes[0], chordRoot(c), `${chordName(c)} bass`);
    const tones = chordTones(c);
    // Leaving out the 5th of a four-note chord is normal on guitar (open C7 does).
    const fifth = tones.length === 4 ? tones[2] : -1;
    for (const n of notes) assert.ok(tones.includes(n), `${chordName(c)} has a wrong note`);
    for (const n of tones) assert.ok(n === fifth || notes.includes(n), `${chordName(c)} is missing a note`);
    const fretted = shapeFor(c)!.filter((f) => f > 0);
    assert.ok(Math.max(...fretted) - Math.min(...fretted) <= 3, `${chordName(c)} stretch`);
  }
});

test("transposing round-trips and simplifying keeps the root", () => {
  for (let c = 0; c < UNKNOWN; c++) {
    assert.equal(transpose(transpose(c, 5), -5), c);
    assert.equal(chordRoot(simplify(c)), chordRoot(c));
  }
});

test("beat tracking finds the meter, fills gaps and numbers a pickup", () => {
  for (const meter of [3, 4]) {
    const beat = new Float32Array(1500).fill(-5);
    const down = new Float32Array(1500).fill(-5);
    for (let i = 0; i < 48; i++) {
      if (i !== 20) beat[25 + i * 25] = 5; // 120 BPM with one missed beat
      if (i % meter === 1) down[25 + i * 25] = 5;
    }
    const r = trackBeats({ beat, down }, 30);
    assert.equal(r.beatsPerBar, meter);
    assert.ok(Math.abs(r.bpm - 120) < 0.5);
    for (let i = 1; i < r.beats.length; i++) assert.ok(Math.abs(r.beats[i].time - r.beats[i - 1].time - 0.5) < 0.05);
    assert.equal(r.beats.find((b) => Math.abs(b.time - 1) < 0.03)!.pos, 1);
    assert.equal(r.beats.find((b) => Math.abs(b.time - 0.5) < 0.03)!.pos, meter);
  }
});

test("one stray downbeat does not break a bar", () => {
  const beat = new Float32Array(1500).fill(-5);
  const down = new Float32Array(1500).fill(-5);
  for (let i = 0; i < 48; i++) { beat[25 + i * 25] = 5; if (i % 4 === 0) down[25 + i * 25] = 5; }
  down[25 + 22 * 25] = 2;
  const { beats } = trackBeats({ beat, down }, 30);
  for (let i = 1; i < beats.length; i++) assert.equal(beats[i].pos, (beats[i - 1].pos % 4) + 1);
});

test("tuning is measured, and the key fits the chords rather than the longest one", () => {
  for (const cents of [-0.3, 0, 0.2]) {
    const audio = Float32Array.from({ length: SAMPLE_RATE * 4 }, (_, i) =>
      [57, 61, 64].reduce((a, m) => a + Math.sin((2 * Math.PI * 440 * 2 ** ((m + cents - 69) / 12) * i) / SAMPLE_RATE), 0) / 4);
    assert.ok(Math.abs(estimateTuning(audio) - cents) <= 0.051);
  }
  const id = (name: string) => Array.from({ length: UNKNOWN }, (_, c) => c).find((c) => chordName(c) === name)!;
  // One real song, heard by one chord model and then by two, beat by beat. It opens on A and plays A most, but its G rules out A major.
  const heard = [
    "N*46 A*16 Bm*12 Gmaj7*2 A*2 Bm7*4 Gmaj7*1 A*3 Gmaj7*5 A*3 Bm*12 Gmaj7*2 A*2 Bm*4 N*23 A*27 Bm*3 F#m7*5 Gmaj7*3 A*13 Gmaj7*3 A*5 Bm*4 F#m*4 Gmaj7*3 A*5 Bm7*12 D*5 Gmaj7*4 D*4 Gmaj7*2 A*2 Bm7*2 F#m*2 Gmaj7*2 A*2 Bm7*4 Gmaj7*1 B*15 A*32 Gmaj7*1 A*3 Bm7*4 Gmaj7*1 A*3 Bm7*4 Gmaj7*1 N*3 Bm7*1 N*3 Gmaj7*1 A*3 Bm7*4 Gmaj7*1 A*3 Bm7*1 F#m7*3 Gmaj7*1 A*3 Bm*4 N*20",
    "N*46 A*16 Bm7*20 Gmaj7*1 A*3 Bm7*4 Gmaj7*1 A*3 Bm*4 N*8 Gmaj7*2 A*2 Bm7*4 N*23 A*11 Bm7*4 A*12 Bm7*4 A*12 Bm7*8 Gmaj7*3 A*5 Bm7*12 A*4 Bm7*12 D*5 G*4 D*4 Gmaj7*2 A*2 Bm7*2 F#m*2 Gmaj7*2 A*2 Bm7*4 Gmaj7*1 B*15 A*32 Gmaj7*1 A*3 Bm7*4 Gmaj7*1 A*3 Bm7*4 Gmaj7*1 N*3 Bm7*1 N*3 Gmaj7*1 A*3 Bm7*20 N*20",
  ];
  for (const song of heard) {
    const key = findKey(song.split(" ").flatMap((run) => {
      const [name, beats] = run.split("*");
      return new Array<number>(Number(beats)).fill(name === "N" ? NO_CHORD : id(name));
    }));
    assert.ok((key.root === 2 && !key.minor) || (key.root === 11 && key.minor));
  }
  for (const [chords, root, minor] of [["G D Em C G D C C", 7, false], ["Am F C G Am F E7 Am", 9, true], ["E A B7 E A A D D", 9, false], ["C F G C", 0, false], ["Em C G D Em", 4, true]] as const) {
    const k = findKey(chords.split(" ").map(id));
    assert.deepEqual([k.root, k.minor], [root, minor], chords);
  }
  const am = findKey(["Cmaj7", "Am7", "Dm7", "G7", "Fmaj7", "Dm", "E7", "Am"].map(id));
  assert.deepEqual([am.root, am.minor], [9, true]);
});

test("where a song starts and ends settles a close call between keys", () => {
  const id = (name: string) => Array.from({ length: UNKNOWN }, (_, c) => c).find((c) => chordName(c) === name)!;
  const song = (chords: string) => chords.split(" ").flatMap((c) => new Array<number>(4).fill(id(c)));
  const key = (path: number[]) => { const k = findKey(path); return [k.root, k.minor]; };
  // The same four chords go round; only the one they set out from and return to differs.
  assert.deepEqual(key(song("C G Am F C G Am F C")), [0, false]);
  assert.deepEqual(key(song("Am F C G Am F C G Am")), [9, true]);
  // One stray beat before the song gets going does not count, nor does silence.
  assert.deepEqual(key([UNKNOWN + 1, id("F#"), ...song("C G Am F C G Am F C"), id("B")]), [0, false]);
  // A song may still start away from home, and silence has a key too.
  assert.deepEqual(key(song("Dm G C Am Dm G C C")), [0, false]);
  assert.equal(findKey([]).root, 0);
  // Moving every chord moves the key with it.
  for (let by = 1; by < 12; by++) assert.deepEqual(key(song("Am F C G Am F C G Am").map((c) => transpose(c, by))), [(9 + by) % 12, true]);
});

test("live naming gets xx0210 as Am/D without upsetting ordinary chords", () => {
  // Model output and spectrum saved from synthesised strums.
  const strums = JSON.parse(readFileSync(new URL("./strums.json", import.meta.url), "utf8")) as Record<string, { p: number[]; spectrum: number[] }>;
  for (const [name, s] of Object.entries(strums)) {
    const { ranked } = nameChord({ p: Float64Array.from(s.p), spectrum: Float64Array.from(s.spectrum) });
    assert.equal(ranked[0].name, name);
  }
});
