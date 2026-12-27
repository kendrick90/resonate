// Audio features. These must match what the models were trained on:
//   chords: librosa-style constant-Q transform, log(|C| + 1e-6)
//   beats:  torchaudio-style mel spectrogram, log1p(1000 * m)

export const SAMPLE_RATE = 22050;

/** In-place radix-2 complex FFT of a fixed size. */
export class FFT {
  readonly n: number;
  private cos: Float64Array;
  private sin: Float64Array;
  private rev: Uint32Array;

  constructor(n: number) {
    if (n < 2 || n & (n - 1)) throw new Error("FFT size must be a power of two");
    this.n = n;
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = -Math.sin((2 * Math.PI * i) / n);
    }
    this.rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) this.rev[i] = (this.rev[i >> 1] >> 1) | ((i & 1) << (bits - 1));
  }

  run(re: Float64Array, im: Float64Array) {
    const { n, cos, sin, rev } = this;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        const a = re[i]; re[i] = re[j]; re[j] = a;
        const b = im[i]; im[i] = im[j]; im[j] = b;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const a = start + k;
          const b = a + half;
          const xr = re[b] * cos[t] - im[b] * sin[t];
          const xi = re[b] * sin[t] + im[b] * cos[t];
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
        }
      }
    }
  }
}

// ---------------------------------------------------------------- constant-Q

export const CQT_HOP = 2048;
export const CQT_BINS = 144;
export const CQT_FRAME_SECONDS = CQT_HOP / SAMPLE_RATE;
const BINS_PER_OCTAVE = 24;
const FMIN = 32.70319566257483; // C1
const CQT_FFT = 32768; // longest filter (C1) is about 23,300 samples

interface Kernel { start: number; re: Float64Array; im: Float64Array }
let cqtState: { tuning: number; fft: FFT; kernels: Kernel[] } | null = null;

function getCqt(tuning: number) {
  if (cqtState?.tuning === tuning) return cqtState;
  const n = CQT_FFT;
  const fft = new FFT(n);
  const r = 2 ** (1 / BINS_PER_OCTAVE);
  const Q = (r * r + 1) / (r * r - 1);
  const kernels: Kernel[] = [];
  for (let k = 0; k < CQT_BINS; k++) {
    const f = FMIN * 2 ** (k / BINS_PER_OCTAVE + tuning / 12);
    const len = (Q * SAMPLE_RATE) / f;
    const lo = Math.floor(-len / 2);
    const count = Math.floor(len / 2) - lo;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    let sum = 0;
    for (let i = 0; i < count; i++) sum += 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / count);
    // L1-normalised window, then librosa's scale=True divides by sqrt(length).
    const gain = 1 / (sum * Math.sqrt(len));
    for (let i = 0; i < count; i++) {
      const w = (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / count)) * gain * len;
      const phase = (2 * Math.PI * f * (lo + i)) / SAMPLE_RATE;
      const at = (n / 2 + lo + i) % n;
      re[at] = w * Math.cos(phase);
      im[at] = w * Math.sin(phase);
    }
    fft.run(re, im);
    // Keep only the narrow band of the spectrum where this filter lives.
    let peak = 0;
    for (let i = 0; i < n / 2; i++) peak = Math.max(peak, Math.hypot(re[i], im[i]));
    const cut = peak * 1e-3;
    let a = 0;
    let b = n / 2;
    while (Math.hypot(re[a], im[a]) < cut) a++;
    while (Math.hypot(re[b], im[b]) < cut) b--;
    kernels.push({ start: a, re: re.slice(a, b + 1), im: im.slice(a, b + 1) });
  }
  // By Parseval, sum(x * conj(h)) = sum(X * conj(H)) / n.
  for (const k of kernels) for (let i = 0; i < k.re.length; i++) { k.re[i] /= n; k.im[i] /= n; }
  return (cqtState = { tuning, fft, kernels });
}

