import assert from "node:assert/strict";
import { test } from "node:test";
import { STRINGS, Tuner, WINDOW, advice, findPitch, nearestString } from "../src/tuner.ts";
import { noise, pluck } from "./sound.ts";

const RATE = 48000;
const hzOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const listen = (x: Float32Array, rate = RATE, from = 0.15) => findPitch(x.slice(Math.round(from * rate), Math.round((from + WINDOW) * rate)), rate);

test("every string is measured to within a cent or two, however far out it is", () => {
  for (const rate of [44100, 48000, 96000]) for (const [i, s] of STRINGS.entries()) for (const off of [-45, -8, 0, 3, 30]) {
    const hz = listen(pluck(hzOf(s.midi + off / 100), 0.4, rate), rate);
    assert.ok(hz, `${s.name} ${off} at ${rate}`);
    const got = nearestString(hz);
    assert.equal(got.string, i);
    assert.ok(Math.abs(got.cents - off) < 2, `${s.name} ${off} read as ${got.cents.toFixed(1)}`);
  }
});

test("a weak or missing fundamental doesn't jump an octave", () => {
  for (const s of STRINGS) for (const first of [0.15, 0.03, 0]) {
    const hz = listen(pluck(hzOf(s.midi), 0.4, RATE, [first, 1, 0.8, 0.5, 0.3, 0.2]));
    assert.ok(hz && Math.abs(nearestString(hz).cents) < 2 && Math.abs(hz / hzOf(s.midi) - 1) < 0.01, `${s.name} with ${first}: ${hz}`);
  }
});

test("room noise is tolerated under a note, and is not a note itself", () => {
  const hiss = noise(0.4, RATE, 0.02);
  for (const s of STRINGS) {
    const hz = listen(pluck(hzOf(s.midi), 0.4, RATE).map((v, i) => v + hiss[i]));
    assert.ok(hz && Math.abs(hz / hzOf(s.midi) - 1) < 0.003, s.name);
  }
  assert.equal(listen(noise(0.4, RATE, 0.2)), null);
  assert.equal(listen(new Float32Array(RATE)), null);
});

test("the advice says which way to turn", () => {
  assert.equal(advice(-12), "a little low, tighten");
  assert.equal(advice(12), "a little high, loosen");
  assert.equal(advice(4), "in tune");
});

test("a string gets its tick after ringing in tune for a moment, and loses it if it drifts", () => {
  const t = new Tuner();
  const play = (from: number, hz: number | null, secs: number) => { for (let i = 0; i < secs * 15; i++) t.hear(from + i / 15, hz); };
  play(0, hzOf(45), 0.3);
  assert.deepEqual(t.now?.string, 1);
  assert.equal(t.done[1], false);
  play(0.3, hzOf(45.02), 1);
  assert.equal(t.done[1], true);
  play(2, null, 1);
  assert.equal(t.sounding, false);
  assert.equal(t.done[1], true);
  play(4, hzOf(44.7), 1);
  assert.equal(t.done[1], false);
});
