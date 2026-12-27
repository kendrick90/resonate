import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASSES, NO_CHORD, chordName, secondLogProbs, simplify, songLogProbs } from "../src/analysis.ts";
import { CQT_BINS, CQT_HOP, FINE_BINS } from "../src/dsp.ts";

// A stand-in model that leans slightly towards "no chord" everywhere, with C major (class 1) close behind.
const seen: number[] = [];
const model = async (input: Float32Array, [batch, seq]: number[]) => {
  seen.push(input.slice(0, 200 * CQT_BINS).reduce((a, b) => a + b, 0) / (200 * CQT_BINS));
  const logits = new Float32Array(batch * seq * CLASSES).fill(-20);
  for (let t = 0; t < batch * seq; t++) { logits[t * CLASSES + 1] = 0; logits[t * CLASSES + NO_CHORD] = 1; }
  return { logits };
};

test("soft playing isn't called 'no chord', but silence still can be", async () => {
  const frames = 200;
  const audio = Float32Array.from({ length: frames * CQT_HOP }, (_, i) => (i < 150 * CQT_HOP ? 0.01 * Math.sin(i / 10) : 0));
  const cqt = { data: new Float32Array(frames * CQT_BINS).fill(-7), frames };
  const p = await songLogProbs(audio, cqt, model);
  const chordWins = (t: number) => p[t * CLASSES + 1] > p[t * CLASSES + NO_CHORD];
  assert.ok(chordWins(20) && chordWins(140));
  assert.ok(!chordWins(170) && !chordWins(199));
  assert.ok(Math.abs(seen[0] + 2.228) < 0.01, "quiet songs are raised to the level the model expects");
});

test("the second model's evidence lines up in time, however long the song is", async () => {
  // Stand-in: hears C major when the fine spectrogram is quiet and A minor when it is loud.
  const lengths: number[] = [];
  const run = async (input: Float32Array, [, n]: number[]) => {
    lengths.push(n);
    const triad = new Float32Array(n * 73).fill(1e-6), seventh = new Float32Array(n * 4).fill(1e-6);
    for (let t = 0; t < n; t++) {
      let e = 0;
      for (let k = 0; k < FINE_BINS; k++) e += input[t * FINE_BINS + k];
      triad[t * 73 + (e > 1 ? 13 + 9 : 1)] = 1;
      seventh[t * 4] = 1;
    }
    return { triad, seventh };
  };
  const frames = 1200, change = 1000; // 111 s, longer than one stretch
  const audio = Float32Array.from({ length: (frames - 1) * CQT_HOP }, (_, i) => (i < change * CQT_HOP ? 0 : Math.sin(i / 10)));
  const p = await secondLogProbs(audio, frames, 0, run);
  const best = (t: number) => { const row = p.subarray(t * CLASSES, (t + 1) * CLASSES); return chordName(simplify(row.indexOf(Math.max(...row)))); };
  assert.deepEqual([0, 500, 850, 990, 1010, 1199].map(best), ["C", "C", "C", "C", "Am", "Am"]);
  assert.ok(lengths.length > 1 && new Set(lengths).size === 1, "every stretch is the same length");
});