/** How far the recording sits from A = 440, in semitones (-0.5 to 0.5), to the nearest 0.05. */
export function estimateTuning(audio: Float32Array) {
  const n = 8192;
  const fft = new FFT(n);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const mag = new Float64Array(n / 2);
  const step = Math.max(n / 2, Math.floor(audio.length / 400));
  const lo = Math.ceil((110 * n) / SAMPLE_RATE);
  const hi = Math.floor((1800 * n) / SAMPLE_RATE);
  let x = 0;
  let y = 0;
  for (let o = 0; o + n <= audio.length; o += step) {
    for (let i = 0; i < n; i++) {
      re[i] = audio[o + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
      im[i] = 0;
    }
    fft.run(re, im);
    let top = 0;
    for (let k = lo - 1; k <= hi + 1; k++) { mag[k] = Math.hypot(re[k], im[k]); top = Math.max(top, mag[k]); }
    for (let k = lo; k <= hi; k++) {
      if (mag[k] < top * 0.1 || mag[k] <= mag[k - 1] || mag[k] < mag[k + 1]) continue;
      const a = Math.log(mag[k - 1] + 1e-12), b = Math.log(mag[k] + 1e-12), c = Math.log(mag[k + 1] + 1e-12);
      const f = ((k + (a - c) / (2 * (a - 2 * b + c))) * SAMPLE_RATE) / n;
      // Average the offsets as angles, so +0.49 and -0.49 count as neighbours.
      const angle = 2 * Math.PI * 12 * Math.log2(f / 440);
      x += mag[k] * Math.cos(angle);
      y += mag[k] * Math.sin(angle);
    }
  }
  return Math.round((Math.atan2(y, x) / (2 * Math.PI)) * 20) / 20 || 0;
}

/** Log constant-Q spectrogram, row-major [frames, 144]. */
export function logCqt(audio: Float32Array, onProgress?: (p: number) => void, tuning = 0) {
  const { fft, kernels } = getCqt(tuning);
  const n = CQT_FFT;
  const frames = Math.floor(audio.length / CQT_HOP) + 1;
  const out = new Float32Array(frames * CQT_BINS);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  // Two real frames share one complex FFT.
  for (let t = 0; t < frames; t += 2) {
    const o1 = t * CQT_HOP - n / 2;
    const o2 = o1 + CQT_HOP;
    for (let i = 0; i < n; i++) {
      re[i] = audio[o1 + i] ?? 0;
      im[i] = audio[o2 + i] ?? 0;
    }
    fft.run(re, im);
    for (let k = 0; k < CQT_BINS; k++) {
      const h = kernels[k];
      let r1 = 0, i1 = 0, r2 = 0, i2 = 0;
      for (let j = 0; j < h.re.length; j++) {
        const p = h.start + j;
        const q = (n - p) % n;
        const ar = (re[p] + re[q]) / 2, ai = (im[p] - im[q]) / 2;
        const br = (im[p] + im[q]) / 2, bi = (re[q] - re[p]) / 2;
        const hr = h.re[j], hi = h.im[j];
        r1 += ar * hr + ai * hi; i1 += ai * hr - ar * hi;
        r2 += br * hr + bi * hi; i2 += bi * hr - br * hi;
      }
      out[t * CQT_BINS + k] = Math.log(Math.hypot(r1, i1) + 1e-6);
      if (t + 1 < frames) out[(t + 1) * CQT_BINS + k] = Math.log(Math.hypot(r2, i2) + 1e-6);
    }
    if (onProgress && t % 64 === 0) onProgress(t / frames);
  }
  return { data: out, frames };
}

// ----------------------------------------------------- fine constant-Q (second chord model)

export const FINE_HOP = 512;
export const FINE_BINS = 252; // 7 octaves from C1, 36 bins each
const FINE_FFT = 1024;
const OCTAVE = 36;
const OCTAVES = FINE_BINS / OCTAVE;

/** Halve the sample rate, keeping sample 0 in place. */
function halve(x: Float32Array) {
  const taps = 31, mid = 15;
  const h = Float64Array.from({ length: taps }, (_, i) => {
    const d = i - mid;
    const sinc = d ? Math.sin((Math.PI * d) / 2) / (Math.PI * d) : 0.5;
    return sinc * (0.42 + 0.5 * Math.cos((Math.PI * d) / (mid + 1)) + 0.08 * Math.cos((2 * Math.PI * d) / (mid + 1)));
  });
  const gain = h.reduce((a, b) => a + b, 0);
  const out = new Float32Array(Math.ceil(x.length / 2));
  for (let m = 0; m < out.length; m++) {
    let s = 0;
    for (let i = 0; i < taps; i++) s += h[i] * (x[2 * m + i - mid] ?? 0);
    out[m] = s / gain;
  }
  return out;
}

/**
 * Constant-Q magnitudes, row-major [frames, 252]. Each octave down runs at half the sample rate, so one small set of
 * filters serves all seven.
 */
export function fineCqt(audio: Float32Array, tuning = 0) {
  const n = FINE_FFT;
  const fft = new FFT(n);
  const r = 2 ** (1 / OCTAVE);
  const Q = (r * r + 1) / (r * r - 1);
  const top = FMIN * 2 ** (OCTAVES - 1);
  const kernels = Array.from({ length: OCTAVE }, (_, k) => {
    const f = top * 2 ** (k / OCTAVE + tuning / 12);
    const len = (Q * SAMPLE_RATE) / f;
    const lo = Math.floor(-len / 2);
    const count = Math.floor(len / 2) - lo;
    const re = new Float64Array(n), im = new Float64Array(n);
    let sum = 0;
    for (let i = 0; i < count; i++) sum += 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / count);
    for (let i = 0; i < count; i++) {
      const w = ((0.5 - 0.5 * Math.cos((2 * Math.PI * i) / count)) * Math.sqrt(len)) / sum / n;
      const phase = (2 * Math.PI * f * (lo + i)) / SAMPLE_RATE;
      re[n / 2 + lo + i] = w * Math.cos(phase);
      im[n / 2 + lo + i] = w * Math.sin(phase);
    }
    fft.run(re, im);
    let peak = 0;
    for (let i = 0; i < n / 2; i++) peak = Math.max(peak, Math.hypot(re[i], im[i]));
    let a = 1, b = n / 2 - 1;
    while (Math.hypot(re[a], im[a]) < peak * 1e-3) a++;
    while (Math.hypot(re[b], im[b]) < peak * 1e-3) b--;
    return { start: a, re: re.slice(a, b + 1), im: im.slice(a, b + 1) };
  });
  const frames = Math.floor(audio.length / FINE_HOP) + 1;
  const out = new Float32Array(frames * FINE_BINS);
  const re = new Float64Array(n), im = new Float64Array(n);
  let x = audio;
  for (let octave = OCTAVES - 1, hop = FINE_HOP; octave >= 0; octave--, hop /= 2) {
    const scale = Math.sqrt(FINE_HOP / hop);
    for (let t = 0; t < frames; t += 2) {
      const o1 = t * hop - n / 2, o2 = o1 + hop;
      for (let i = 0; i < n; i++) {
        re[i] = x[o1 + i] ?? 0;
        im[i] = x[o2 + i] ?? 0;
      }
      fft.run(re, im);
      for (let k = 0; k < OCTAVE; k++) {
        const h = kernels[k];
        let r1 = 0, i1 = 0, r2 = 0, i2 = 0;
        for (let j = 0; j < h.re.length; j++) {
          const p = h.start + j, q = n - p;
          const ar = (re[p] + re[q]) / 2, ai = (im[p] - im[q]) / 2;
          const br = (im[p] + im[q]) / 2, bi = (re[q] - re[p]) / 2;
          const hr = h.re[j], hi = h.im[j];
          r1 += ar * hr + ai * hi; i1 += ai * hr - ar * hi;
          r2 += br * hr + bi * hi; i2 += bi * hr - br * hi;
        }
        const at = t * FINE_BINS + octave * OCTAVE + k;
        out[at] = Math.hypot(r1, i1) * scale;
        if (t + 1 < frames) out[at + FINE_BINS] = Math.hypot(r2, i2) * scale;
      }
    }
    if (octave) x = halve(x);
  }
  return { data: out, frames };
}

