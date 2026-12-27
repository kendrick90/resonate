// Made-up guitar sounds for the tests.

/** The same random numbers every run. */
export function random(seed = 1) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function noise(seconds: number, rate: number, level: number, seed = 1) {
  const r = random(seed);
  return Float32Array.from({ length: Math.round(seconds * rate) }, () => (r() * 2 - 1) * level);
}

/** One plucked string: a stack of harmonics, the higher ones dying first. */
export function pluck(hz: number, seconds: number, rate: number, harmonics = [1, 0.8, 0.5, 0.4, 0.25, 0.15, 0.1]) {
  const total = harmonics.reduce((a, v) => a + v, 0);
  return Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => {
    const t = i / rate;
    return harmonics.reduce((a, v, k) => a + v * Math.exp(-t * (0.8 + 0.7 * k)) * Math.sin(2 * Math.PI * hz * (k + 1) * t + k * 1.3), 0) * Math.min(1, t / 0.002) * 0.7 / total;
  });
}

/** A whole chord, the strings hit one after another. */
export function strum(frets: number[], seconds: number, rate: number, gain = 1, gap = 0.012) {
  const out = new Float32Array(Math.round(seconds * rate));
  let n = 0;
  frets.forEach((f, s) => {
    if (f < 0) return;
    const at = Math.round(n++ * gap * rate);
    pluck(440 * 2 ** (([40, 45, 50, 55, 59, 64][s] + f - 69) / 12), seconds - at / rate, rate).forEach((v, i) => { if (at + i < out.length) out[at + i] += v * gain * 0.5; });
  });
  return out;
}

/** A finger sliding along a wound string. */
export function squeak(rate: number, gain = 0.2, seconds = 0.12, seed = 5) {
  const r = random(seed);
  let phase = 0;
  return Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => {
    const p = i / (seconds * rate);
    phase += (2 * Math.PI * (1500 + 1800 * p)) / rate;
    return (Math.sin(phase) + (r() - 0.5)) * Math.sin(Math.PI * p) * gain;
  });
}

/** A knuckle on the wood. */
export const knock = (rate: number, gain = 0.4) =>
  Float32Array.from({ length: Math.round(0.2 * rate) }, (_, i) => Math.sin((2 * Math.PI * 105 * i) / rate) * Math.exp((-i / rate) * 45) * gain);

export function mix(into: Float32Array, sound: Float32Array, at: number, gain = 1) {
  const from = Math.round(at);
  for (let i = 0; i < sound.length && from + i < into.length; i++) into[from + i] += sound[i] * gain;
}
