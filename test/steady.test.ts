import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASSES, NOTES, QUALITIES, type Heard } from "../src/analysis.ts";
import { Steady } from "../src/steady.ts";

/** Plays answers in, one every 0.12 s, each strum a jump in loudness. Returns every name shown, in order. */
function play(strums: { root: string; names: string[] }[], seconds = 2) {
  const s = new Steady(), shown: string[] = [];
  let t = 0;
  for (const { root, names } of strums) {
    const probs = new Float32Array(CLASSES);
    probs[NOTES.indexOf(root) * QUALITIES.length + 1] = 0.8;
    for (let i = 0; i * 0.12 < seconds; i++, t += 0.12) {
      s.level(t, 0.2 * 0.8 ** i + 0.01);
      const name = names[Math.min(i, names.length - 1)];
      const ranked: Heard[] = [{ name, chord: -1, p: 0.6 }, { name: root, chord: -1, p: 0.4 }];
      if (s.hear(t, { ranked, probs, notes: Array(12).fill(0) })) shown.push(s.shown!.name);
    }
  }
  return shown;
}

test("overtones that come and go don't change the name of a held chord", () => {
  assert.deepEqual(play([{ root: "D", names: ["Bm(maj7)", "G", "G", "D6", "D", "D", "D", "D6", "D", "D9", "D", "D/A", "D", "D9", "D9", "D9", "D9"] }]), ["D"]);
});

test("strumming the same chord again changes nothing, and a new chord shows once", () => {
  const d = { root: "D", names: ["G", "D"] }, g = { root: "G", names: ["D", "D", "G"] };
  assert.deepEqual(play([d, d, d, g, g, d], 1.4), ["D", "G", "D"]);
});

test("a chord only the note counter hears, such as Am/D, still gets through", () => {
  assert.deepEqual(play([{ root: "D", names: ["Am/D"] }]).at(-1), "Am/D");
});