// ----------------------------------------------------------------------- mel

export const MEL_BINS = 128;
export const MEL_FPS = 50;
const MEL_FFT = 1024;
const MEL_HOP = 441;

const hzToMel = (f: number) => (f < 1000 ? (3 * f) / 200 : 15 + (Math.log(f / 1000) * 27) / Math.log(6.4));
const melToHz = (m: number) => (m < 15 ? (200 * m) / 3 : 1000 * Math.exp(((m - 15) * Math.log(6.4)) / 27));

/** Log mel spectrogram, row-major [frames, 128]. */
export function logMel(audio: Float32Array) {
  const n = MEL_FFT;
  const fft = new FFT(n);
  const win = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  const m0 = hzToMel(30);
  const m1 = hzToMel(11000);
  const pts = Array.from({ length: MEL_BINS + 2 }, (_, i) => melToHz(m0 + ((m1 - m0) * i) / (MEL_BINS + 1)));
  const filters = Array.from({ length: MEL_BINS }, (_, m) => {
    const w: [number, number][] = [];
    for (let k = 0; k <= n / 2; k++) {
      const f = (k * 11025) / (n / 2);
      const v = Math.min((f - pts[m]) / (pts[m + 1] - pts[m]), (pts[m + 2] - f) / (pts[m + 2] - pts[m + 1]));
      if (v > 0) w.push([k, v]);
    }
    return w;
  });
  const frames = Math.floor(audio.length / MEL_HOP) + 1;
  const out = new Float32Array(frames * MEL_BINS);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const mag = new Float64Array(n / 2 + 1);
  const last = audio.length - 1;
  for (let t = 0; t < frames; t++) {
    const o = t * MEL_HOP - n / 2;
    for (let i = 0; i < n; i++) {
      let p = o + i;
      if (p < 0) p = -p; // reflect padding
      if (p > last) p = 2 * last - p;
      re[i] = (audio[p] ?? 0) * win[i];
      im[i] = 0;
    }
    fft.run(re, im);
    for (let k = 0; k <= n / 2; k++) mag[k] = Math.hypot(re[k], im[k]) / Math.sqrt(n);
    for (let m = 0; m < MEL_BINS; m++) {
      let s = 0;
      for (const [k, v] of filters[m]) s += mag[k] * v;
      out[t * MEL_BINS + m] = Math.log1p(1000 * s);
    }
  }
  return { data: out, frames };
}
