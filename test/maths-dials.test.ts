import assert from "node:assert/strict";
import { test } from "node:test";
import { describe, DIALS, dials, hour, longest, MEANING, shiftBetween, smooth, sum } from "../src/maths/dials.ts";
import { wave } from "../src/family/geometry.ts";
import { FIGURES } from "../src/family/figures.ts";
import { move, sameNotes } from "../src/maths/polygons.ts";

const ALL = Array.from({ length: 4096 }, (_, m) => Array.from({ length: 12 }, (_, i) => i).filter((i) => (m >> i) & 1));
const close = (a: number, b: number, what = "") => assert.ok(Math.abs(a - b) < 1e-9, `${what} ${a} vs ${b}`);
const MAJOR = [0, 4, 7], MINOR = [0, 3, 7], SCALE = [0, 2, 4, 5, 7, 9, 11];

test("the arrows are the Fourier transform: same size as the definition, and as the one used for the torus of keys", () => {
  for (const notes of ALL) for (const k of DIALS) {
    const re = notes.reduce((s, n) => s + Math.cos((-2 * Math.PI * k * n) / 12), 0), im = notes.reduce((s, n) => s + Math.sin((-2 * Math.PI * k * n) / 12), 0), f = sum(notes, k);
    close(f.y, re); close(-f.x, im);
    close(f.size, wave(Array.from({ length: 12 }, (_, i) => (notes.includes(i) ? 1 : 0)), k).size);
  }
  assert.ok(FIGURES.some((f) => f.id === "key-torus"));
});

test("C major: dial 3 is the square root of 5, dial 5 is 1.932", () => {
  close(sum(MAJOR, 3).size, Math.sqrt(5));
  assert.equal(sum(MAJOR, 5).size.toFixed(3), "1.932");
  assert.deepEqual(MAJOR.map((n) => hour(n, 3)), [0, 0, 9]);
});

test("each dial puts together the notes its words say", () => {
  const groups = (k: number) => [...new Set(Array.from({ length: 12 }, (_, h) => sameNotes(Array.from({ length: 12 }, (_, n) => n).filter((n) => hour(n, k) === h))))].filter(Boolean);
  assert.deepEqual(DIALS.map((k) => groups(k).length), [12, 6, 4, 3, 12, 2]);
  assert.ok(groups(2).includes("0,6") && groups(3).includes("0,4,8") && groups(4).includes("0,3,6,9") && groups(6).includes("0,2,4,6,8,10"));
  // Dial 1 goes in semitones; dial 5 in fifths, so a major scale fills seven hours in a row.
  assert.deepEqual([0, 1, 2].map((n) => hour(n, 1)), [0, 1, 2]);
  assert.deepEqual(SCALE.map((n) => hour(n + 7, 5) - hour(n, 5)).map((d) => (d + 12) % 12), Array(7).fill(11));
  assert.deepEqual(SCALE.map((n) => (hour(n, 5) + 5) % 12).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6]);
  for (const k of DIALS) close(sum(MEANING[k].seeks, k).size, longest(MEANING[k].seeks.length, k), `dial ${k}`);
});

test("major and minor chords have the same six lengths but different directions", () => {
  for (const k of DIALS) close(sum(MAJOR, k).size, sum(MINOR, k).size);
  assert.ok(DIALS.some((k) => Math.abs(sum(MAJOR, k).hours - sum(MINOR, k).hours) > 0.5));
});

test("moving a chord turns dial k by k hours per semitone; up a fifth is one twelfth on dial 5", () => {
  for (const notes of [MAJOR, SCALE, [0, 1, 5, 8]]) for (const k of DIALS) for (let t = 0; t < 12; t++) {
    const a = sum(notes, k), b = sum(move(notes, t), k);
    close(a.size, b.size);
    if (a.size > 1e-9) close(Math.cos(((b.hours - a.hours - k * t) * Math.PI) / 6), 1);
  }
  assert.match(describe([7, 11, 14], 5, MAJOR), /all six lengths are the same, and this dial turned by 1 twelfth, anticlockwise/);
  assert.equal(shiftBetween(MAJOR, [7, 11, 14]), 7);
});

test("of all seven-note sets only the 12 major scales reach 2 + the square root of 3 on dial 5", () => {
  close(longest(7, 5), 2 + Math.sqrt(3));
  const best = ALL.filter((n) => n.length === 7 && sum(n, 5).size > 2 + Math.sqrt(3) - 1e-9).map(sameNotes);
  assert.deepEqual(new Set(best), new Set(Array.from({ length: 12 }, (_, t) => sameNotes(move(SCALE, t)))));
});

test("the squared lengths for k = 0 to 11 add up to 12 times the number of notes", () => {
  for (const notes of ALL) close(Array.from({ length: 12 }, (_, k) => sum(notes, k).size ** 2).reduce((a, b) => a + b, 0) / 12, notes.length);
});

test("Yust's warning: C D E beats C F F# on dial 5 although only the second contains a fifth", () => {
  const fifths = (notes: number[]) => notes.filter((n) => notes.some((m) => (m - n + 12) % 12 === 7)).length;
  assert.deepEqual([fifths([0, 2, 4]), fifths([0, 5, 6])], [0, 1]);
  close(sum([0, 2, 4], 5).size, 2); close(sum([0, 5, 6], 5).size, 1);
});

test("laying the arrows out smoothly keeps the notes, bends one way and starts with C E on dial 3", () => {
  assert.deepEqual(smooth(MAJOR, 3), [0, 4, 7]);
  for (const notes of ALL) for (const k of DIALS) {
    const order = smooth(notes, k);
    assert.equal(sameNotes(order), sameNotes(notes));
    const bends = order.slice(1).map((n, i) => (hour(order[i], k) - hour(n, k) + 12) % 12);
    assert.ok(bends.reduce((a, b) => a + b, 0) < 12, `${notes} on ${k}`);
  }
});

test("the words", () => {
  assert.match(describe(MAJOR, 3), /C major chord: C and E point to 12 o'clock and G points to 9 o'clock\. Added up: 2\.24\. The most any 3 notes can reach here is 3\.00/);
  assert.match(describe(MINOR, 3, MAJOR), /only directions changed/);
  assert.match(describe(SCALE, 5), /C major scale added up: 3\.73\. Of all sets of 7 notes, only the 12 major scales get this far/);
  assert.equal(move(SCALE, 7).filter((n) => SCALE.includes(n % 12)).length, 6);
  assert.match(describe([0, 4, 8], 4), /cancel out/);
  assert.match(describe([0, 4, 8], 3), /All arrows agree/);
  assert.doesNotMatch(JSON.stringify(dials), /—/);
});
