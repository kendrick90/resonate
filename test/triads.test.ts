import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASSES, NOTES, QUALITIES, chordName, chordTones } from "../src/analysis.ts";
import { turnTo } from "../src/space/column.ts";
import { LINKS, PLACES, describe, movement, pathBetween, placeName, placeOf, placeOfClass, placesInside, toPlaces } from "../src/space/triads.ts";

const chord = (root: string, quality: (typeof QUALITIES)[number]) => NOTES.indexOf(root) * QUALITIES.length + QUALITIES.indexOf(quality);
const place = (name: string) => PLACES.findIndex((_, i) => placeName(i, true) === name);
const far = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((x, i) => x - b[i]));

test("52 chords have 52 different places", () => {
  assert.equal(PLACES.length, 52);
  for (let a = 0; a < 52; a++) for (let b = 0; b < a; b++) assert.ok(far(PLACES[a].at, PLACES[b].at) > 0.1, `${placeName(a)} ${placeName(b)}`);
});

test("every chord the model can name has a place, holding notes it really plays", () => {
  for (let c = 0; c < CLASSES - 2; c++) {
    const p = placeOfClass(c);
    assert.ok(p >= 0, chordName(c));
    assert.ok(PLACES[p].notes.every((n) => chordTones(c).includes(n)), chordName(c));
    if (chordTones(c).length === 3) assert.deepEqual([...PLACES[p].notes].sort(), chordTones(c).sort());
  }
  assert.equal(placeOfClass(168), -1);
  assert.equal(placeOfClass(169), -1);
  assert.equal(placeOf(0, [0, 7]), -1);
  assert.equal(placeName(placeOfClass(chord("C", "sus2"))), "Gsus4");
});

test("F minor is nearer to C major than F major is, unlike on the torus", () => {
  const C = place("C major");
  assert.equal(movement(C, place("F minor")).total, 2);
  assert.equal(movement(C, place("F major")).total, 3);
  assert.deepEqual(describe(C, place("F minor"), true), { total: 2, words: "E up 1 to F, G up 1 to Ab, C stays" });
});

test("movement is the same there and back, and its path starts and ends on the two chords without a jump", () => {
  for (let a = 0; a < 52; a++) for (let b = 0; b < 52; b++) {
    const { total, voices } = movement(a, b);
    assert.equal(total, movement(b, a).total);
    assert.deepEqual(voices.map((v) => v.to).sort(), [...PLACES[b].notes].sort());
    const path = pathBetween(a, b);
    assert.ok(far(path[0], PLACES[a].at) < 1e-9);
    assert.ok(far(path.at(-1)!, PLACES[b].at) < 1e-9);
    path.forEach((p, i) => { if (i) assert.ok(far(p, path[i - 1]) < 0.2, `${placeName(a)} to ${placeName(b)}`); });
  }
});

test("lines join chords one semitone apart", () => {
  assert.equal(LINKS.length, 96);
  const next = (name: string) => LINKS.flatMap(([a, b]) => (a === place(name) ? [b] : b === place(name) ? [a] : [])).map((p) => placeName(p, true)).sort();
  assert.deepEqual(next("C major"), ["C augmented", "C minor", "C# diminished", "Csus4", "E minor"]);
  assert.equal(next("C augmented").length, 6);
});

test("extra notes bring second chords, and certainty adds up over them", () => {
  const G7 = chord("G", "7"), main = placeOfClass(G7);
  assert.equal(placeName(main), "G major");
  assert.deepEqual(placesInside(chordTones(G7), main).map((p) => placeName(p)), ["B diminished"]);
  const probs = new Float32Array(CLASSES);
  probs[G7] = 0.6; probs[chord("G", "maj")] = 0.4;
  const levels = toPlaces(probs);
  assert.ok(Math.abs(levels[main] - 1) < 1e-6);
  assert.ok(Math.abs(levels[place("B diminished")] - 0.6) < 1e-6);
});

test("the ring turns only when a chord is out of sight, and then shows it", () => {
  assert.equal(turnTo(0.5, 0.2), 0.2);
  for (const p of PLACES) for (let yaw = -7; yaw < 7; yaw += 0.7) {
    const off = p.angle + turnTo(p.angle, yaw);
    assert.ok(Math.cos(off) > 0.4);
  }
});
