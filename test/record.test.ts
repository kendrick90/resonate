import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createServer, request, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { clipped } from "../src/record/ear.ts";
import { describe, segments, wav } from "../src/record/files.ts";
import { CHORDS, SETS, baseName, finished, fretsOf } from "../src/record/plan.ts";
import { handler } from "../src/record/server.ts";
import { LEAD, Taker, type Happening, type Take } from "../src/record/taker.ts";
import { knock, mix, noise, squeak, strum } from "./sound.ts";

const RATE = 16000;

/** Plays made-up sound in, block by block, and notes what happens and when. */
class Room {
  taker = new Taker(RATE);
  log: { t: number; e: Happening }[] = [];
  now = 0;
  constructor(usual: number | null = -16) { this.taker.ear.noise = -65; this.taker.usual = usual; Object.assign(this.taker, { base: usual }); }
  play(x: Float32Array) {
    const hiss = noise(x.length / RATE, RATE, 0.001, this.now + 1);
    for (let i = 0; i < x.length; i += 128) {
      for (const e of this.taker.push(x.subarray(i, i + 128).map((v, k) => Math.max(-1, Math.min(1, v + hiss[i + k]))))) this.log.push({ t: this.now + Math.min(i + 128, x.length) / RATE, e });
    }
    this.now += x.length / RATE;
  }
  get takes() { return this.log.flatMap(({ e }) => (e.type === "take" ? [e.take] : [])); }
  get types() { return this.log.map(({ e }) => e.type); }
}
const scene = (seconds: number, ...sounds: [Float32Array, number][]) => {
  const x = new Float32Array(Math.round(seconds * RATE));
  for (const [s, at] of sounds) mix(x, s, at * RATE);
  return x;
};
const C = fretsOf("C"), G = fretsOf("G");

test("the room, then three strums, set the player's usual loudness", () => {
  const r = new Room(null);
  r.taker.room();
  r.play(scene(3));
  assert.deepEqual(r.types, ["room"]);
  assert.ok(r.taker.ear.noise < -60);
  r.taker.level();
  r.play(scene(8, [strum(C, 2, RATE), 0.5], [strum(C, 2, RATE, 0.8), 3], [strum(C, 2, RATE), 5.5]));
  assert.deepEqual(r.types.slice(1), ["level", "level", "level"]);
  assert.ok(r.taker.usual! > -30 && r.taker.usual! < -10, String(r.taker.usual));
});

test("one strum makes one take that starts just before it", () => {
  for (const at of [2.1, 2.7, 4]) {
    const r = new Room();
    r.taker.next("strum", 2);
    r.play(scene(at + 5, [strum(C, 5, RATE), at]));
    assert.equal(r.takes.length, 1);
    const [take] = r.takes, first = take.sound.findIndex((v) => Math.abs(v) > 0.02) / RATE;
    assert.equal(take.start, LEAD);
    assert.ok(Math.abs(first - LEAD) < 0.03, `strum at ${first}`);
    assert.ok(Math.abs(take.sound.length / RATE - 3.8) < 0.01);
    assert.equal(r.taker.state, "off");
  }
});

test("finger noise, knocks and the ringing old chord don't start a take", () => {
  const r = new Room();
  r.play(scene(1, [strum(G, 1, RATE), 0]));
  r.taker.next("strum", 1.5);
  const ringing = strum(G, 7, RATE).slice(RATE);
  r.play(scene(6, [ringing, 0], [squeak(RATE, 0.3), 1.6], [knock(RATE), 2.3], [squeak(RATE, 0.2, 0.3), 3], [knock(RATE, 0.3), 3.7], [knock(RATE, 0.3), 3.85]));
  assert.deepEqual(r.types, []);
  r.play(scene(5, [strum(C, 5, RATE), 0.5]));
  assert.equal(r.takes.length, 1);
});

test("a strum of the old chord is turned away, and the next one is taken", () => {
  const r = new Room();
  r.taker.next("strum", 2);
  r.play(scene(8, [strum(G, 1, RATE), 0.4], [strum(C, 5, RATE), 2.6]));
  assert.deepEqual(r.types, ["early", "heard", "take"]);
  assert.ok(Math.abs(r.log[2].t - 6.1) < 0.1);
});

