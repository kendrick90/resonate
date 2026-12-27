// Plays real strums through the recording logic and counts mistakes. Not part of `npm test`, because it needs the sound files:
//   node test/real/strums.ts C:/Datasets/open-chords [takes]

import { readFileSync, readdirSync } from "node:fs";
import { Taker, WAYS, type Way } from "../../src/record/taker.ts";
import { clipped } from "../../src/record/ear.ts";
import { knock, random, squeak } from "../sound.ts";

const LOUD = process.argv.includes("-v"), say = (s: string) => { if (LOUD) console.log(s); };
const root = process.argv[2] ?? "C:/Datasets/open-chords", COUNT = Number(process.argv[3] ?? 300);

function read(path: string) {
  const b = readFileSync(path);
  let at = 12, rate = 0, channels = 1, bits = 0;
  while (at < b.length - 8) {
    const id = b.toString("latin1", at, at + 4), size = b.readUInt32LE(at + 4);
    if (id === "fmt ") { channels = b.readUInt16LE(at + 10); rate = b.readUInt32LE(at + 12); bits = b.readUInt16LE(at + 22); }
    if (id === "data") {
      const n = Math.floor(Math.min(size, b.length - at - 8) / 2 / channels);
      return { rate: bits === 16 ? rate : 0, x: Float32Array.from({ length: n }, (_, i) => b.readInt16LE(at + 8 + i * 2 * channels) / 32768) };
    }
    at += 8 + size + (size & 1);
  }
  return { rate: 0, x: new Float32Array(0) };
}
const hops = (x: Float32Array, n: number) => Array.from({ length: Math.floor(x.length / n) }, (_, i) => {
  let s = 0;
  for (let k = i * n; k < (i + 1) * n; k++) s += x[k] * x[k];
  return 10 * Math.log10(s / n + 1e-12);
});

// Keep only recordings with one clean strum in them, cut to start 30 ms before it.
const RATE = 44100, strums: { name: string; x: Float32Array }[] = [];
let files = 0;
for (const split of ["Train", "Test"]) for (const chord of readdirSync(`${root}/isolated/data/${split}`)) {
  if (chord === "Noise") continue;
  for (const f of readdirSync(`${root}/isolated/data/${split}/${chord}`)) {
    const { x, rate } = read(`${root}/isolated/data/${split}/${chord}/${f}`);
    if (rate !== RATE || /garage/.test(f)) continue;
    files++;
    const l = hops(x, 441), top = Math.max(...l), start = l.findIndex((v) => v > top - 20);
    const again = l.some((v, i) => i > start + 25 && v > Math.min(...l.slice(i - 8, i)) + 3.5);
    if (again || l.length - start < 250 || clipped(x)) continue;
    const cut = x.slice(Math.max(0, (start - 3) * 441));
    const peak = cut.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    strums.push({ name: f, x: cut.map((v) => (v / peak) * 0.4) });
  }
}
const hands = ["Train/Noise/noise train.wav", "Test/Noise/noise_val.wav"].map((f) => read(`${root}/isolated/data/${f}`)).filter((h) => h.x.length)
  // 16 kHz to 44.1 kHz; the players' own hand noises, next to the same guitar.
  .map(({ x, rate }) => Float32Array.from({ length: Math.floor((x.length * RATE) / rate) }, (_, i) => { const p = (i * rate) / RATE, k = Math.floor(p); return (x[k] ?? 0) * (1 - p + k) + (x[k + 1] ?? 0) * (p - k); }));
const rooms = ["DLIVING", "OOFFICE", "OHALLWAY", "OMEETING"].map((n) => read(`${root}/noise/noise/${n}.wav`).x);
console.log(`${strums.length} single strums out of ${files} files; ${hands.length} hand-noise files, ${rooms.length} rooms`);

