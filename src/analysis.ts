import { CQT_BINS, CQT_FRAME_SECONDS, CQT_HOP, FINE_BINS, FINE_HOP, MEL_BINS, MEL_FPS, estimateTuning, fineCqt, logCqt, logMel } from "./dsp.ts";

/** Runs one model batch: flat input in, named flat outputs back. */
export type Run = (input: Float32Array, dims: number[]) => Promise<Record<string, Float32Array>>;

export const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const QUALITIES = ["min", "maj", "dim", "aug", "min6", "maj6", "min7", "minmaj7", "maj7", "7", "dim7", "hdim7", "sus2", "sus4"] as const;
const SUFFIX = ["m", "", "dim", "aug", "m6", "6", "m7", "m(maj7)", "maj7", "7", "dim7", "m7b5", "sus2", "sus4"];
const TONES = [[0, 3, 7], [0, 4, 7], [0, 3, 6], [0, 4, 8], [0, 3, 7, 9], [0, 4, 7, 9], [0, 3, 7, 10], [0, 3, 7, 11], [0, 4, 7, 11], [0, 4, 7, 10], [0, 3, 6, 9], [0, 3, 6, 10], [0, 2, 7], [0, 5, 7]];
const Q = QUALITIES.length;
export const CLASSES = 170;
export const UNKNOWN = 168;
export const NO_CHORD = 169;

export const chordRoot = (c: number) => Math.floor(c / Q);
export const chordQuality = (c: number) => c % Q;
export const chordTones = (c: number) => (c >= UNKNOWN ? [] : TONES[chordQuality(c)].map((t) => (t + chordRoot(c)) % 12));

const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
export const noteName = (pc: number, flats = false) => (flats ? FLATS : NOTES)[((pc % 12) + 12) % 12];
export function chordName(c: number, flats = false) {
  if (c >= UNKNOWN) return "";
  return noteName(chordRoot(c), flats) + SUFFIX[chordQuality(c)];
}
export function transpose(c: number, by: number) {
  return c >= UNKNOWN ? c : ((((chordRoot(c) + by) % 12) + 12) % 12) * Q + chordQuality(c);
}
/** Reduce a chord to plain major or minor. */
export function simplify(c: number) {
  if (c >= UNKNOWN) return c;
  const minor = TONES[chordQuality(c)].includes(3);
  return chordRoot(c) * Q + (minor ? 0 : 1);
}

// -------------------------------------------------------------------- chords

const SEQ = 108;
const BATCH = 16;
export const LIVE_SECONDS = SEQ * CQT_FRAME_SECONDS;

/** Per-frame log-probabilities, [frames, 170]. */
export async function chordLogProbs(cqt: { data: Float32Array; frames: number }, run: Run, onProgress?: (p: number) => void) {
  const { data, frames } = cqt;
  const windows = Math.ceil(frames / SEQ);
  const out = new Float32Array(frames * CLASSES);
  for (let w = 0; w < windows; w += BATCH) {
    const input = new Float32Array(BATCH * SEQ * CQT_BINS);
    input.set(data.subarray(w * SEQ * CQT_BINS, Math.min(frames, (w + BATCH) * SEQ) * CQT_BINS));
    const { logits } = await run(input, [BATCH, SEQ, CQT_BINS]);
    const end = Math.min(frames, (w + BATCH) * SEQ);
    for (let t = w * SEQ; t < end; t++) {
      const o = (t - w * SEQ) * CLASSES;
      let max = -Infinity;
      for (let k = 0; k < CLASSES; k++) max = Math.max(max, logits[o + k]);
      let sum = 0;
      for (let k = 0; k < CLASSES; k++) sum += Math.exp(logits[o + k] - max);
      const norm = max + Math.log(sum);
      for (let k = 0; k < CLASSES; k++) out[t * CLASSES + k] = logits[o + k] - norm;
    }
    onProgress?.(Math.min(1, (w + BATCH) / windows));
  }
  return out;
}

/** Average level of the spectrograms the chord model was trained on. */
const MODEL_LEVEL = -2.228;
/** Extra evidence "no chord" needs while music is playing. */
const SILENCE_COST = 2;
/** How far below the song's usual loudness (natural log of power) counts as quiet; about 26 dB. */
const QUIET = 6;

