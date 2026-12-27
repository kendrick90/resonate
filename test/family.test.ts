import assert from "node:assert/strict";
import { test } from "node:test";
import { FIGURES } from "../src/family/figures.ts";
import * as g from "../src/family/geometry.ts";

const same = (a: number[], b: number[], what = "") => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-9, `${what} ${a} vs ${b}`));
const turn = (x: number) => Math.abs(x / g.TAU - Math.round(x / g.TAU));

test("times 7 swaps the semitone circle and the circle of fifths, and undoes itself", () => {
  for (let pc = 0; pc < 12; pc++) {
    assert.equal(g.times7(g.times7(pc)), pc);
    assert.equal(g.mod(g.times7(pc + 7) - g.times7(pc), 12), 1);
  }
  assert.deepEqual([0, 7, 2, 9, 4, 11].map(g.times7), [0, 1, 2, 3, 4, 5]);
});

test("helix: octaves stand directly above each other; on the double helix whole tones form two strands", () => {
  same([g.helix(12)[0], g.helix(12)[2]], [g.helix(0)[0], g.helix(0)[2]]);
  same([g.doubleHelix(12)[0], g.doubleHelix(12)[2]], [g.doubleHelix(0)[0], g.doubleHelix(0)[2]]);
  // A semitone lands on the other side (within 30 degrees of opposite), a whole tone stays on the strand.
  const flat = (s: number) => [g.doubleHelix(s)[0], g.doubleHelix(s)[2]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1];
  assert.ok(dot(flat(0), flat(1)) < -0.85);
  assert.ok(Math.abs(dot(flat(0), flat(2)) - 0.5) < 1e-9);
  // All seven notes of C major lie in one half of the cylinder, the other five in the other half.
  const middle = flat(2);
  for (let pc = 0; pc < 12; pc++) assert.equal(dot(flat(pc), middle) > -1e-9, g.SCALE.includes(pc), `${pc}`);
});

test("the net of fifths and thirds closes into a torus in 12, 19 and 31 notes", () => {
  for (const [notes, fifth, third] of [[12, 7, 4], [19, 11, 6], [31, 18, 10]] as const) {
    const net = g.net(notes, fifth, third);
    for (const [a, b] of [net.around, net.along]) assert.equal(g.mod(a * fifth + b * third, notes), 0);
    assert.equal(Math.abs(net.around[0] * net.along[1] - net.around[1] * net.along[0]), notes);
    const places = g.netPlaces(net);
    assert.equal(Object.keys(places).length, notes);
    // Every route to a note arrives at the same point of the torus.
    for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) {
      const home = g.netAngles(net, places[g.mod(a * fifth + b * third, notes)]), here = g.netAngles(net, [a, b]);
      assert.ok(turn(home[0] - here[0]) < 1e-9 && turn(home[1] - here[1]) < 1e-9);
    }
    // ...and different notes are at different points.
    const points = places.map((p) => g.torus(g.netAngles(net, p), 0.45));
    points.forEach((p, i) => points.forEach((q, j) => i < j && assert.ok(g.gapBetween(p, q) > 0.05)));
  }
  assert.deepEqual(g.net(12, 7, 4).around.map(Math.abs), [0, 3], "three major thirds go round the tube");
});

test("the net's triangles are the right chords, and touching ones share two notes", () => {
  const pcs = (p: g.Pair, minor: boolean) => g.corners(p, minor).map(([a, b]) => g.mod(7 * a + 4 * b, 12)).sort((x, y) => x - y);
  assert.deepEqual(pcs([0, 0], false), [0, 4, 7]);
  assert.deepEqual(pcs([0, 0], true), [0, 3, 7]);
  for (const c of g.everyChord(["maj", "min"])) for (const move of [g.parallel, g.relative, g.exchange]) {
    const d = move(c);
    assert.equal(c.notes.filter((n) => d.notes.includes(n)).length, 2);
    assert.equal(move(d).id, c.id);
  }
});