interface Options { way: Way; gain: [number, number]; ring: boolean; hand: number; room: number; change: number }
function run(name: string, o: Options) {
  const r = random(name.length * 7919), taker = new Taker(RATE), playing: { x: Float32Array; at: number; gain: number; until: number }[] = [];
  const bed = rooms[Math.floor(r() * rooms.length)], bedGain = 10 ** (o.room / 20) / Math.sqrt(bed.slice(0, 480000).reduce((a, v) => a + v * v, 0) / 480000);
  let now = 0, plan = Infinity, truth: { at: number; name: string } | null = null, shown = 0, handled = true;
  const result = { good: 0, missed: 0, wrong: 0, early: 0, asked: 0, quiet: 0, lag: [] as number[] };
  const pick = () => strums[Math.floor(r() * strums.length)];
  const hit = (gain: number) => { const s = pick(); playing.push({ x: s.x, at: now, gain, until: Infinity }); return { at: now + 0.03 * RATE, name: s.name }; };
  const db = (v: number) => 10 ** (v / 20);
  const block = new Float32Array(128);
  let step = 0, wait = 3 * RATE;
  taker.room();
  while (result.good + result.missed + result.wrong < COUNT) {
    if (taker.usual === null && taker.state !== "room" && now > wait) {
      if (!step) taker.level();
      for (const p of playing) p.until = now;
      hit(db((r() - 0.5) * 4)); step++; wait = now + 2.5 * RATE;
    }
    if (step !== 99 && taker.usual !== null && now > wait) { step = 99; taker.next(o.way, o.change); shown = now; handled = false; plan = Infinity; }
    if (step === 99) {
      const t = (now - shown) / RATE;
      // Hands move in the gap: damp the old chord (or let it ring), scrape, squeak, bump.
      if (!handled && t > 0.3) {
        handled = true;
        if (!o.ring || r() < 0.3) for (const p of playing) p.until = now + r() * RATE;
        const busy = o.change + 1.2;
        for (let k = 0; k < 4; k++) playing.push({ x: squeak(RATE, 1, 0.06 + r() * 0.2, k + now), at: now + r() * busy * RATE, gain: 0.12 * db(o.hand) * r(), until: Infinity });
        if (r() < 0.6) playing.push({ x: knock(RATE, 1), at: now + r() * busy * RATE, gain: 0.3 * db(o.hand) * r(), until: Infinity });
        const h = hands[Math.floor(r() * hands.length)], from = Math.floor(r() * (h.length - 4 * RATE));
        playing.push({ x: h.slice(from, from + Math.round(busy * RATE)), at: now, gain: 0.4 * db(o.hand), until: Infinity });
        plan = now + (o.change + 0.05 + r() * 2) * RATE;
      }
      if (now >= plan) { for (const p of playing) p.until = Math.min(p.until, now + 0.02 * RATE); truth = hit(db(o.gain[0] + r() * (o.gain[1] - o.gain[0]))); plan = Infinity; }
      // Nothing happened after a strum: that one was missed.
      if (truth && taker.state === "ready" && now > truth.at + RATE) { result.missed++; say(`  missed ${name} ${truth.name}`); taker.next(o.way, o.change); truth = null; shown = now; handled = false; }
    }
    for (let i = 0; i < 128; i++) block[i] = bed[Math.floor((now + i) * 48000 / RATE) % bed.length] * bedGain;
    for (let k = playing.length - 1; k >= 0; k--) {
      const p = playing[k];
      if (p.at > now + 128) continue;
      let live = false;
      for (let i = 0; i < 128; i++) {
        const j = now + i - Math.round(p.at);
        if (j < 0) { live = true; continue; }
        const fade = now + i < p.until ? 1 : 1 - (now + i - p.until) / (0.06 * RATE);
        if (j < p.x.length && fade > 0) { block[i] += p.x[j] * p.gain * fade; live = true; }
      }
      if (!live) playing.splice(k, 1);
    }
    now += 128;
    for (const e of taker.push(block)) {
      if (e.type === "early") result.early++;
      // "That was very quiet": fair enough for the weakest strums, a nuisance when nobody strummed.
      if (e.type === "quiet") { if (truth && now - truth.at < RATE / 2) { result.asked++; taker.next(o.way, o.change); truth = null; shown = now; handled = false; } else result.quiet++; }
      if (e.type === "clipped") { say("  clipped"); taker.next(o.way, o.change); truth = null; shown = now; handled = false; }
      if (e.type === "take") {
        const start = now - e.take.sound.length + e.take.start * RATE, lag = truth ? (start - truth.at) / RATE : Infinity;
        if (Math.abs(lag) < 0.12) { result.good++; result.lag.push(lag); } else { result.wrong++; say(`  false take in ${name}: ${truth ? `${lag.toFixed(2)} s off` : "no strum"}, level ${e.take.level.toFixed(0)} usual ${taker.usual?.toFixed(0)}`); }
        if (e.take.strums.length > 1) (result as Record<string, unknown>).extra = ((result as Record<string, unknown>).extra as number ?? 0) + 1;
        taker.next(o.way, o.change); truth = null; shown = now; handled = false; plan = Infinity;
      }
    }
  }
  const { lag, ...rest } = result, s = lag.sort((a, b) => a - b);
  console.log(name.padEnd(28), JSON.stringify(rest), `onset ${(s[Math.floor(s.length * 0.05)] * 1000).toFixed(0)} to ${(s[Math.floor(s.length * 0.95)] * 1000).toFixed(0)} ms`);
}

const usual: Options = { way: "strum", gain: [-6, 4], ring: false, hand: 0, room: -62, change: 2 };
run("normal", usual);
run("old chord rings on", { ...usual, ring: true });
run("restless hands", { ...usual, ring: true, hand: 8 });
run("noisy room", { ...usual, ring: true, room: -48 });
run("uneven strums", { ...usual, gain: [-11, 7] });
run("soft", { ...usual, way: "soft", gain: [-20, -8], hand: -4 });
run("soft, normal hands", { ...usual, way: "soft", gain: [-20, -8] });
run("picked-level", { ...usual, way: "picked", gain: [-16, -4] });
run("quick changes", { ...usual, ring: true, change: 1.2 });

// The player only fidgets: nothing at all should be taken.
for (const way of ["strum", "soft"] as Way[]) {
  let takes = 0, minutes = 0;
  for (const h of hands) for (const gain of [0.4, 1]) {
    const t = new Taker(RATE);
    t.ear.noise = -62;
    t.usual = -20;
    t.next(way, 1.2);
    for (let i = 0; i + 128 <= h.length; i += 128) for (const e of t.push(h.slice(i, i + 128).map((v) => v * gain))) if (e.type === "take" || e.type === "clipped") { takes++; if (e.type === "take") say(`  ${(i / RATE).toFixed(1)} s in hand file ${hands.indexOf(h)}, ${e.take.level.toFixed(0)} dB`); t.next(way, 1.2); }
    minutes += h.length / RATE / 60;
  }
  console.log(`hand noises only, ${way} (from ${WAYS[way].least} dB): ${takes} takes in ${minutes.toFixed(1)} minutes`);
}