/**
 * Chord evidence for a whole song. The model tends to call soft or choppy playing "no chord", so the song is
 * brought to the level it expects, heard twice with windows half a step apart, and "no chord" has to win clearly
 * unless the music really has gone quiet. `second` is the other model's evidence, blended in when there is some.
 */
export async function songLogProbs(audio: Float32Array, cqt: { data: Float32Array; frames: number }, run: Run, onProgress?: (p: number) => void, second?: Float32Array) {
  const { data, frames } = cqt;
  let level = 0;
  for (const v of data) level += v / data.length;
  const out = new Float32Array(frames * CLASSES);
  const offsets = [0, SEQ / 2];
  for (const [pass, offset] of offsets.entries()) {
    const n = Math.ceil((frames + offset) / SEQ) * SEQ;
    const input = new Float32Array(n * CQT_BINS);
    for (let t = 0; t < n; t++) {
      // Mirror the song at both ends; blank padding would sound like loud noise to the model.
      let from = Math.abs(t - offset);
      if (from >= frames) from = 2 * frames - 2 - from;
      from = Math.min(frames - 1, Math.max(0, from));
      for (let k = 0; k < CQT_BINS; k++) input[t * CQT_BINS + k] = data[from * CQT_BINS + k] - level + MODEL_LEVEL;
    }
    const logp = await chordLogProbs({ data: input, frames: n }, run, (p) => onProgress?.((pass + p) / offsets.length));
    for (let i = 0; i < out.length; i++) out[i] += logp[offset * CLASSES + i] / offsets.length;
  }
  if (second) for (let i = 0; i < out.length; i++) out[i] = (1 - SECOND_WEIGHT) * Math.max(FLOOR, out[i]) + SECOND_WEIGHT * Math.max(FLOOR, second[i]);
  const loud = frameLoudness(audio, frames);
  const usual = [...loud].sort((a, b) => a - b)[Math.floor(frames * 0.7)];
  for (let t = 0; t < frames; t++) if (loud[t] >= usual - QUIET) out[t * CLASSES + NO_CHORD] -= SILENCE_COST;
  return out;
}

/** Share of the say the second model gets. */
const SECOND_WEIGHT = 0.6;
/** Neither model may rule a chord out completely. */
const FLOOR = -12;
/** Longest stretch the second model hears at once (about 93 s), and how much neighbouring stretches share. */
const STRETCH = 4000;
const SHARED = 400;

// Where each of our chord qualities sits in the second model's answers: triad family, then seventh (-1 = any).
const TRIAD = { maj: 1, min: 13, sus4: 25, sus2: 37, dim: 49, aug: 61 };
const SECOND: [number, number][] = [
  [TRIAD.min, 0], [TRIAD.maj, 0], [TRIAD.dim, 0], [TRIAD.aug, -1], [TRIAD.min, 0], [TRIAD.maj, 0], [TRIAD.min, 2],
  [TRIAD.min, 1], [TRIAD.maj, 1], [TRIAD.maj, 2], [TRIAD.dim, 3], [TRIAD.dim, 2], [TRIAD.sus2, -1], [TRIAD.sus4, -1],
];
/** The second model has no sixth chords, so they get the plain chord's score less this. */
const NO_SIXTHS = 3;

