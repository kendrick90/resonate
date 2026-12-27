import assert from "node:assert/strict";
import { test } from "node:test";
import { UNKNOWN, chordName, chordRoot, chordTones } from "../src/analysis.ts";
import { Keys, nameNotes, spelling } from "../src/midi.ts";

const NOTE = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** "C3 E3 G3" to pitches, where C4 is middle C. */
const at = (keys: string) => keys.split(" ").map((k) => NOTE.indexOf(k.slice(0, -1)) + 12 * (Number(k.at(-1)) + 1));
const name = (keys: string, flats = false) => nameNotes(at(keys), flats).name;

test("every chord the app knows is named right in root position, in any octave and with doubled notes", () => {
  for (let c = 0; c < UNKNOWN; c++) {
    const close = chordTones(c).map((t, i, all) => 48 + all[0] + ((t - all[0] + 12) % 12));
    for (const pitches of [close, close.map((p) => p + 12), [close[0] - 12, ...close, close[0] + 12], [...close].reverse()]) {
      const played = nameNotes(pitches);
      assert.equal(played.name, chordName(c));
      assert.equal(played.chord, c);
      assert.equal(played.root, chordRoot(c));
    }
  }
});

test("the bass decides between names, and shows when it isn't the root", () => {
  assert.equal(name("C3 E3 G3 A3"), "C6");
  assert.equal(name("A2 C3 E3 G3"), "Am7");
  assert.equal(name("E3 G3 C4"), "C/E");
  assert.equal(name("G3 C4 E4"), "C/G");
  assert.equal(name("D3 C4 E4 G4"), "C/D");
  assert.equal(name("G2 F3 A3 C4"), "F/G");
  assert.equal(name("G2 D3 F3 A3 C4"), "G9sus4");
  assert.equal(name("C3 F3 G3"), "Csus4");
  assert.equal(name("F3 G3 C4"), "Fsus2");
  assert.equal(name("G2 C3"), "C5/G");
});

test("a pianist's shorthand: no fifth", () => {
  assert.equal(name("C3 E3 A#3"), "C7");
  assert.equal(name("D3 F3 C4"), "Dm7");
  assert.equal(name("C3 E3 A#3 D4"), "C9");
  assert.deepEqual(nameNotes(at("C3 E3 A#3")).tones, [0, 4, 10]);
});

test("notes that make no chord are just listed", () => {
  assert.equal(name("E4"), "E note");
  assert.equal(name("E4 E5"), "E note");
  assert.equal(name("C4 E4"), "C and E");
  assert.equal(name("C4 C#4 D4"), "C, C#, D");
  assert.equal(nameNotes(at("C4 C#4 D4")).root, -1);
  assert.equal(nameNotes([]).name, "");
  assert.equal(name("D#3 G3 A#3", true), "Eb");
});

test("moving every key moves the name with it", () => {
  for (const keys of ["C3 E3 G3 A#3 D4", "E3 G3 C4", "C3 D#3 G3 A#3 D4 F4", "D3 C4 E4 G4"]) {
    const first = nameNotes(at(keys));
    for (let by = 1; by < 12; by++) {
      const moved = nameNotes(at(keys).map((p) => p + by));
      assert.equal(moved.root, (first.root + by) % 12);
      assert.equal(moved.minor, first.minor);
    }
  }
});

test("keys ring until they are let go", () => {
  const k = new Keys();
  assert.deepEqual(k.message([0x90, 60, 127]), { pitch: 60, force: 1 });
  k.message([0x90, 64, 80]);
  assert.deepEqual(k.pitches, [60, 64]);
  k.message([0x80, 60, 0]);
  k.message([0x90, 64, 0]); // Many keyboards say "let go" as a strike with no force.
  assert.deepEqual(k.pitches, []);
});

test("the pedal holds notes, and a key still down outlives it", () => {
  const k = new Keys();
  k.message([0x90, 60, 80]);
  k.message([0xb0, 64, 127]);
  k.message([0x80, 60, 0]);
  k.message([0x90, 67, 80]);
  assert.deepEqual(k.pitches, [60, 67]);
  k.message([0xb0, 64, 0]);
  assert.deepEqual(k.pitches, [67]);
});

test("clock, drum pads, knobs and unplugged keyboards leave nothing behind", () => {
  const k = new Keys();
  assert.equal(k.message([0xf8]), undefined);
  assert.equal(k.message([0xfe]), undefined);
  assert.equal(k.message([0x99, 36, 100]), undefined);
  assert.equal(k.message([0xb0, 1, 90]), undefined);
  assert.equal(k.message([0xe0, 0, 64]), undefined);
  assert.deepEqual(k.pitches, []);
  k.message([0xb0, 64, 127], "a");
  k.message([0x90, 60, 80], "a");
  k.message([0x90, 72, 80], "b");
  k.unplug("a");
  assert.deepEqual(k.pitches, [72]);
  k.message([0xb0, 123, 0], "b");
  assert.deepEqual(k.pitches, []);
});

test("chords are spelled the way they are written, and don't flicker when either way is fine", () => {
  const flats = (keys: string, before: boolean) => spelling(nameNotes(at(keys)), before);
  for (const before of [false, true]) {
    for (const keys of ["D3 F#3 A3", "A2 C#3 E3", "E3 G#3 B3", "B2 D#3 F#3", "C#3 E3 G#3", "G#3 B3 D#4", "E3 G#3 B3 D4"]) assert.equal(flats(keys, before), false, keys);
    for (const keys of ["F3 A3 C4 D#4", "A#2 D3 F3", "D#3 G3 A#3", "G#2 C3 D#3", "C3 D#3 G3", "G2 A#2 D3", "C3 E3 G3 A#3", "C#3 F3 G#3"]) assert.equal(flats(keys, before), true, keys);
    for (const keys of ["C3 E3 G3", "A2 C3 E3", "F#3 A#3 C#4", "C4", "C#4 D4"]) assert.equal(flats(keys, before), before, keys);
  }
});
