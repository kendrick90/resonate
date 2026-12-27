import assert from "node:assert/strict";
import { test } from "node:test";
import { KNOWN, bjorklund, even, gaps, hits, read, turnTo, turned, write } from "../src/maths/necklaces.ts";

const known = (name: string) => read(KNOWN.find((k) => k.button === name)!.pattern);

test("the one-line rule gives the same necklace as Bjorklund's algorithm", () => {
  assert.equal(write(bjorklund(5, 13)), "x..x.x..x.x..", "the paper's own example");
  assert.equal(write(bjorklund(5, 8)), "x.xx.xx.");
  for (let n = 2; n <= 32; n++) for (let k = 1; k <= n; k++) assert.ok(turnTo(even(k, n), bjorklund(k, n)) >= 0, `${k} in ${n}`);
});

test("hits are as even as whole slots allow: gaps differ by one at most", () => {
  for (let n = 2; n <= 24; n++) for (let k = 1; k <= n; k++) {
    const g = gaps(even(k, n));
    assert.equal(g.length, k);
    assert.equal(g.reduce((a, b) => a + b), n);
    assert.ok(Math.max(...g) - Math.min(...g) <= 1, `${k} in ${n}`);
  }
});

test("every named rhythm is a turn of the even one, except the son clave", () => {
  for (const { button, pattern } of KNOWN) {
    const p = read(pattern), by = turnTo(even(hits(p).length, p.length), p);
    assert.equal(by >= 0, button !== "Son clave", button);
    if (by >= 0) assert.equal(write(turned(even(hits(p).length, p.length), by)), pattern);
  }
  assert.equal(write(even(3, 8)), "x..x..x.");
  assert.deepEqual(gaps(known("Son clave")), [3, 3, 4, 2, 4]);
});

test("7 in 12 is the major scale, and the same necklace as the West African bell", () => {
  assert.deepEqual(hits(even(7, 12)), [0, 2, 4, 6, 7, 9, 11]);
  assert.deepEqual(hits(known("Major scale")), [0, 2, 4, 5, 7, 9, 11]);
  assert.ok(turnTo(known("Major scale"), known("West African bell")) >= 0);
});