/** The second chord model's evidence, on the first model's frames and chord list: [frames, 170]. */
export async function secondLogProbs(audio: Float32Array, frames: number, tuning: number, run: Run, onProgress?: (p: number) => void, fine = fineCqt(audio, tuning)) {
  const triad = new Float32Array(fine.frames * 73), seventh = new Float32Array(fine.frames * 4);
  for (let from = 0, heard = 0; heard < fine.frames;) {
    const to = Math.min(fine.frames, from + STRETCH);
    const r = await run(fine.data.slice(from * FINE_BINS, to * FINE_BINS), [1, to - from, FINE_BINS]);
    // Change over in the middle of the shared part, where both stretches have heard enough on either side.
    const skip = Math.floor((heard - from) / 2);
    triad.set(r.triad.subarray(skip * 73, (to - from) * 73), (from + skip) * 73);
    seventh.set(r.seventh.subarray(skip * 4, (to - from) * 4), (from + skip) * 4);
    onProgress?.(to / fine.frames);
    heard = to;
    // The last stretch reaches back to full length, so it never has to judge a short scrap on its own.
    from = Math.max(0, Math.min(to - SHARED, fine.frames - STRETCH));
  }
  const step = CQT_HOP / FINE_HOP;
  const out = new Float32Array(frames * CLASSES);
  for (let t = 0; t < frames; t++) {
    const o = t * CLASSES;
    const a = Math.max(0, Math.min(fine.frames - 1, step * t - step / 2)), b = Math.min(fine.frames, step * t + step / 2);
    for (let f = a; f < b; f++) {
      const n = b - a;
      const tri = (k: number) => Math.log(triad[f * 73 + k] + 1e-9) / n;
      const sev = (k: number) => (k < 0 ? 0 : Math.log(seventh[f * 4 + k] + 1e-9) / n);
      for (let root = 0; root < 12; root++) for (let q = 0; q < Q; q++) out[o + root * Q + q] += tri(SECOND[q][0] + root) + sev(SECOND[q][1]);
      out[o + NO_CHORD] += tri(0);
    }
    for (let root = 0; root < 12; root++) for (const q of [4, 5]) out[o + root * Q + q] -= NO_SIXTHS;
    out[o + UNKNOWN] = -25;
    let sum = 0;
    for (let k = 0; k < CLASSES; k++) sum += Math.exp(out[o + k]);
    for (let k = 0; k < CLASSES; k++) out[o + k] -= Math.log(sum);
  }
  return out;
}

function frameLoudness(audio: Float32Array, frames: number) {
  return Float64Array.from({ length: frames }, (_, t) => {
    let e = 0;
    for (let i = Math.max(0, (t - 1) * CQT_HOP); i < Math.min(audio.length, (t + 1) * CQT_HOP); i++) e += audio[i] ** 2;
    return Math.log(e / (2 * CQT_HOP) + 1e-12);
  });
}

// --------------------------------------------------------------------- beats

const CHUNK = 1500;
const BORDER = 6;

export interface Beat { time: number; /** 1 = first beat of the bar */ pos: number }

export async function beatLogits(mel: { data: Float32Array; frames: number }, run: Run, onProgress?: (p: number) => void) {
  const { data, frames } = mel;
  const step = CHUNK - 2 * BORDER;
  const starts: number[] = [];
  for (let s = -BORDER; s < frames - BORDER; s += step) starts.push(s);
  if (frames > step) starts[starts.length - 1] = frames - (CHUNK - BORDER);
  const beat = new Float32Array(frames).fill(-1000);
  const down = new Float32Array(frames).fill(-1000);
  // Later chunks first, so the earlier chunk wins where two overlap.
  for (let i = starts.length - 1; i >= 0; i--) {
    const s = starts[i];
    const input = new Float32Array(CHUNK * MEL_BINS);
    const a = Math.max(0, s);
    input.set(data.subarray(a * MEL_BINS, Math.min(frames, s + CHUNK) * MEL_BINS), (a - s) * MEL_BINS);
    const r = await run(input, [1, CHUNK, MEL_BINS]);
    for (let j = BORDER; j < CHUNK - BORDER; j++) {
      const t = s + j;
      if (t >= 0 && t < frames) { beat[t] = r.beat[j]; down[t] = r.downbeat[j]; }
    }
    onProgress?.((starts.length - i) / starts.length);
  }
  return { beat, down };
}

function peaks(x: Float32Array) {
  const hits: number[] = [];
  for (let t = 0; t < x.length; t++) {
    if (x[t] <= 0) continue;
    let top = true;
    for (let d = -3; d <= 3; d++) if (x[t + d] > x[t]) top = false;
    if (!top) continue;
    if (hits.length && t - hits[hits.length - 1] <= 1) hits[hits.length - 1] = (hits[hits.length - 1] + t) / 2;
    else hits.push(t);
  }
  return hits.map((t) => t / MEL_FPS);
}

export const median = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)];