test("too quiet and too loud are asked for again", () => {
  const quiet = new Room();
  quiet.taker.next("strum", 1);
  quiet.play(scene(4, [strum(C, 2, RATE, 0.15), 1.5]));
  assert.deepEqual(quiet.types, ["quiet"]);
  assert.equal(quiet.taker.state, "ready");
  const soft = new Room();
  soft.taker.next("soft", 1);
  soft.play(scene(6, [strum(C, 4, RATE, 0.15), 1.5]));
  assert.equal(soft.takes.length, 1);
  const loud = new Room();
  loud.taker.next("strum", 1);
  loud.play(scene(6, [strum(C, 4, RATE, 3), 1.5]));
  assert.deepEqual(loud.types, ["heard", "clipped"]);
  assert.equal(clipped(strum(C, 1, 48000)), 0);
  assert.ok(clipped(strum(C, 1, 48000, 2).map((v) => Math.min(0.5, v))) > 20, "a microphone that tops out early");
});

test("a real strum after a loud finger noise takes over the take", () => {
  const r = new Room();
  r.taker.next("strum", 1);
  r.play(scene(8, [strum([-1, -1, -1, -1, 0, -1], 0.6, RATE, 0.9), 1.5], [strum(C, 5, RATE, 1.2), 2.4]));
  assert.equal(r.takes.length, 1);
  assert.ok(Math.abs(r.log.at(-1)!.t - 5.9) < 0.1);
});

test("chord changes: count-in, one label a bar, moved to where the player really was", () => {
  const item = SETS[2].items[1], bar = 240 / item.bpm!, r = new Room();
  r.taker.next("changes", 1, { bpm: item.bpm!, bars: item.chords.length });
  const go = 1.5, first = go + 1.2 + bar, late = 0.06, x = scene(first + 8 * bar + 2, [strum(fretsOf("C"), 1.5, RATE), go]);
  item.chords.forEach((c, i) => { for (let b = 0; b < 4; b++) mix(x, strum(fretsOf(c), bar / 4, RATE, b ? 0.7 : 1), (first + late + (i + b / 4) * bar) * RATE); });
  r.play(x);
  assert.deepEqual(r.types, ["heard", "take"]);
  const [take] = r.takes, segs = segments(item, take, RATE);
  assert.ok(Math.abs(take.start - LEAD - late) < 0.025, `start ${take.start}`);
  assert.equal(segs.length, 8);
  assert.deepEqual(segs.map((s) => s.chord), item.chords);
  segs.slice(1).forEach((s, i) => assert.ok(Math.abs(s.start - segs[i].end) < 0.002));
  assert.ok(segs[7].end <= take.sound.length / RATE);

  const silent = new Room();
  silent.taker.next("changes", 1, { bpm: 80, bars: 8 });
  silent.play(scene(first + 8 * bar + 2, [strum(fretsOf("C"), 1.5, RATE), go]));
  assert.deepEqual(silent.types, ["heard", "quiet"]);
});

