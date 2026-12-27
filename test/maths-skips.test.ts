import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL, TILES, go, nameOf, notesOf, reachable, round, shared, tiling, type Chord } from "../src/maths/skips.ts";

const every: Chord[] = Array.from({ length: 24 }, (_, i) => ({ root: i % 12, minor: i > 11 }));
const C: Chord = { root: 0, minor: false };

test("each step keeps exactly one note, a different one each time, and undoes itself", () => {
  for (const x of every) {
    const kept = ALL.map((s) => shared(x, go(x, s)));
    assert.ok(kept.every((k) => k.length === 1));
    assert.deepEqual(kept.flat().sort(), [...notesOf(x)].sort());
    for (const s of ALL) assert.deepEqual(go(go(x, s), s), x);
  }
});

test("the three steps are all the chords of the other kind with exactly one note in common", () => {
  for (const x of every) assert.deepEqual(every.filter((y) => y.minor !== x.minor && shared(x, y).length === 1).map(nameOf).sort(), ALL.map((s) => nameOf(go(x, s))).sort());
});

test("there are two separate maps of 12, and G major is not on C major's", () => {
  const mine = reachable(C), other = reachable({ root: 7, minor: false });
  assert.deepEqual(mine.filter((x) => !x.minor).map((x) => x.root).sort((a, b) => a - b), [0, 2, 4, 6, 8, 10]);
  assert.equal(mine.length, 12);
  assert.equal(new Set([...mine, ...other].map(nameOf)).size, 24);
});

test("the mirrors give equal steps, three to a corner, and the letters agree on every way round", () => {
  const spots = tiling(C, 9);
  let whole = 0;
  for (const s of spots.values()) for (const step of ALL) {
    const to = spots.get(s.next[step]);
    if (!to) continue;
    whole++;
    assert.deepEqual(to.chord, go(s.chord, step));
    assert.ok(Math.abs(Math.hypot(to.at[0] - s.at[0], to.at[1] - s.at[1]) - 1) < 1e-9);
  }
  assert.ok(whole > 300);
  const ps = [...spots.values()].map((s) => s.at);
  ps.forEach((p, i) => ps.slice(i + 1).forEach((q) => assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.99)));
});

test("the loops are a square, a hexagon and a 12-sided tile with all 12 chords", () => {
  const spots = tiling(C, 9), first = [...spots.values()][0], loops = TILES.map((t) => round(spots, first, t.steps).map((s) => nameOf(s.chord)));
  assert.deepEqual(loops, [
    ["Cmaj", "C#m", "F#maj", "Gm"],
    ["Cmaj", "Fm", "Emaj", "Am", "Abmaj", "C#m"],
    ["Cmaj", "Fm", "Bbmaj", "Ebm", "Abmaj", "C#m", "F#maj", "Bm", "Emaj", "Am", "Dmaj", "Gm"],
  ]);
  // Every corner of a tile is equally far from its middle, so the tiles are regular.
  for (const t of TILES) {
    const at = round(spots, first, t.steps).map((s) => s.at), mid = [0, 1].map((k) => at.reduce((s, p) => s + p[k], 0) / at.length);
    const far = at.map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1]));
    assert.ok(far.every((r) => Math.abs(r - 0.5 / Math.sin(Math.PI / at.length)) < 1e-9));
  }
});