export function trackBeats(logits: { beat: Float32Array; down: Float32Array }, duration: number) {
  let times = peaks(logits.beat);
  if (times.length < 4) {
    // Free time or no pulse: fall back to a plain half-second grid.
    times = [];
    for (let t = 0; t < duration; t += 0.5) times.push(t);
    return { beats: times.map((time, i) => ({ time, pos: (i % 4) + 1 })), bpm: 0, beatsPerBar: 4 };
  }
  // Beats land on a 20 ms grid, so average the typical gaps instead of taking one.
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  const mid = median(gaps);
  const typical = gaps.filter((g) => Math.abs(g - mid) < mid * 0.15);
  const gap = typical.reduce((a, g) => a + g, 0) / typical.length;
  // Carry the pulse through breaks and out to both ends of the song.
  const full: number[] = [];
  for (let t = times[0] - gap; t > -gap * 0.25; t -= gap) full.unshift(Math.max(0, t));
  for (let i = 0; i < times.length; i++) {
    full.push(times[i]);
    const next = times[i + 1] ?? duration;
    const local = times[i + 1] === undefined ? gap : (next - times[i]) / Math.max(1, Math.round((next - times[i]) / gap));
    for (let t = times[i] + local; t < next - local * 0.5; t += local) full.push(t);
  }
  const downs = new Set<number>();
  for (const d of peaks(logits.down)) {
    let best = 0;
    full.forEach((t, i) => { if (Math.abs(t - d) < Math.abs(full[best] - d)) best = i; });
    if (Math.abs(full[best] - d) < gap / 2) downs.add(best);
  }
  const idx = [...downs].sort((a, b) => a - b);
  const counts = new Map<number, number>();
  for (let i = 1; i < idx.length; i++) {
    const n = idx[i] - idx[i - 1];
    if (n >= 2 && n <= 12) counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  const beatsPerBar = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 4;
  // Best steady count through the song. Restarting the bar early costs a lot, so one
  // stray downbeat can't break a bar, but a real change of count still gets through.
  const RESTART = 9;
  let score = new Float64Array(beatsPerBar);
  const back: number[][] = [];
  full.forEach((time, i) => {
    const f = Math.round(time * MEL_FPS);
    let l = -8;
    for (let d = -2; d <= 2; d++) l = Math.max(l, Math.min(8, logits.down[f + d] ?? -8));
    const isDown = -Math.log1p(Math.exp(-l));
    const notDown = -Math.log1p(Math.exp(l));
    const next = new Float64Array(beatsPerBar);
    const from: number[] = [];
    const best = score.indexOf(Math.max(...score));
    for (let p = 0; p < beatsPerBar; p++) {
      let prev = (p + beatsPerBar - 1) % beatsPerBar;
      let s = score[prev];
      if (p === 0 && i > 0 && score[best] - RESTART > s) { prev = best; s = score[best] - RESTART; }
      next[p] = s + (p === 0 ? isDown : notDown);
      from.push(prev);
    }
    score = next;
    back.push(from);
  });
  const beats: Beat[] = [];
  let p = score.indexOf(Math.max(...score));
  for (let i = full.length - 1; i >= 0; i--) {
    beats.unshift({ time: full[i], pos: p + 1 });
    p = back[i][p];
  }
  return { beats, bpm: 60 / gap, beatsPerBar };
}

// ------------------------------------------------------- one chord per beat

/** Best chord path over the beats. Changing chord costs something, less on beat 1. */
export function chordsPerBeat(logp: Float32Array, beats: Beat[], duration: number, simple = false, changeCost = 1.5) {
  const frames = logp.length / CLASSES;
  const n = beats.length;
  const score = new Float64Array(CLASSES);
  const back: Int16Array[] = [];
  for (let i = 0; i < n; i++) {
    const end = beats[i + 1]?.time ?? duration;
    const a = Math.min(frames - 1, Math.max(0, Math.round(beats[i].time / CQT_FRAME_SECONDS)));
    const b = Math.min(frames, Math.max(a + 1, Math.round(end / CQT_FRAME_SECONDS)));
    const emit = new Float64Array(CLASSES);
    for (let t = a; t < b; t++) for (let k = 0; k < CLASSES; k++) emit[k] += Math.max(-12, logp[t * CLASSES + k]);
    for (let k = 0; k < CLASSES; k++) emit[k] /= b - a;
    emit[UNKNOWN] = -1e9;
    if (simple) {
      // Pool each family's evidence into its plain major or minor chord.
      const pooled = new Float64Array(CLASSES).fill(-1e9);
      const sum = new Map<number, number>();
      for (let k = 0; k < CLASSES; k++) if (k !== UNKNOWN) sum.set(simplify(k), (sum.get(simplify(k)) ?? 0) + Math.exp(emit[k]));
      for (const [k, v] of sum) pooled[k] = Math.log(v + 1e-9);
      emit.set(pooled);
    }
    let best = 0;
    for (let k = 1; k < CLASSES; k++) if (score[k] > score[best]) best = k;
    const jump = score[best] - (beats[i].pos === 1 ? changeCost * 0.4 : changeCost);
    const from = new Int16Array(CLASSES);
    for (let k = 0; k < CLASSES; k++) {
      const stay = i === 0 || score[k] >= jump;
      from[k] = stay ? k : best;
      score[k] = (i === 0 ? 0 : stay ? score[k] : jump) + emit[k];
    }
    back.push(from);
  }
  const path = new Array<number>(n);
  let k = 0;
  for (let j = 1; j < CLASSES; j++) if (score[j] > score[k]) k = j;
  for (let i = n - 1; i >= 0; i--) { path[i] = k; k = back[i][k]; }
  return path;
}

/**
 * What the key is judged on, besides the Krumhansl profiles: how much of the harmony fits the scale, and a nudge towards
 * the chords the song opens and closes on. Set on 2,600 Free Music Archive songs, checked on 2,600 others and on guitar, jazz and Schubert.
 */
const KEY = { scale: 12, firstRoot: 0.3, firstKind: 0.3, lastRoot: 0.3, lastKind: 0.2 };
/** Beats a chord must last to count as the first or last one, so a stray guess at the edge of a song does not. */
const SETTLED = 3;

/** The first chord that lasts, or simply the first if none does. */
function settled(path: number[]) {
  const runs: { chord: number; beats: number }[] = [];
  for (const chord of path) {
    if (chord >= UNKNOWN) continue;
    if (runs.at(-1)?.chord === chord) runs.at(-1)!.beats++;
    else runs.push({ chord, beats: 1 });
  }
  return (runs.find((r) => r.beats >= SETTLED) ?? runs[0])?.chord;
}

/** Most likely key: Krumhansl profiles, plus how much of the harmony fits the scale, plus a nudge towards the chords the song opens and closes on. */
export function findKey(path: number[]) {
  const first = settled(path), last = settled([...path].reverse());
  const h = new Array(12).fill(0);
  for (const c of path) chordTones(c).forEach((t, i) => { h[t] += i === 0 ? 1.5 : 1; });
  const major = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const minor = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const corr = (p: number[], root: number) => {
    const mh = h.reduce((a, b) => a + b, 0) / 12, mp = p.reduce((a, b) => a + b, 0) / 12;
    let xy = 0, xx = 0, yy = 0;
    for (let i = 0; i < 12; i++) {
      const x = h[(i + root) % 12] - mh, y = p[i] - mp;
      xy += x * y; xx += x * x; yy += y * y;
    }
    return xy / Math.sqrt(xx * yy || 1);
  };
  const total = h.reduce((a, b) => a + b, 0);
  let best = { root: 0, minor: false, score: -2 };
  for (let r = 0; r < 12; r++) for (const m of [false, true]) {
    // Minor keys also allow the raised 7th that their V chord uses.
    const scale = m ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11];
    const fits = scale.reduce((a, t) => a + h[(t + r) % 12] * (m && t === 11 ? 0.5 : 1), 0) / (total || 1);
    const same = (c: number) => chordTones(c).includes((r + 3) % 12) === m;
    let score = corr(m ? minor : major, r) + KEY.scale * fits;
    if (first !== undefined && chordRoot(first) === r) score += KEY.firstRoot + (same(first) ? KEY.firstKind : 0);
    if (last !== undefined && chordRoot(last) === r) score += KEY.lastRoot + (same(last) ? KEY.lastKind : 0);
    if (score > best.score) best = { root: r, minor: m, score };
  }
  const relMajor = best.minor ? (best.root + 3) % 12 : best.root;
  return { root: best.root, minor: best.minor, flats: [5, 10, 3, 8, 1].includes(relMajor) };
}