test("hexatonic loops: four of six chords; octatonic loops: three of eight; each chord once", () => {
  const partition = (moves: ((c: g.Named) => g.Named)[], loops: number, length: number, notes: number) => {
    const seen = new Set<string>();
    let count = 0;
    for (const c of g.everyChord(["maj", "min"])) {
      if (seen.has(c.id)) continue;
      const ring = g.loop(c, moves);
      assert.equal(ring.length, length);
      assert.equal(new Set(ring.flatMap((x) => x.notes)).size, notes);
      ring.forEach((x) => seen.add(x.id));
      count++;
    }
    assert.equal(count, loops);
    assert.equal(seen.size, 24);
  };
  partition([g.parallel, g.exchange], 4, 6, 6);
  partition([g.parallel, g.relative], 3, 8, 8);
});

test("Cube Dance: 28 chords, augmented ones have 6 neighbours and the rest 3; distance is semitones moved", () => {
  const chords = g.everyChord(["maj", "min", "aug"]), graph = g.oneSemitone(chords);
  assert.equal(chords.length, 28);
  for (const c of chords) assert.equal(graph.get(c.id)!.length, c.kind === "aug" ? 6 : 3, c.id);
  for (const a of chords) for (const b of chords) assert.equal(g.route(graph, a.id, b.id).length - 1, g.laziest(a.notes, b.notes).total, `${a.id} ${b.id}`);
  // Weitzmann's region round C augmented.
  assert.deepEqual([...graph.get("0aug")!].sort(), ["0maj", "1min", "4maj", "5min", "8maj", "9min"]);
});

test("Power Towers: 39 chords; diminished 7ths have 8 neighbours, minor 7ths 4, dominant and half-diminished 3", () => {
  const chords = g.everyChord(["7", "m7", "m7b5", "dim7"]), graph = g.oneSemitone(chords);
  assert.equal(chords.length, 39);
  const degree = { dim7: 8, m7: 4, "7": 3, m7b5: 3 } as Record<string, number>;
  for (const c of chords) assert.equal(graph.get(c.id)!.length, degree[c.kind], c.id);
});

test("chord space: octave and order do not matter, and its ends join without a jump", () => {
  same(g.ringSpot(g.spot([0, 4, 7]), 0.05), g.ringSpot(g.spot([19, -12, 4]), 0.05));
  for (const notes of [[0, 7], [1, 1], [0, 4, 7], [2, 6, 9], [0, 0, 5], [0, 4, 7, 10], [3, 3, 3, 9]]) {
    const n = notes.length;
    // Slide every note up together by one whole turn: 12 / n semitones each.
    const at = (t: number) => g.ringSpot(g.spot(notes.map((x) => x + t)), 0.05);
    let last = at(0);
    for (let i = 1; i <= 1200; i++) { const next = at((i / 1200) * 12); assert.ok(g.gapBetween(last, next) < 0.03, `${notes} jumps`); last = next; }
    same(at(0), at(12));
    assert.ok(Math.abs(g.spot(notes.map((x) => x + 12 / n)).sum - g.spot(notes).sum) < 1e-9);
  }
});

test("two-note space is a Möbius strip: its edge is one line of doubled notes, tritones run down the middle", () => {
  const all = g.multisets(2);
  assert.equal(all.length, 78);
  for (const pair of all) {
    const [x] = g.lean(g.spot(pair).gaps);
    assert.equal(Math.abs(Math.abs(x) - 12) < 1e-9, pair[0] === pair[1]);
    assert.equal(Math.abs(x) < 1e-9, pair[1] - pair[0] === 6);
  }
  // Once round, a pair comes back on the other side of the middle.
  const start = g.spot([0, 1]).gaps, round = g.spot([6, 7]).gaps;
  same(round, [...start].reverse());
  same(g.strip(1.3, -0.4, 0.4), g.strip(0.3, 0.4, 0.4));
});

test("three-note space: augmented chords on the axis, major and minor equally near it", () => {
  assert.equal(g.multisets(3).length, 364);
  const off = (c: g.Named) => Math.hypot(...g.lean(g.spot(c.notes).gaps));
  for (const c of g.everyChord(["maj", "min", "aug"])) assert.ok(Math.abs(off(c) - (c.kind === "aug" ? 0 : Math.sqrt(3))) < 1e-9);
  assert.ok(Math.abs(off(g.named(0, "maj")) * 6 - 12) > 1); // nowhere near the edge, where notes double
});

