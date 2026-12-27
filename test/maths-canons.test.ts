import assert from "node:assert/strict";
import { test } from "node:test";
import { PRESETS, beatsOf, cover, findEntries, repeats, tiles, verdict, type Voice } from "../src/maths/canons.ts";

const preset = (name: string) => PRESETS.find((p) => p.button === name)!;
/** Every set of beats in a loop, as lists. */
const sets = (loop: number) => Array.from({ length: 2 ** loop }, (_, m) => Array.from({ length: loop }, (_, i) => i).filter((i) => (m >> i) & 1));

test("every preset tiles, except the tresillo in 8", () => {
  for (const p of PRESETS) assert.equal(tiles(p.rhythm, p.voices, p.loop), p.button !== "Tresillo in 8", p.button);
  assert.match(verdict([0, 3, 6], [{ start: 0 }, { start: 1 }], 8), /beats 3 and 6 are empty.*never fit/);
  assert.match(verdict([0, 1], [{ start: 0 }, { start: 1 }], 4), /beat 2 is hit more than once, and beat 4 is empty/);
});

test("the habanera needs its mirror", () => {
  const { rhythm, voices, loop } = preset("Habanera and its mirror");
  assert.deepEqual(beatsOf(rhythm, { start: 0, back: true }, loop).sort(), [0, 2, 3, 6]);
  assert.equal(findEntries(rhythm, loop), undefined);
  assert.ok(findEntries(rhythm, loop, true)?.some((v) => v.back));
  assert.ok(voices[1].back);
});

test("neither part of the Vuza canon repeats inside its 72 beats; in the shorter presets that fit one does", () => {
  const v = preset("Vuza, 72 beats");
  assert.equal(repeats(v.rhythm, 72) || repeats(v.voices.map((x) => x.start), 72), false);
  for (const p of [preset("Two voices"), preset("Three voices"), preset("Tresillo in 9")]) assert.ok(repeats(p.rhythm, p.loop) || repeats(p.voices.map((x) => x.start), p.loop), p.button);
});

test("eight four-note rhythms, not counting turns, fit entries four beats apart in 12", () => {
  const found = sets(12).filter((r) => r.length === 4 && tiles(r, preset("Three voices").voices, 12));
  const turns = (r: number[]) => Array.from({ length: 12 }, (_, by) => r.map((x) => (x + by) % 12).sort((a, b) => a - b).join());
  assert.equal(new Set(found.map((r) => turns(r).sort()[0])).size, 8);
});

test("the search finds a fit exactly when trying everything does", () => {
  for (const loop of [4, 6, 8, 9]) {
    const all = sets(loop);
    for (const rhythm of all.filter((r) => r[0] === 0)) {
      const found = findEntries(rhythm, loop), exists = all.some((b) => tiles(rhythm, b.map((start) => ({ start })), loop));
      assert.equal(!!found, exists, `${rhythm} in ${loop}`);
      if (found) assert.ok(tiles(rhythm, found, loop));
    }
  }
  // With backwards voices too, against every mix of the two directions.
  for (const rhythm of sets(6).filter((r) => r[0] === 0)) {
    const mix = sets(12).some((b) => b.length * rhythm.length === 6 && tiles(rhythm, b.map((i): Voice => ({ start: i % 6, back: i > 5 })), 6));
    const found = findEntries(rhythm, 6, true);
    assert.equal(!!found, mix, String(rhythm));
    if (found) assert.ok(tiles(rhythm, found, 6));
  }
});

test("the largest search the page allows stays quick", () => {
  const from = performance.now();
  for (const rhythm of [[0, 1], [0, 5, 7], [0, 2, 7], [0, 1, 5, 11], [0, 3, 4, 6], [0, 1, 3, 4], [0, 2, 3, 7, 11, 13]]) findEntries(rhythm, 24, true);
  assert.ok(performance.now() - from < 1000);
  assert.ok(cover([0], [{ start: 23 }], 24)[23].length);
});