// --------------------------------------------------------------------- whole

export interface Song {
  duration: number;
  /** Semitones away from A = 440 */
  tuning: number;
  bpm: number;
  beatsPerBar: number;
  beats: Beat[];
  full: number[];
  simple: number[];
  key: { root: number; minor: boolean; flats: boolean };
}

export type Progress = (stage: string, p: number) => void;

export async function analyse(audio: Float32Array, duration: number, runChords: Run, runBeats: Run, onProgress: Progress = () => {}, runSecond?: Run): Promise<Song> {
  onProgress("Listening to the notes", 0);
  const tuning = estimateTuning(audio);
  const cqt = logCqt(audio, (p) => onProgress("Listening to the notes", p), tuning);
  onProgress("Naming the chords", 0);
  const second = runSecond && (await secondLogProbs(audio, cqt.frames, tuning, runSecond, (p) => onProgress("Naming the chords", p / 2)));
  const logp = await songLogProbs(audio, cqt, runChords, (p) => onProgress("Naming the chords", second ? 0.5 + p / 2 : p), second);
  onProgress("Finding the beat", 0);
  const logits = await beatLogits(logMel(audio), runBeats, (p) => onProgress("Finding the beat", p));
  const { beats, bpm, beatsPerBar } = trackBeats(logits, duration);
  const full = chordsPerBeat(logp, beats, duration);
  const simple = chordsPerBeat(logp, beats, duration, true);
  return { duration, tuning, bpm, beatsPerBar, beats, full, simple, key: findKey(full) };
}

