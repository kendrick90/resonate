import assert from "node:assert/strict";
import { test } from "node:test";
import { mod } from "../src/maths/kit.ts";
import { ABOUT, CHOICES, across, called, closes, corners, inWords, noteAt, warning, type Gaps, type Triangle } from "../src/maths/nets.ts";

const key = (notes: number[]) => [...notes].sort((a, b) => a - b).join();
const patch: Triangle[] = [];
for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) patch.push({ at: [i, j], up: true }, { at: [i, j], up: false });
const of = (gaps: string) => closes(gaps.split("-").map(Number) as Gaps);

test("there are exactly 12 choices, each filling an octave", () => {
  assert.equal(new Set(CHOICES.map(String)).size, 12);
  assert.ok(CHOICES.every(([a, b, c]) => a <= b && b <= c && a + b + c === 12));
  assert.equal(ABOUT.length, 12);
});

test("every triangle is the chosen chord, or its mirror image if it points down", () => {
  for (const g of CHOICES) for (const t of patch) {
    const [a, b, c] = corners(t).map((p) => noteAt(g, p)), round = [mod(b - a, 12), mod(c - b, 12), mod(a - c, 12)];
    const want = t.up ? [g[0], g[1], g[2]] : [g[1], g[0], g[2]];
    if (t.up) assert.deepEqual(round, want);
    else assert.ok([0, 1, 2].some((k) => key([a, b, c]) === key([a, a + want[k], a + want[k] + want[(k + 1) % 3]].map((x) => mod(x, 12)))));
  }
});

test("crossing a line keeps the other two notes, and crossing back returns", () => {
  for (const t of patch) for (let k = 0; k < 3; k++) {
    const to = across(t, k), kept = corners(t).filter((_, i) => i !== k).map(String), there = corners(to).map(String);
    assert.ok(kept.every((p) => there.includes(p)) && !there.includes(String(corners(t)[k])));
    const back = corners(to).findIndex((p) => !kept.includes(String(p)));
    assert.deepEqual(across(to, back), t);
  }
});

test("the drawing holds the same chords as one rolled-up piece", () => {
  for (const g of CHOICES) {
    const c = closes(g), drawn = new Set(Array.from({ length: c.parts }, (_, start) => patch.map((t) => key(corners(t).map((p) => noteAt(g, p, start))))).flat());
    assert.deepEqual([...drawn].sort(), c.sets.map(key).sort());
  }
});

test("five nets close into donuts", () => {
  const donuts = CHOICES.filter((g) => inWords(closes(g)).includes("donut"));
  assert.deepEqual(donuts.map((g) => g.join("-")), ["1-2-9", "1-3-8", "1-4-7", "2-3-7", "3-4-5"]);
  for (const g of donuts) {
    const c = closes(g);
    assert.deepEqual([c.notes, c.edges, c.triangles, c.parts, c.perEdge, c.rims], [12, 36, 24, 1, [2], 0]);
    // A closed surface with 12 - 36 + 24 = 0 is a torus only if it has two sides. The mirror images do that: every line parts a chord from a mirrored one.
    const up = new Set(patch.filter((t) => t.up).map((t) => key(corners(t).map((p) => noteAt(g, p)))));
    assert.ok(c.sets.every((s) => {
      const beside = c.sets.filter((r) => r.filter((n) => s.includes(n)).length === 2);
      return beside.length === 3 && beside.every((r) => up.has(key(r)) !== up.has(key(s)));
    }));
    // And round every note the triangles make a single ring of six.
    for (let n = 0; n < 12; n++) assert.equal(ringsAt(c.sets, n), 1);
  }
});
/** How many separate fans of triangles meet at a note. */
function ringsAt(sets: number[][], note: number) {
  const left = new Set(sets.filter((s) => s.includes(note)));
  let rings = 0;
  for (const first of left) {
    rings++;
    const queue = [first];
    left.delete(first);
    for (const s of queue) for (const r of left) if (r.filter((n) => s.includes(n)).length === 2) { left.delete(r); queue.push(r); }
  }
  return rings;
}

test("bands: 12 - 24 + 12 = 0 with two rims a band, so they are not twisted", () => {
  for (const [g, parts] of [["1-1-10", 1], ["2-5-5", 1], ["2-2-8", 2]] as const) {
    const c = of(g);
    assert.deepEqual([c.edges, c.triangles, c.parts, c.perEdge, c.rims], [24, 12, parts, [1, 2], 2 * parts]);
    for (let n = 0; n < 12; n++) assert.equal(ringsAt(c.sets, n), 1);
    assert.match(inWords(c), /band/);
  }
});

test("pyramids, loose triangles, and the two nets with a half-octave gap", () => {
  const p = of("3-3-6");
  assert.deepEqual([p.edges, p.triangles, p.parts, p.perEdge, p.rims], [18, 12, 3, [2], 0]);
  assert.equal(new Set(p.sets.map((s) => s[0] % 3)).size, 3);
  assert.deepEqual([of("4-4-4").triangles, of("4-4-4").parts, of("4-4-4").perEdge], [4, 4, [1]]);
  for (const [g, parts, ring] of [["1-5-6", 1, 6], ["2-4-6", 2, 3]] as const) {
    const c = of(g);
    assert.deepEqual([c.triangles, c.parts, c.perEdge, c.rims], [24, parts, [2, 4], 0]);
    // The triangles are the sides of pyramids {x, x+a, x+6, x+a+6}; each shares its two half-octave lines with one pyramid either side.
    const step = +g[0], pyramids = Array.from({ length: 6 }, (_, x) => [x, x + step, x + 6, x + step + 6].map((n) => n % 12));
    const sides = pyramids.flatMap((q) => q.map((n) => key(q.filter((m) => m !== n))));
    assert.deepEqual([...sides].sort(), c.sets.map(key).sort());
    let x = 0, count = 0;
    do { x = (x + step) % 6; count++; } while (x);
    assert.equal(count, ring);
    assert.match(inWords(c), new RegExp(`of ${ring} small pyramids`));
  }
});

test("the warning shows exactly when gaps are equal or one is 6", () => {
  for (const g of CHOICES) assert.equal(warning(g, closes(g).parts) !== "", new Set(g).size < 3 || g.includes(6));
});

test("chord names, and the bigger chords these are parts of", () => {
  assert.deepEqual([[4, 0, 7], [7, 3, 0], [0, 2, 7], [2, 11, 5], [0, 4, 8], [0, 1, 6]].map(called), ["C major", "C minor", "Csus2, the same notes as Gsus4", "B diminished", "C augmented", undefined]);
  const inside = (g: string, chord: number[]) => of(g).sets.some((s) => s.every((n) => chord.includes(n)));
  assert.ok(inside("1-4-7", [0, 4, 7, 11]) && inside("2-3-7", [0, 3, 7, 10]) && inside("2-4-6", [0, 4, 7, 10]) && inside("2-4-6", [0, 3, 6, 10]));
});
