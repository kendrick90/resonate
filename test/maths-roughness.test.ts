import assert from "node:assert/strict";
import { test } from "node:test";
import * as r from "../src/maths/roughness.ts";

const [guitar, pure, stretched] = r.VOICES.map((v) => v.partials);
const cents = (x: number) => 1200 * Math.log2(x);
const close = (a: number, b: number, by: number, what = "") => assert.ok(Math.abs(a - b) < by, `${what} ${a} vs ${b}`);

test("guitar-like overtones: the valleys are the nine simple ratios, tuned exactly", () => {
  const found = r.valleys(guitar);
  assert.deepEqual(found.map(r.ratioName), ["7:6", "6:5", "5:4", "4:3", "7:5", "3:2", "5:3", "7:4", "2:1"]);
  [7 / 6, 6 / 5, 5 / 4, 4 / 3, 7 / 5, 3 / 2, 5 / 3, 7 / 4, 2].forEach((x, i) => close(found[i], cents(x), 0.6));
  // How far the frets miss, as the words say.
  close(found[5] - 700, 2, 0.5);
  close(found[2] - 400, -14, 0.5);
});

test("a pure tone has one hill and no valleys", () => {
  assert.deepEqual(r.valleys(pure), []);
  assert.ok(r.roughAt([90], pure) > 10 * r.roughAt([700], pure));
});

test("stretched overtones move the octave valley to 2.1 and make the real octave rough", () => {
  close(2 ** (r.valleys(stretched).at(-1)! / 1200), 2.1, 0.001);
  assert.ok(r.roughAt([1200], stretched) > 15 * r.roughAt([cents(2.1)], stretched));
  // Sethares's own example: six overtones over 440 Hz.
  const six = r.overtones(6, 2.1);
  close(r.total([440, 880], six), 0.307, 0.001);
  close(r.total([440, 924], six), 0.002, 0.001);
});

test("total is the plain sum over all pairs of overtones", () => {
  const all = [0, 390, 710].flatMap((c) => guitar.map(([m, v]) => [r.hertz(c) * m, v]));
  let sum = 0;
  all.forEach(([f, v], i) => all.slice(i + 1).forEach(([g, w]) => { sum += r.rub(f, g, v, w); }));
  close(r.roughAt([390, 710], guitar), sum, 1e-9);
});

test("on frets the model barely separates major, minor and C F G", () => {
  close(r.roughAt([400, 700], guitar), 0.82, 0.005);
  close(r.roughAt([300, 700], guitar), 0.84, 0.005);
  close(r.roughAt([500, 700], guitar), 0.82, 0.005);
  // The research notes used six overtones.
  const six = r.overtones(6);
  [[400, 0.697], [300, 0.721], [500, 0.679]].forEach(([c, v]) => close(r.roughAt([c, 700], six), v, 0.001));
});

test("the major chord 4:5:6 and every other marked chord lie in valleys", () => {
  for (const c of r.CHORDS) assert.ok(r.inValley(c.at, guitar), c.name);
  assert.ok(!r.inValley([400, 700], guitar));
});

test("the height map agrees with the formula, is its own mirror image, and is quick", () => {
  r.heights(guitar, 60);
  const start = performance.now(), size = 226, map = r.heights(guitar, size), took = performance.now() - start;
  for (const [a, b] of [[10, 200], [64, 117], [130, 40]]) {
    close(map[b * size + a], r.roughAt([a * 6, b * 6], guitar), 1e-5);
    assert.equal(map[b * size + a], map[a * size + b]);
  }
  assert.ok(took < 300, `${took} ms`);
  console.log(`height map: ${took.toFixed(0)} ms`);
});