// ---------------------------------------------------------------- live guitar

const LOW = 40; // E2, the open low string
const PITCHES = 45;
let shapes: Float64Array[] | null = null;

/** What one plucked note looks like on the constant-Q axis: a fading harmonic series. */
function noteShapes() {
  return (shapes ??= Array.from({ length: PITCHES }, (_, i) => {
    const s = new Float64Array(CQT_BINS);
    for (let h = 1; h <= 14; h++) {
      const centre = 2 * (LOW + i - 24) + 24 * Math.log2(h);
      for (let b = Math.max(0, Math.ceil(centre - 4.5)); b < Math.min(CQT_BINS, centre + 4.5); b++) s[b] += 0.7 ** (h - 1) * Math.exp(-(((b - centre) / 1.5) ** 2));
    }
    return s;
  }));
}

/** Split a spectrum into the notes that explain it, so overtones aren't mistaken for notes. */
export function notesHeard(spectrum: Float64Array) {
  const S = noteShapes();
  const act = new Float64Array(PITCHES).fill(1);
  const peak = Math.max(...spectrum) || 1;
  const x = spectrum.map((v) => Math.sqrt(v / peak));
  for (let it = 0; it < 80; it++) {
    const fit = new Float64Array(CQT_BINS).fill(1e-6);
    S.forEach((s, i) => { for (let b = 0; b < CQT_BINS; b++) fit[b] += act[i] * s[b]; });
    S.forEach((s, i) => {
      let up = 0, down = 0.3;
      for (let b = 0; b < CQT_BINS; b++) { up += s[b] * x[b]; down += s[b] * fit[b]; }
      act[i] *= up / down;
    });
  }
  const chroma = new Float64Array(12);
  act.forEach((a, i) => { chroma[(LOW + i) % 12] = Math.max(chroma[(LOW + i) % 12], a); });
  const top = Math.max(...chroma) || 1;
  const loud = Math.max(...act);
  const bass = (LOW + Math.max(0, act.findIndex((a) => a > loud * 0.35))) % 12;
  return { notes: [...chroma].map((v) => v / top), bass };
}

/** Chords the network has no class for, named from the separated notes instead. */
export const EXTRA: [suffix: string, tones: number[]][] = [
  ["5", [0, 7]], ["add9", [0, 2, 4, 7]], ["m(add9)", [0, 2, 3, 7]], ["9", [0, 2, 4, 7, 10]],
  ["m9", [0, 2, 3, 7, 10]], ["maj9", [0, 2, 4, 7, 11]], ["7sus4", [0, 5, 7, 10]],
];

