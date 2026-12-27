import assert from "node:assert/strict";
import { test } from "node:test";
import { closeIn, describe, names, sizes, stacked } from "../src/maths/stacking.ts";

const near = (a: number, b: number, by = 0.005) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const TWO = [2, 3, 5, 7, 12, 17, 29, 41, 53];

test("up to 60 notes: never more than three gap sizes, and the biggest of three is the sum of the others", () => {
  for (let n = 1; n <= 60; n++) {
    const s = sizes(n);
    assert.ok(s.length <= 3);
    assert.equal(s.reduce((t, x) => t + x.count, 0), n);
    near(s.reduce((t, x) => t + x.count * x.cents, 0), 1200, 1e-6);
    if (s.length === 3) near(s[0].cents + s[1].cents, s[2].cents, 1e-6);
    assert.equal(s.length === 2, TWO.includes(n), `${n}`);
  }
});

test("the fractions that close in on the fifth have exactly those counts as bottoms, so not 19 or 31", () => {
  assert.deepEqual(closeIn(9).slice(2).map((f) => `${f.top}/${f.bottom}`), ["1/2", "2/3", "3/5", "4/7", "7/12", "10/17", "17/29", "24/41", "31/53"]);
  assert.deepEqual(closeIn(9).slice(2).map((f) => f.bottom), TWO);
  assert.ok(closeIn(10).at(-1)!.bottom > 60);
  const fifth = 1200 * Math.log2(3 / 2), third = 1200 * Math.log2(5 / 4);
  near(fifth - (11 / 19) * 1200, 7.2, 0.05);
  near(fifth - (18 / 31) * 1200, 5.2, 0.05);
  near((10 / 31) * 1200 - third, 0.8, 0.05);
});

test("the scales, gaps and the miss after 12 fifths are as the words say", () => {
  assert.equal(names(5), "C D E G A");
  assert.equal(names(7), "C D E F# G A B");
  assert.equal(new Set(names(12).split(" ")).size, 12);
  [90.22, 113.69, 203.91].forEach((x, i) => near(sizes(8)[i].cents, x));
  near(stacked(13).find((p) => p.i === 12)!.at * 1200, 23.46);
  near(12 * 1200 * Math.log2(1.5) - 7 * 1200, 23.46);
  for (let n = 1; n <= 53; n++) assert.ok(!/undefined|NaN/.test(describe(n)));
});
