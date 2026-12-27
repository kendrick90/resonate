import assert from "node:assert/strict";
import { test } from "node:test";
import { mod } from "../src/maths/kit.ts";
import { BLOCKS, area, describe, drift, height, move, step, tile, tileOf } from "../src/maths/fokker.ts";

const near = (a: number, b: number, by = 0.05) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test("each tile holds n notes, one for every step number, in rising order", () => {
  for (const k of BLOCKS) {
    assert.equal(Math.abs(area(k)), k.n);
    assert.deepEqual(tile(k).map((p) => step(k, p)), Array.from({ length: k.n }, (_, i) => i));
    assert.equal(height(tile(k)[0]), 0);
  }
});

test("both edges lead to the same step number, and every note has its home copy in the first tile", () => {
  for (const k of BLOCKS) {
    assert.equal(step(k, k.u), 0);
    assert.equal(step(k, k.v), 0);
    const home = new Set(tile(k).map(String));
    for (let a = -9; a <= 9; a++) for (let b = -9; b <= 9; b++) {
      const [i, j] = tileOf(k, [a, b]);
      assert.ok(home.has(String(move(k, [a, b], [-i, -j]))), `${k.n}: ${a},${b}`);
    }
  }
});

test("the ignored differences are as small as the words say", () => {
  const edges = BLOCKS.map((k) => [drift(k.u), drift(k.v)]);
  [[41.1, 21.5], [21.5, 29.6], [-19.6, 29.6], [21.5, 10.1]].forEach((want, i) => want.forEach((x, j) => near(edges[i][j], x)));
  near(height([1, 0]), 702);
  near(height([0, 1]), 386.3);
  // The drift of a copy is the same whichever note is copied.
  for (const k of BLOCKS) for (const p of tile(k)) for (const [i, j] of [[1, 0], [0, 1]]) near(mod(height(move(k, p, [i, j])) - height(p) + 600, 1200) - 600, drift(i ? k.u : k.v), 1e-6);
  // With 12, notes in a tile are not evenly spaced.
  const h = tile(BLOCKS[0]).map(height);
  assert.ok(Math.max(...h.map((x, i) => Math.abs(x - 100 * i))) > 40);
});

test("the words name the right note and copy", () => {
  assert.match(describe(BLOCKS[0], 7, [0, 1]), /Step 7 of 12, G: .*copy.* 21\.5 cents higher/);
  assert.match(describe(BLOCKS[2], 5, [1, 0]), /19\.6 cents lower/);
});