export interface Heard { name: string; /** Model class, or -1 if it isn't one */ chord: number; p: number }

/** What chord is sounding right now? `audio` is the most recent sound, newest last. */
export async function liveChord(audio: Float32Array, runChords: Run) {
  const heard = await liveEvidence(audio, runChords);
  return { ...nameChord(heard), probs: Float32Array.from(heard.p) };
}

export async function liveEvidence(audio: Float32Array, runChords: Run) {
  const cqt = logCqt(audio);
  const logp = await chordLogProbs(cqt, runChords);
  const p = new Float64Array(CLASSES);
  const spectrum = new Float64Array(CQT_BINS);
  // The last frames are centred near the end of the buffer, so they hear "now".
  const from = Math.max(0, cqt.frames - 6);
  for (let t = from; t < cqt.frames; t++) {
    for (let k = 0; k < CLASSES; k++) p[k] += Math.exp(logp[t * CLASSES + k]) / (cqt.frames - from);
    for (let b = 0; b < CQT_BINS; b++) spectrum[b] += Math.exp(cqt.data[t * CQT_BINS + b]);
  }
  return { p, spectrum };
}

// Set on 126 real strums of an acoustic guitar plus made-up 7ths, sus and slash chords, and checked on 72 other real strums.
export const LIVE = { weight: 26, rootTrust: 0.5, kindTrust: 1, extraCost: 6, slashCost: 3, noteCost: 2, bassBonus: 1, floor: 0.2, power: 0.6 };

export function nameChord({ p, spectrum }: { p: Float64Array; spectrum: Float64Array }, o = LIVE) {
  const { notes, bass } = notesHeard(spectrum);
  // The network knows the root and plain majors and minors; the separated notes settle the rest.
  // Fading strings leave faint overtones, so every note beyond three has to earn its place.
  // Measure against the second loudest note so one booming string can't hide the rest,
  // then drop the faint background and even out strings that were played softer.
  const second = [...notes].sort((a, b) => b - a)[1] || 1;
  const clear = notes.map((v) => Math.max(0, (Math.min(1, v / second) - o.floor) / (1 - o.floor)) ** o.power);
  const size = Math.hypot(...clear) || 1;
  const match = (tones: number[]) => o.weight * (tones.reduce((a, n) => a + clear[n], 0) / (size * Math.sqrt(tones.length)));
  const found: (Heard & { score: number })[] = [];
  const add = (name: string, chord: number, score: number) => found.push({ name, chord, score, p: 0 });
  for (let r = 0; r < 12; r++) {
    let mass = 0;
    for (let q = 0; q < Q; q++) mass += p[r * Q + q];
    const root = o.rootTrust * Math.log(mass + 1e-3) + (r === bass ? o.bassBonus : 0);
    for (let q = 0; q < Q; q++) {
      const c = r * Q + q;
      const tones = chordTones(c);
      const kind = o.kindTrust * Math.log((p[c] / (mass + 1e-3)) * Math.min(1, mass / 0.02) + 1e-2);
      // A chord over one of its own notes keeps its plain name: on guitar that is often just an open string ringing.
      add(chordName(c), c, root + kind + match(tones) - (tones.length - 3) * o.noteCost);
      // A plain triad over a bass note of its own, such as Am/D (xx0210).
      if (q < 2 && !tones.includes(bass)) add(`${chordName(c)}/${noteName(bass)}`, -1, root + match([...tones, bass]) - o.slashCost);
    }
    for (const [suffix, tones] of EXTRA) add(noteName(r) + suffix, -1, root + match(tones.map((t) => (t + r) % 12)) - o.extraCost);
  }
  found.sort((a, b) => b.score - a.score);
  const sum = found.reduce((a, f) => a + Math.exp(f.score - found[0].score), 0);
  const ranked: Heard[] = found.slice(0, 3).map(({ name, chord, score }) => ({ name, chord, p: Math.exp(score - found[0].score) / sum }));
  return { ranked, notes };
}
