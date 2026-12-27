// Hears strums in a stream of microphone sound, whatever the block size. All loudness is in dB, all times are sample counts.

/** Loudness is measured 100 times a second. */
const HOPS = 100;
/** A strum must stand out this far above the moment before it. */
const RISE = 5;
/** It is judged this many hops after it starts, once it is clear that it rings. */
const JUDGE = 30;
/** Anything this close to the room noise is ignored. */
const ABOVE_NOISE = 12;
/** Strings put nearly all their sound into a few narrow notes. Rustling, speech and dishes spread it out. Real strums score 0.98 and up, 99 in 100 of them over this. */
const TUNEFUL = 0.93;
/** Strings ring evenly; a run of knocks falls away further than this in between. */
const GAP = 12;
/** A bump on the guitar's body is one low boom; strings always have something above 250 Hz too. */
const BRIGHT = 0.0015;

export interface Strum {
  /** Sample at which it starts. */
  at: number;
  /** How loud it rings, 60 to 300 ms after it starts. */
  level: number;
  /** How loud it was just before: the last chord ringing on, or the room. */
  before: number;
}

const db = (power: number) => 10 * Math.log10(power + 1e-12);

export class Ear {
  readonly rate: number;
  readonly hop: number;
  /** Samples heard so far. */
  at = 0;
  /** Loudness of the room with nobody playing. */
  noise = -70;
  /** Loudness of every hop so far, newest last; `first` is the number of the oldest one kept. */
  levels: number[] = [];
  first = 0;

  /** The last half second of the filtered sound, thinned to about 4 kHz. */
  private thin: Float32Array;
  private thinAt = 0;
  private every: number;
  private lows: [number, number, number, number];
  private f = [0, 0, 0, 0];
  private sum = 0;
  private count = 0;
  private start = -1;
  private before = 0;
  private peak = 0;

  constructor(rate: number) {
    this.rate = rate;
    this.hop = Math.round(rate / HOPS);
    this.every = Math.round(rate / 4000);
    this.thin = new Float32Array(Math.round(rate / this.every / 2));
    // Keep 70 to 900 Hz: the body of a chord. Finger squeaks sit above it, rumble below.
    const k = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);
    this.lows = [k(70), k(900), k(900), k(900)];
  }

  /** Loudness of hops `from` to `to`, counted from the start of listening. */
  loud(from: number, to: number) {
    let sum = 0, n = 0;
    for (let i = Math.max(from, this.first); i < to && i - this.first < this.levels.length; i++, n++) sum += 10 ** (this.levels[i - this.first] / 10);
    return n ? db(sum / n) : -120;
  }

  /** Feed the next sound. Returns the strums that have just been confirmed, about 0.3 s after they began. */
  push(x: Float32Array): Strum[] {
    const found: Strum[] = [], f = this.f, k = this.lows;
    for (const v of x) {
      f[0] += (v - f[0]) * k[0];
      f[1] += (v - f[0] - f[1]) * k[1];
      f[2] += (f[1] - f[2]) * k[2];
      f[3] += (f[2] - f[3]) * k[3];
      this.sum += f[3] * f[3];
      if (this.at++ % this.every === 0) { this.thin[this.thinAt] = f[3]; this.thinAt = (this.thinAt + 1) % this.thin.length; }
      if (++this.count < this.hop) continue;
      this.levels.push(db(this.sum / this.count));
      this.sum = this.count = 0;
      const s = this.judge();
      if (s) found.push(s);
      if (this.levels.length > 12000) { this.levels.splice(0, 6000); this.first += 6000; }
    }
    return found;
  }

  private judge(): Strum | null {
    const now = this.first + this.levels.length - 1;
    const level = this.levels[this.levels.length - 1];
    const quietest = Math.min(...this.levels.slice(-9, -1));
    const leap = level - quietest >= RISE && level > this.noise + ABOVE_NOISE;
    if (leap && this.start < 0) { this.start = this.climb(now, quietest); this.before = quietest; this.peak = level; }
    if (this.start < 0) return null;
    if (level > this.peak) {
      // Still getting louder: what came first may have been a finger noise, so look again for where the climb began.
      const start = this.climb(now, this.before);
      if (start > this.start + 8) { this.start = start; this.before = Math.min(...this.levels.slice(start - this.first - 8, start - this.first)); }
      this.peak = level;
    }
    if (now - this.start < JUDGE) return null;
    const { start, before } = this;
    this.start = -1;
    const ring = this.loud(start + 6, now), tail = this.loud(start + 15, now);
    // Knocks, squeaks and damped strings die at once; strings ring on.
    if (tail < this.peak - 16 || ring < before + RISE || ring < this.noise + ABOVE_NOISE) return null;
    const last = this.levels.slice(-15).sort((a, b) => a - b);
    if (last[14] - last[3] > GAP) return null;
    const { tone, bright } = this.colour((JUDGE - 6) / HOPS);
    if (tone < TUNEFUL || bright < BRIGHT) return null;
    return { at: start * this.hop, level: ring, before };
  }

  /** Splits the last `seconds` into frequencies: how much of the sound is in the strongest fifth of them, and how much is above 250 Hz. */
  private colour(seconds: number) {
    const rate = this.rate / this.every, n = Math.round(seconds * rate), power: number[] = [];
    let bright = 0;
    for (let hz = 70; hz < 900; hz += 1 / seconds) {
      let re = 0, im = 0;
      const w = (2 * Math.PI * hz) / rate;
      for (let i = 0; i < n; i++) {
        const v = this.thin[(this.thinAt - n + i + this.thin.length) % this.thin.length] * (1 - Math.cos((2 * Math.PI * i) / n));
        re += v * Math.cos(w * i);
        im += v * Math.sin(w * i);
      }
      power.push(re * re + im * im);
      if (hz > 250) bright += re * re + im * im;
    }
    power.sort((a, b) => b - a);
    const sum = (v: number[]) => v.reduce((a, x) => a + x, 0);
    const all = sum(power) || 1;
    return { tone: sum(power.slice(0, power.length / 5)) / all, bright: bright / all };
  }

  /** Back from a loud hop to the first one that belongs to the same burst. */
  private climb(hop: number, before: number) {
    const foot = Math.max(before + 2, this.level(hop) - 14);
    while (this.level(hop - 1) > foot) hop--;
    return hop;
  }

  private level(hop: number) {
    return this.levels[hop - this.first] ?? -120;
  }

  /** Where the sound rises fastest between two samples, or null when nothing much happens there. */
  attack(from: number, to: number) {
    let best = 4, at: number | null = null;
    for (let h = Math.ceil(from / this.hop); h * this.hop < to; h++) {
      const rise = Math.max(this.level(h), this.level(h + 1)) - Math.max(this.level(h - 1), this.level(h - 2));
      if (rise > best) { best = rise; at = h * this.hop; }
    }
    return at;
  }
}

/** Samples stuck at the top: four or more the same in a row, near full scale or at a loud flat ceiling. */
export function clipped(x: Float32Array) {
  let total = 0, run = 1;
  for (let i = 1; i <= x.length; i++) {
    const a = Math.abs(x[i]);
    if (i < x.length && (a >= 0.985 ? Math.abs(x[i - 1]) >= 0.985 : a > 0.3 && Math.abs(x[i] - x[i - 1]) < 5e-5)) run++;
    else { if (run >= 4) total += run; run = 1; }
  }
  return total;
}

export const peakOf = (x: Float32Array) => x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
export { db };
