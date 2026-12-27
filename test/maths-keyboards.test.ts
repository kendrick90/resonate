import assert from "node:assert/strict";
import { test } from "node:test";
import { flat, mod, type Pair } from "../src/family/geometry.ts";
import * as k from "../src/maths/keyboards.ts";

const [wicki, janko, table, guitar] = k.LAYOUTS, [major, minor, scale] = k.SHAPES.map((s) => s.steps);
const touch = (p: Pair, q: Pair) => Math.abs(Math.hypot(flat(p)[0] - flat(q)[0], flat(p)[1] - flat(q)[1]) - 1) < 1e-9;

test("the third direction is the difference of the other two: 5, -1, -3 and 4 semitones", () => {
  assert.deepEqual(k.LAYOUTS.map((l) => k.pitchOf(l, [-1, 1])), [5, -1, -3, 4]);
});

test("one shape for every root, on every layout: the same steps always give the same intervals, and it fits on the drawing", () => {
  for (const layout of k.LAYOUTS) for (const { steps } of k.SHAPES) {
    const keys = k.shape(layout, steps);
    assert.deepEqual(keys.map((p) => k.pitchOf(layout, p)), steps);
    for (let note = 0; note < 12; note++) {
      const root = k.home(layout, keys, note);
      assert.ok(root, `${layout.name} ${steps} from ${note}`);
      const moved = keys.map(([x, y]): Pair => [x + root[0], y + root[1]]);
      assert.ok(k.fits(layout, moved));
      assert.deepEqual(moved.map((p) => mod(k.pitchOf(layout, p) - note, 12)), steps.map((s) => s % 12));
    }
  }
});

test("Wicki-Hayden: the major scale is three keys and then four, and the octave is straight above", () => {
  assert.deepEqual(k.shape(wicki, scale), [[0, 0], [1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [2, 1], [-1, 2]]);
  assert.ok(Math.abs(flat([-1, 2])[0]) < 1e-9);
});

test("harmonic table: major and minor chords are three keys that all touch", () => {
  for (const steps of [major, minor]) {
    const [a, b, c] = k.shape(table, steps);
    assert.ok(touch(a, b) && touch(b, c) && touch(a, c));
  }
});

test("Janko: two rows straight up is the same pitch, and a major scale is three keys in one row and four in the next", () => {
  assert.equal(k.pitchOf(janko, [-1, 2]), 0);
  assert.deepEqual(k.shape(janko, scale).map(([, y]) => y), [0, 0, 0, 1, 1, 1, 1, 0]);
});

test("guitar in fourths: a step is a fret, a row up is the next string, 5 semitones higher", () => {
  assert.deepEqual([k.pitchOf(guitar, [1, 0]), k.pitchOf(guitar, [0, 1])], [1, 5]);
  assert.deepEqual(k.shape(guitar, scale), [[0, 0], [2, 0], [-1, 1], [0, 1], [2, 1], [-1, 2], [1, 2], [2, 2]]);
});

test("on a piano the shapes do differ: C major and D major mix black and white keys differently", () => {
  const white = (n: number) => [0, 2, 4, 5, 7, 9, 11].includes(n % 12);
  assert.notDeepEqual(major.map((n) => white(n)), major.map((n) => white(n + 2)));
});

test("every key on the drawing has a pitch people can hear well", () => {
  for (const layout of k.LAYOUTS) for (const key of k.keysOf(layout)) assert.ok(Math.abs(k.pitchOf(layout, key)) <= 36);
});
