import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASSES, NOTES, QUALITIES } from "../src/analysis.ts";
import { toHeights } from "../src/space/evidence.ts";

test("a chord that contains a second chord raises that one by how sure the extra note is", () => {
  const raised = (root: string, quality: (typeof QUALITIES)[number], plain = 0) => {
    const probs = new Float32Array(CLASSES), at = NOTES.indexOf(root) * QUALITIES.length;
    probs[at + QUALITIES.indexOf(quality)] = 1 - plain;
    probs[at + QUALITIES.indexOf("maj")] += plain;
    return Object.fromEntries(Array.from(toHeights(probs), (h, t) => [NOTES[t >> 1] + (t & 1 ? "m" : ""), h]).filter(([, h]) => h));
  };
  assert.deepEqual(raised("C", "maj"), { C: 1 });
  assert.deepEqual(raised("C", "maj7"), { C: 1, Em: 1 });
  assert.deepEqual(raised("A", "min7"), { C: 1, Am: 1 });
  assert.deepEqual(raised("C", "maj7", 0.75), { C: 1, Em: 0.25 });
  assert.deepEqual(raised("G", "7"), { G: 1 });
});
