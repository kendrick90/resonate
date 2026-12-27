import assert from "node:assert/strict";
import { test } from "node:test";
import { TAU } from "../src/family/geometry.ts";
import { MOVES, cost } from "../src/space/moves.ts";
import { PATTERNS } from "../src/space/patterns.ts";
import { PLACES, movement, placeName } from "../src/space/triads.ts";

const tour = (id: string) => MOVES.find((m) => m.id === id)!;
const turned = (from: number, to: number) => { const a = (PLACES[to].angle - PLACES[from].angle) / TAU; return a - Math.round(a); };

test("every pattern has a twin with as many steps, so the view can change halfway", () => {
  assert.deepEqual(MOVES.map((m) => [m.id, m.steps.length]), PATTERNS.map((p) => [p.id, p.steps.length]));
});

test("twin steps play the same chords", () => {
  for (const id of ["note", "neighbours", "key", "pop", "jazz", "sevenths"]) {
    const share = PATTERNS.find((p) => p.id === id)!.steps;
    tour(id).steps.forEach((s, i) => { if (s.main >= 0) { assert.equal(s.name, share[i].name); assert.deepEqual(s.pitches, share[i].pitches); } });
  }
});

test("the six chords around a note keep to one third of the ring, and always share two notes with the last", () => {
  const six = tour("note").steps.slice(1, -1).map((s) => s.main), stand = tour("note").stand;
  for (const p of six) { const off = (PLACES[p].angle - stand) / TAU; assert.ok(Math.abs(off - Math.round(off)) <= 1 / 6 + 1.3 / TAU + 1e-9); }
  six.forEach((p, i) => assert.equal(PLACES[p].notes.filter((n) => PLACES[six[(i + 1) % 6]].notes.includes(n)).length, 2));
});

test("five named chords lie one semitone from C major, and A minor is not one", () => {
  const near = tour("neighbours").steps.at(-1)!.group;
  assert.deepEqual(near.map((p) => placeName(p)).sort(), ["C augmented", "C minor", "C# diminished", "Csus4", "E minor"]);
  assert.ok(near.every((p) => movement(0, p).total === 1));
});

test("the seven chords of a key close a loop once round the ring", () => {
  const all = tour("key").steps.at(-1)!.group;
  const turns = all.map((p, i) => turned(p, all[(i + 1) % 7]));
  assert.ok(Math.abs(Math.abs(turns.reduce((a, b) => a + b, 0)) - 1) < 1e-9);
  assert.equal(cost([...all, all[0]]), 12);
});

test("laps: twelve fifths go three times round, four minor thirds once, and three major thirds not at all", () => {
  const laps = (id: string) => { const { trail } = tour(id).steps.at(-1)!; return Math.abs(trail.slice(1, id === "major-thirds" ? 4 : undefined).reduce((sum, p, i) => sum + turned(trail[i], p), 0)); };
  assert.ok(Math.abs(laps("fifths") - 3) < 1e-9);
  assert.ok(Math.abs(laps("minor-thirds") - 1) < 1e-9);
  assert.ok(laps("major-thirds") < 1e-9);
});

test("C augmented is one semitone from C, E and G# major", () => {
  const { main, group } = tour("major-thirds").steps.at(-1)!;
  assert.equal(group.length, 3);
  assert.ok(group.every((p) => movement(main, p).total === 1));
});