test("the cone of chord kinds: 31 kinds, the root is forgotten, the tip is augmented", () => {
  const kinds = new Map(g.multisets(3).map((n) => { const k = g.gapKind(g.spot(n).gaps); return [k.join(), k]; }));
  assert.equal(kinds.size, 31);
  assert.equal([...kinds.values()].filter((k) => !k.includes(0)).length, 19);
  same(g.coneSpot([4, 4, 4]), [0, 0, 0]);
  for (const gaps of kinds.values()) same(g.coneSpot(gaps), g.coneSpot([gaps[1], gaps[2], gaps[0]]));
});

test("key torus from listeners' ratings: fifths wind three times, relative and parallel keys are closest", () => {
  const step = (a: g.Pair, b: g.Pair) => [0, 1].map((i) => g.mod(b[i] - a[i] + Math.PI, g.TAU) - Math.PI);
  let ring = 0, tube = 0;
  for (let i = 0; i < 12; i++) { const [r, t] = step(g.keyAngles(i * 7, "maj"), g.keyAngles(i * 7 + 7, "maj")); ring += r; tube += t; }
  assert.equal(Math.round(ring / g.TAU), 1);
  assert.equal(Math.abs(Math.round(tube / g.TAU)), 3);
  const C = { root: 0, kind: "maj" } as const;
  const minors = Array.from({ length: 12 }, (_, root) => ({ root, kind: "min" as const })).sort((a, b) => g.alike(C, b) - g.alike(C, a));
  assert.deepEqual(minors.slice(0, 3).map((k) => k.root), [9, 4, 0], "A minor is closer than C minor, and E minor closer than D minor, as the paper reports");
});

test("spiral array: a fifth and a major third are equally close, everything else is further", () => {
  const d = (k: number) => g.gapBetween(g.spiral(0), g.spiral(k));
  assert.ok(Math.abs(d(1) - d(4)) < 1e-9);
  for (const k of [2, 3, 5, 6, 7]) assert.ok(d(k) > d(1) + 0.01, `${k}`);
});

test("Lerdahl's distances from the home chord", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((d) => g.lerdahl(0, d)), [0, 8, 7, 5, 5, 7, 8]);
});

test("pure tuning: four fifths miss the major third by a comma, and 4:5:6:7 is a regular pyramid", () => {
  assert.ok(Math.abs(g.cents(g.ratio(4, 0)) - g.cents(g.ratio(0, 1)) - 21.506) < 0.001);
  assert.ok(Math.abs(g.offFret(g.ratio(0, 0, 1)) + 31.174) < 0.001);
  const tip = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map(([a, b, c]) => g.solid(a, b, c));
  tip.forEach((p, i) => tip.forEach((q, j) => i < j && assert.ok(Math.abs(g.gapBetween(p, q) - 1) < 1e-9)));
  assert.deepEqual([-2, -1, 0, 1, 5, 6, 12].map(g.fifthsName), ["Bb", "F", "C", "G", "B", "F#", "B#"]);
});

test("the count between keys follows the listeners' ratings: F and G are nearer to C major than E minor and C minor are", () => {
  const keys = FIGURES.find((f) => f.id === "key-torus")!, from = g.named(0, "maj");
  const far = (root: number, kind: "maj" | "min") => keys.way(from, g.named(root, kind), 0).count!;
  assert.equal(far(0, "maj"), 0);
  assert.equal(far(5, "maj"), far(7, "maj"));
  assert.ok(far(9, "min") < far(7, "maj") && far(7, "maj") < far(4, "min") && far(4, "min") < far(0, "min"));
});

test("the double helix says fifths are neighbours only of notes a fifth or fourth apart", () => {
  const helix = FIGURES.find((f) => f.id === "double-helix")!, say = (d: number) => helix.way({ notes: [0], name: "" }, { notes: [d], name: "" }, 0).say;
  for (let d = 0; d <= 24; d++) assert.equal(say(d).includes("fifths are neighbours"), [5, 7, 17, 19].includes(d), `${d}: ${say(d)}`);
  assert.match(say(12), /1 octave away/);
  assert.match(say(4), /4 semitones, and 4 twelfths/);
});
