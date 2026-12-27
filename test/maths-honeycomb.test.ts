import assert from "node:assert/strict";
import { test } from "node:test";
import { laziest, named, net } from "../src/family/geometry.ts";
import { joined, nameOf, neighbours, pcAt, places, spotOf, voice, type Place } from "../src/maths/honeycomb.ts";

const at = (kind: Place["kind"], a = 0, b = 0): Place => ({ kind, at: [a, b] });
/** One of each note and chord, from one repeat of the map. */
const once = [...new Map(places(6).map((p) => [nameOf(p), p])).values()];

test("C is ringed by its six chords, in this order, and no other chord contains it", () => {
  assert.deepEqual(neighbours(at("note")).map(nameOf), ["Cmaj", "Am", "Fmaj", "Fm", "Abmaj", "Cm"]);
  const with_c = once.filter((p) => p.kind !== "note" && named(pcAt(p.at), p.kind as "maj").notes.includes(0));
  assert.equal(with_c.length, 6);
});

test("every note is at the centre of a regular hexagon of chords", () => {
  for (const p of places(3).filter((q) => q.kind === "note")) {
    const [x, y] = spotOf(p), ring = neighbours(p).map(spotOf);
    assert.equal(ring.length, 6);
    ring.forEach(([u, v], i) => {
      assert.ok(Math.abs(Math.hypot(u - x, v - y) - 1 / Math.sqrt(3)) < 1e-9);
      const [s, t] = ring[(i + 1) % 6];
      assert.ok(Math.abs(Math.hypot(u - s, v - t) - 1 / Math.sqrt(3)) < 1e-9);
    });
  }
});

test("a chord touches its own three notes and the three chords that share two notes with it", () => {
  for (const p of once.filter((q) => q.kind !== "note")) {
    const mine = named(pcAt(p.at), p.kind as "maj").notes, near = neighbours(p);
    assert.deepEqual(near.slice(0, 3).map((q) => pcAt(q.at)).sort(), [...mine].sort());
    const relatives = once.filter((q) => q.kind !== "note" && named(pcAt(q.at), q.kind as "maj").notes.filter((n) => mine.includes(n)).length === 2);
    assert.deepEqual(near.slice(3).map(nameOf).sort(), relatives.map(nameOf).sort());
  }
});

test("one repeat has 36 places, 72 + 36 links and 72 triangles, which is a torus", () => {
  const links = new Set<string>(), triangles = new Set<string>();
  for (const p of once) for (const q of neighbours(p)) {
    links.add([nameOf(p), nameOf(q)].sort().join());
    for (const r of neighbours(p)) if (joined(q, r)) triangles.add([p, q, r].map(nameOf).sort().join());
  }
  const spokes = [...links].filter((l) => l.split(",").some((x) => !/m/.test(x)));
  assert.deepEqual([once.length, spokes.length, links.size - spokes.length, triangles.size], [36, 72, 36, 72]);
  assert.equal(once.length - links.size + triangles.size, 0);
});

test("the copies really are copies: same name, same neighbours", () => {
  const { around, along } = net(12, 7, 4);
  for (const p of places(2)) for (const [a, b] of [around, along]) {
    const copy: Place = { kind: p.kind, at: [p.at[0] + a, p.at[1] + b] };
    assert.equal(nameOf(copy), nameOf(p));
    assert.deepEqual(neighbours(copy).map(nameOf), neighbours(p).map(nameOf));
  }
});

test("chord to chord, C major is 2 steps from F major and 3 from F minor, but F minor is the smaller move", () => {
  const steps = new Map([["Cmaj", 0]]), queue = [at("maj")];
  for (const p of queue) for (const q of neighbours(p).slice(3)) if (!steps.has(nameOf(q))) { steps.set(nameOf(q), steps.get(nameOf(p))! + 1); queue.push(q); }
  assert.deepEqual([steps.get("Fmaj"), steps.get("Fm"), steps.size], [2, 3, 24]);
  assert.deepEqual([laziest([0, 4, 7], [5, 9, 0]).total, laziest([0, 4, 7], [5, 8, 0]).total], [3, 2]);
});

test("a shared note keeps its pitch when the chord changes", () => {
  const c = voice([0, 4, 7], 0), f = voice([5, 8, 0], 5);
  assert.equal(c.filter((x) => f.includes(x)).length, 1);
});
