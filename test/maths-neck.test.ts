import assert from "node:assert/strict";
import { test } from "node:test";
import { corners, laziest, mod, named, SHAPE } from "../src/family/geometry.ts";
import * as n from "../src/maths/neck.ts";

const TUNINGS = [n.STANDARD, n.FOURTHS];
const notes = (t: n.Tile, tuning: n.Tuning) => n.fingers(t, tuning).map((f) => f.note).sort((a, b) => a - b);
const press = (t: n.Tile, tuning: n.Tuning) => n.fingers(t, tuning).map((f) => [f.string, f.fret]);
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
const inside = ([x, y]: number[], ps: number[][]) => ps.reduce((odd, [x1, y1], i) => { const [x2, y2] = ps[(i + 1) % ps.length]; return y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1) ? !odd : odd; }, false);

test("map and neck are the same thing: there and back again, and the notes agree with the open strings", () => {
  for (let s = 0; s < 6; s++) for (let f = 0; f <= n.LAST; f++) {
    const [a, b] = n.toMap([s, f]);
    assert.deepEqual(n.toNeck([a, b]), [s, f]);
    assert.equal(mod(4 + 7 * a + 4 * b, 12), mod(n.FOURTHS.open[s] + f, 12));
  }
  const [s, f] = [2, 5];
  for (const [ds, df] of [[2, 2], [1, -5]]) assert.equal(mod(5 * (s + ds) + f + df, 12), mod(5 * s + f, 12));
});

test("two shapes in all fourths: major is root, fifth one string down, third one up and a fret back; minor's third is two strings down and a fret up", () => {
  for (const t of n.everyTile(n.FOURTHS)) {
    const [root, fifth, third] = corners(t.at, t.minor).map(n.toNeck);
    assert.deepEqual([fifth[0] - root[0], fifth[1] - root[1], third[0] - root[0], third[1] - root[1]], t.minor ? [-1, 0, -2, 1] : [-1, 0, 1, -1]);
    const area = Math.abs((fifth[0] - root[0]) * (third[1] - root[1]) - (third[0] - root[0]) * (fifth[1] - root[1])) / 2;
    assert.equal(area, 0.5);
  }
});

test("every tile on the neck really sounds its chord, in both tunings, at the pitch of the string and fret named, lowest first", () => {
  for (const tuning of TUNINGS) for (const t of n.everyTile(tuning)) {
    const { root, kind } = n.chordOf(t), fs = n.fingers(t, tuning);
    assert.deepEqual(notes(t, tuning), sorted(SHAPE[kind].map((x) => mod(x + root, 12))));
    fs.forEach((f, i) => {
      assert.equal(f.pitch, tuning.open[f.string] + f.fret);
      assert.equal(mod(f.pitch, 12), f.note);
      assert.ok(f.fret >= 0 && f.fret <= n.LAST && f.string >= 0 && f.string <= 5);
      if (i) assert.ok(f.pitch > fs[i - 1].pitch && f.string === fs[i - 1].string + 1);
    });
  }
});

test("a hand can hold every shape: three neighbouring strings, frets no more than one apart", () => {
  for (const tuning of TUNINGS) for (const t of n.everyTile(tuning)) {
    const frets = n.fingers(t, tuning).map((f) => f.fret);
    assert.ok(Math.max(...frets) - Math.min(...frets) <= 1);
  }
});

test("the tiles cover the neck with no gaps or overlaps, also where standard tuning bends them", () => {
  for (const tuning of TUNINGS) for (let i = 1; i < 3000; i++) {
    const spot: [number, number] = [mod(i * 0.61803, 1) * 5, mod(i * 0.41421, 1) * 12];
    const found = n.tileAt(spot, tuning);
    assert.ok(inside(spot, n.outline(found, tuning)), `${spot}`);
    let covers = 0;
    for (let a = found.at[0] - 3; a <= found.at[0] + 3; a++) for (let b = found.at[1] - 3; b <= found.at[1] + 3; b++) for (const minor of [false, true]) if (inside(spot, n.outline({ at: [a, b], minor }, tuning))) covers++;
    assert.equal(covers, 1, `${spot}`);
  }
});

test("neighbours share two notes, lead back, and are the three chords claimed: from C major to C, A and E minor", () => {
  const names = (t: n.Tile) => n.neighbours(t).map((x) => { const { root, kind } = n.chordOf(x); return `${root}${kind}`; });
  const c = n.places({ root: 0, kind: "maj" }, n.STANDARD)[0];
  assert.deepEqual(names(c), ["0min", "9min", "4min"]);
  for (const t of n.everyTile(n.STANDARD)) n.neighbours(t).forEach((x, i) => {
    assert.deepEqual(n.neighbours(x)[i], t);
    const mine = corners(t.at, t.minor).map(String);
    assert.equal(corners(x.at, x.minor).map(String).filter((p) => mine.includes(p)).length, 2);
  });
});

test("sliding one finger on its own string also gives the next chord: 1 or 2 frets, in a stretch a hand can hold", () => {
  for (const tuning of TUNINGS) for (const t of n.everyTile(tuning)) for (const to of n.neighbours(t)) {
    const { stay, moved, note, slide } = n.step(t, to, tuning);
    assert.equal(stay.length, 2);
    assert.ok([1, 2].includes(Math.abs(slide)));
    const frets = n.fingers(t, tuning).map((f) => f.fret + (f.string === moved.string ? slide : 0));
    const made = n.fingers(t, tuning).map((f, i) => mod(tuning.open[f.string] + frets[i], 12));
    assert.deepEqual(sorted(made), notes(to, tuning));
    assert.ok(made.includes(note) && Math.max(...frets) - Math.min(...frets) <= 3);
    const chord = (x: n.Tile) => named(n.chordOf(x).root, n.chordOf(x).kind).notes;
    assert.equal(laziest(chord(t), chord(to)).total, Math.abs(slide));
  }
});

test("every chord has a place in both tunings, so no button leads nowhere", () => {
  for (const tuning of TUNINGS) {
    for (let root = 0; root < 12; root++) for (const kind of ["maj", "min"]) assert.ok(n.places({ root, kind }, tuning).length >= 3);
    for (const t of n.everyTile(tuning)) for (const to of n.neighbours(t)) {
      const near = n.closest(to, tuning);
      assert.deepEqual(n.chordOf(near), n.chordOf(to));
      if (n.everyTile(tuning).some((x) => String(x.at) === String(to.at) && x.minor === to.minor)) assert.deepEqual(near, to);
    }
  }
});

test("the shapes named in the words: open D, G and B strings are G major, and each note appears six times in frets 0 to 11", () => {
  assert.ok(n.places({ root: 7, kind: "maj" }, n.STANDARD).some((t) => String(press(t, n.STANDARD)) === "2,0,3,0,4,0"));
  assert.ok(n.places({ root: 0, kind: "maj" }, n.STANDARD).some((t) => String(press(t, n.STANDARD)) === "3,0,4,1,5,0"));
  for (let note = 0; note < 12; note++) assert.equal(n.STANDARD.open.flatMap((o) => Array.from({ length: 12 }, (_, f) => mod(o + f, 12))).filter((x) => x === note).length, 6);
});
