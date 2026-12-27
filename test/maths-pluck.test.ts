import assert from "node:assert/strict";
import { test } from "node:test";
import * as p from "../src/maths/pluck.ts";

const close = (a: number, b: number, by: number, what = "") => assert.ok(Math.abs(a - b) < by, `${what} ${a} vs ${b}`);

test("the overtones with a still point under the finger go missing", () => {
  assert.deepEqual(p.missing(1 / 2), [2, 4, 6, 8, 10, 12, 14, 16]);
  assert.deepEqual(p.missing(1 / 3), [3, 6, 9, 12, 15]);
  assert.deepEqual(p.missing(1 / 5), [5, 10, 15]);
  assert.deepEqual(p.missing(0.13), []);
  assert.equal(p.weakest(1 / 3), 3);
  assert.equal(p.weakest(0.13), 8);
  assert.ok(p.partials(1 / 3).every(([n, v]) => n % 3 && v > 0));
});

test("the sum of overtones is the plucked triangle; half a cycle later it is upside down and mirrored", () => {
  for (const at of [0.1, 1 / 3, 0.5]) for (let x = 0.05; x < 1; x += 0.05) {
    close(p.shape(x, at, 0, 4000), x < at ? x / at : (1 - x) / (1 - at), 0.002, `p=${at} x=${x}`);
    close(p.shape(x, at, 0.5), -p.shape(1 - x, at, 0), 1e-9);
    close(p.shape(x, at, 1), p.shape(x, at, 0), 1e-9);
  }
});

test("energy shares add up to 1; the lowest tone has 81% in the middle and 21.5% at a tenth", () => {
  for (const at of [0.1, 0.27, 0.5]) {
    let sum = 0;
    for (let n = 1; n < 50000; n++) sum += p.share(n, at);
    close(sum, 1, 1e-4);
  }
  close(p.share(1, 0.5), 0.81, 0.001);
  close(p.share(1, 0.1), 0.215, 0.0005);
});

test("bar height is the push on the bridge: the string's slope there, overtone by overtone", () => {
  for (const at of [0.1, 0.3]) for (const n of [2, 5, 11]) {
    const push = (k: number) => k * Math.abs(p.swingOf(k, at));
    close(p.level(n, at) / p.level(1, at), push(n) / push(1), 1e-9);
  }
});

test("hand-made positions fall onto simple fractions, others stay", () => {
  assert.equal(p.snap(0.33), 1 / 3);
  assert.equal(p.snap(0.67), 2 / 3);
  assert.equal(p.snap(0.1), 0.1);
  assert.equal(p.snap(0.38), 0.38);
});