test("every shape plays its chord", () => {
  const steps: Record<string, number[]> = { "": [0, 4, 7], m: [0, 3, 7], "7": [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus2: [0, 2, 7], sus4: [0, 5, 7], add9: [0, 2, 4, 7] };
  const notes = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  assert.equal(CHORDS.length, 32);
  for (const chord of CHORDS) {
    const [, root, kind, bass] = /^([A-G]#?)([^/]*)\/?(.*)$/.exec(chord)!, r = notes.indexOf(root);
    const played = fretsOf(chord).flatMap((f, s) => (f < 0 ? [] : [([40, 45, 50, 55, 59, 64][s] + f) % 12]));
    const want = steps[kind].map((i) => (i + r) % 12), fifth = (r + 7) % 12;
    assert.equal(played[0], notes.indexOf(bass || root), `${chord} bass`);
    for (const n of played) assert.ok(want.includes(n) || (n === notes.indexOf(bass) && bass), `${chord} has a wrong note`);
    for (const n of want) assert.ok(played.includes(n) || (n === fifth && want.length > 3), `${chord} misses a note`);
  }
});

test("progress is read back from the file names, and replaced takes don't count", () => {
  const items = SETS.flatMap((s) => s.items), time = new Date(2026, 0, 2, 3, 4, 5);
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  for (const item of items) {
    const base = baseName(item, time);
    assert.equal(finished([`${base}.wav`, `${base}.json`]).get(item.id), base);
    assert.equal(finished([`${base}.wav`]).size, 0);
    assert.equal(finished([`${base}.wav`, `${base}.json`, `${base}.replaced.json`]).size, 0);
  }
});

test("the saved files say what was played", () => {
  const sound = strum(C, 3.8, RATE), take: Take = { sound, start: 0.3, level: -20, noise: -60, before: -50, peak: 0.5, clipped: 0, strums: [0.3] };
  const v = new DataView(wav(sound, RATE));
  assert.equal(v.getUint32(24, true), RATE);
  assert.equal(v.byteLength, 44 + sound.length * 2);
  assert.ok(Math.abs(v.getInt16(44 + 2 * 9000, true) / 32767 - sound[9000]) < 1e-4);
  const note = describe(SETS[0].items[0], take, { rate: RATE, mic: "Test", usual: -20, time: new Date(0) });
  assert.deepEqual([note.format, note.chord, note.frets, note.segments], [1, "C", [-1, 3, 2, 0, 1, 0], [{ start: 0.3, end: 3.8, chord: "C" }]]);
});

test("the server saves only sensible files from this app, and never overwrites", async () => {
  const folder = await mkdtemp(join(tmpdir(), "resonate-")), server = createServer(handler(folder));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo, host = `127.0.0.1:${port}`;
  const own = { host, origin: `http://${host}`, "sec-fetch-site": "same-origin" };
  const send = (method: string, path: string, data: Buffer | string = "", headers: IncomingHttpHeaders = own) => new Promise<{ status: number; text: string }>((resolve, reject) => {
    const q = request({ port, host: "127.0.0.1", method, path, headers }, (res) => { let text = ""; res.on("data", (d) => { text += d; }); res.on("end", () => resolve({ status: res.statusCode!, text })); });
    q.on("error", reject);
    q.end(data);
  });
  const sound = Buffer.from(wav(new Float32Array(100), RATE));
  assert.deepEqual(JSON.parse((await send("GET", "/")).text), { folder, names: [] });
  assert.equal((await send("PUT", "/strum-c-1.wav", sound)).status, 201);
  assert.equal((await send("PUT", "/strum-c-1.wav", Buffer.concat([sound, sound]))).status, 409);
  assert.equal((await send("PUT", "/strum-c-1.replaced.json", "{}")).status, 201);
  for (const bad of ["/../x.json", "/%2e%2e/x.json", "/a/b.json", "/x.html", "/x.wav.exe", "/.json", "/C:x.json", "/A.json", "/x..json"]) assert.equal((await send("PUT", bad, "{}")).status, 400, bad);
  assert.equal((await send("PUT", "/a.json", "nope")).status, 400);
  assert.equal((await send("PUT", "/a.wav", "nope")).status, 400);
  for (const other of [{ host }, { ...own, origin: "http://evil.example" }, { ...own, "sec-fetch-site": "cross-site" }, { ...own, host: "evil.example", origin: "http://evil.example" }]) {
    assert.equal((await send("PUT", "/b.json", "{}", other)).status, 403);
    assert.equal((await send("GET", "/", "", other)).status, 403);
  }
  assert.equal((await send("DELETE", "/strum-c-1.wav")).status, 405);
  assert.deepEqual((await readdir(folder)).sort(), ["strum-c-1.replaced.json", "strum-c-1.wav"]);
  assert.equal((await readFile(join(folder, "strum-c-1.wav"))).length, sound.length);
  server.close();
  await rm(folder, { recursive: true });
});
