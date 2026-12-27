import assert from "node:assert/strict";
import { test } from "node:test";
import { describe, evenest, evenness, identify, move, polygons, positions, PRESETS, reach, sameNotes, spread, toggled } from "../src/maths/polygons.ts";

const ALL = Array.from({ length: 4096 }, (_, m) => Array.from({ length: 12 }, (_, i) => i).filter((i) => (m >> i) & 1));
const kind = (notes: number[]) => Array.from({ length: 12 }, (_, t) => sameNotes(move(notes, t))).sort()[0];
const shape = (label: string) => PRESETS.find(([l]) => l === label)![2];

test("12 major scales, but 4 augmented chords, 3 diminished sevenths, 2 whole-tone and 3 octatonic scales", () => {
  assert.deepEqual(PRESETS.map(([label, , notes]) => [label, positions(notes)]), [["Major chord", 12], ["Minor chord", 12], ["Augmented", 4], ["Diminished 7th", 3], ["Pentatonic", 12], ["Whole tone", 2], ["Major scale", 12], ["Octatonic", 3]]);
  for (const notes of ALL) { const n = positions(notes); assert.equal(sameNotes(move(notes, n)), sameNotes(notes)); for (let t = 1; t < n; t++) assert.notEqual(sameNotes(move(notes, t)), sameNotes(notes)); }
});

test("15 kinds have fewer than 12 positions; ten of them have six or more notes, five of those exactly six", () => {
  const few = new Set(ALL.filter((n) => n.length && n.length < 12 && positions(n) < 12).map(kind)), sizes = [...few].map((k) => k.split(",").length);
  assert.equal(few.size, 15);
  assert.equal(sizes.filter((n) => n >= 6).length, 10);
  assert.equal(sizes.filter((n) => n === 6).length, 5);
});

test("the recipe gives the one kind with the longest lines, and a bunch the shortest, for every number of notes", () => {
  const winners: Record<number, string> = { 3: "Augmented", 4: "Diminished 7th", 5: "Pentatonic", 6: "Whole tone", 7: "Major scale", 8: "Octatonic" };
  for (let n = 1; n <= 12; n++) {
    const sets = ALL.filter((s) => s.length === n), best = Math.max(...sets.map(reach)), least = Math.min(...sets.map(reach));
    assert.deepEqual([...new Set(sets.filter((s) => reach(s) > best - 1e-9).map(kind))], [kind(evenest(n))], `${n}`);
    assert.ok(Math.abs(least - reach(Array.from({ length: n }, (_, i) => i))) < 1e-9);
    if (winners[n]) assert.equal(kind(shape(winners[n])), kind(evenest(n)));
  }
  assert.equal(evenness([0, 1, 2]), 0);
  assert.ok(evenness([0, 4, 7]) > 0.9 && evenness([0, 4, 7]) < 1);
});

test("spreading always reaches the evenest shape, and leaves an even one alone", () => {
  for (const notes of ALL) {
    if (!notes.length) continue;
    assert.equal(kind(spread(notes)), kind(evenest(notes.length)));
    if (kind(notes) === kind(evenest(notes.length))) assert.equal(sameNotes(spread(notes)), sameNotes(notes));
  }
});

test("names, switching notes on and off, and the words", () => {
  assert.deepEqual(identify([3, 6, 9, 12])?.roots, [3, 6, 9, 0]);
  assert.deepEqual(identify([7, 11, 14])?.roots, [7]);
  assert.deepEqual(toggled([0, 4, 7], 4), [0, 7]);
  assert.deepEqual(toggled([7, 11, 14], 5), [7, 11, 14, 17]);
  assert.deepEqual(toggled([5], 5), []);
  assert.deepEqual(toggled([], 5), [5]);
  assert.match(describe([3, 6, 9, 12], 3), /^Eb diminished seventh: Eb F# A C\. Only 3 different positions.*on F#, A and C\..*same as at the start.*100 out of 100/);
  assert.match(describe([9, 12, 14, 16, 19], 0), /^C major pentatonic scale: C D E G A\./);
  assert.match(describe([0, 4, 7], 0), /12 different positions/);
  assert.doesNotMatch(JSON.stringify(polygons), /—/);
});
