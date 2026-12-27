// Finds the pitch of one plucked string and which guitar string it is meant to be.

export const STRINGS = [
  { name: "E", place: "thickest", midi: 40 },
  { name: "A", place: "5th", midi: 45 },
  { name: "D", place: "4th", midi: 50 },
  { name: "G", place: "3rd", midi: 55 },
  { name: "B", place: "2nd", midi: 59 },
  { name: "E", place: "thinnest", midi: 64 },
];
/** Cents either side that count as in tune. */
export const CLOSE = 5;

/** Low enough for a slack low E, high enough for a tight high E. */
const LOWEST = 60, HIGHEST = 440;
/** The first repeat this close to the best one is the real period; a later one is an octave down. */
const FIRST = 0.9;
/** How well the sound must repeat itself to be a note at all. */
const CLEAR = 0.9;

/** Seconds of sound to hand to `findPitch`. */
export const WINDOW = 0.093;

/** Pitch in Hz by the McLeod method: slide the sound along itself until it matches. Null when there is no clear note. */
export function findPitch(x: Float32Array, rate: number): number | null {
  const n = x.length, longest = Math.min(Math.ceil(rate / LOWEST) + 1, n >> 1);
  const mean = x.reduce((a, v) => a + v, 0) / n;
  const y = Float32Array.from(x, (v) => v - mean);
  let both = 0;
  for (const v of y) both += 2 * v * v;
  if (both < 1e-7 * n) return null;
  const match = new Float32Array(longest + 1);
  for (let lag = 0; lag <= longest; lag++) {
    if (lag) both -= y[lag - 1] ** 2 + y[n - lag] ** 2;
    let sum = 0;
    for (let i = 0; i + lag < n; i++) sum += y[i] * y[i + lag];
    match[lag] = (2 * sum) / (both || 1);
  }
  // The highest point of each positive hump after the one at zero.
  const tops: number[] = [];
  let lag = 0;
  while (lag <= longest && match[lag] > 0) lag++;
  for (let top = 0; lag < longest; lag++) {
    if (match[lag] > 0 && (!top || match[lag] > match[top])) top = lag;
    if (top && (match[lag] <= 0 || lag === longest - 1)) {
      if (top < longest - 1) tops.push(top);
      top = 0;
    }
  }
  const best = Math.max(...tops.map((t) => match[t]));
  if (!(best >= CLEAR)) return null;
  const at = tops.find((t) => match[t] >= best * FIRST)!;
  // A parabola through three points finds the top between samples.
  const [a, b, c] = [match[at - 1], match[at], match[at + 1]];
  const hz = rate / (at + (a - c) / (2 * (a - 2 * b + c) || 1));
  return hz > LOWEST && hz < HIGHEST ? hz : null;
}

/** The nearest string, and how far off it is in cents (a hundredth of a fret). Minus is low. */
export function nearestString(hz: number) {
  const midi = 69 + 12 * Math.log2(hz / 440);
  let string = 0;
  STRINGS.forEach((s, i) => { if (Math.abs(midi - s.midi) < Math.abs(midi - STRINGS[string].midi)) string = i; });
  return { string, cents: (midi - STRINGS[string].midi) * 100 };
}

export function advice(cents: number) {
  if (Math.abs(cents) <= CLOSE) return "in tune";
  const how = Math.abs(cents) > 40 ? "too" : "a little";
  return cents < 0 ? `${how} low, tighten` : `${how} high, loosen`;
}

/** Steadies the readings and ticks off strings as they come into tune. */
export class Tuner {
  /** What to show; stays up after the note fades. */
  now: { string: number; cents: number } | null = null;
  /** Whether a note is sounding right now. */
  sounding = false;
  done = STRINGS.map(() => false);
  private recent: { t: number; hz: number }[] = [];
  private goodSince = -1;

  hear(t: number, hz: number | null) {
    this.recent = this.recent.filter((r) => t - r.t < 0.35);
    if (hz) this.recent.push({ t, hz });
    const sorted = this.recent.map((r) => r.hz).sort((a, b) => a - b);
    this.sounding = sorted.length >= 3;
    if (!this.sounding) { this.goodSince = -1; return; }
    const next = nearestString(sorted[sorted.length >> 1]);
    if (next.string !== this.now?.string || Math.abs(next.cents) > CLOSE) this.goodSince = -1;
    else if (this.goodSince < 0) this.goodSince = t;
    this.now = next;
    // A string that has drifted off again loses its tick.
    if (this.goodSince >= 0 && t - this.goodSince >= 0.5) this.done[next.string] = true;
    else if (Math.abs(next.cents) > CLOSE * 2) this.done[next.string] = false;
  }
}
