// The only place where this page asks the chord engine what it hears.

import { CLASSES, analyse, chordTones, liveEvidence, nameChord, secondLogProbs, songLogProbs, type Heard, type Progress, type Run, type Song } from "../analysis.ts";
import { CQT_FRAME_SECONDS, logCqt } from "../dsp.ts";
import { TILES, tileOf, tilesInside } from "./tonnetz.ts";

export interface SongHeard {
  /** The same chart the main page shows. */
  song: Song;
  /** Probability of every class in every frame, [frames, 170]. */
  probs: Float32Array;
  frameSeconds: number;
}
export interface LiveHeard { probs: Float32Array; ranked: Heard[]; notes: number[] }

/** Remembers a model's answers, so asking the same thing twice costs nothing. */
function remember(run: Run): Run {
  const known: { input: Float32Array; answer: ReturnType<Run> }[] = [];
  return (input, dims) => {
    const before = known.find((k) => k.input.length === input.length && k.input.every((v, i) => v === input[i]));
    if (before) return before.answer;
    const answer = run(input, dims);
    known.push({ input: input.slice(), answer });
    return answer;
  };
}

/** Both chord models blended, exactly as the chart on the main page is made. */
export async function hearSong(audio: Float32Array, duration: number, chords: Run, beats: Run, second: Run, onProgress: Progress): Promise<SongHeard> {
  // The chart doesn't say how sure it was, so ask for the evidence behind it again.
  const first = remember(chords), other = remember(second);
  const song = await analyse(audio, duration, first, beats, onProgress, other);
  onProgress("Measuring how sure it is", 1);
  const cqt = logCqt(audio, undefined, song.tuning);
  const logp = await songLogProbs(audio, cqt, first, undefined, await secondLogProbs(audio, cqt.frames, song.tuning, other));
  // songLogProbs averages and nudges log-probabilities, so make each frame add up to 1 again.
  const probs = new Float32Array(logp.length);
  for (let o = 0; o < logp.length; o += CLASSES) {
    let sum = 0;
    for (let k = 0; k < CLASSES; k++) sum += probs[o + k] = Math.exp(logp[o + k]);
    for (let k = 0; k < CLASSES; k++) probs[o + k] /= sum;
  }
  return { song, probs, frameSeconds: CQT_FRAME_SECONDS };
}

export async function hearNow(audio: Float32Array, chords: Run): Promise<LiveHeard> {
  const heard = await liveEvidence(audio, chords);
  return { probs: Float32Array.from(heard.p), ...nameChord(heard) };
}

/** Pool the classes into the 24 tiles. What is missing from a total of 1 is "no chord" or "unknown". */
export function toTiles(probs: Float32Array) {
  const tiles = new Float32Array(TILES);
  for (let k = 0; k < CLASSES; k++) if (tileOf(k) >= 0) tiles[tileOf(k)] += probs[k];
  return tiles;
}

/** For every class, the other tiles whose three notes it also plays: Cmaj7 is C and Em in one, so it has Em. */
const ALSO = Array.from({ length: CLASSES }, (_, k) => tilesInside(chordTones(k), tileOf(k)));

/** How high each tile stands: how sure the model is that all three of its notes are sounding, whichever chord they are part of. */
export function toHeights(probs: Float32Array) {
  const heights = toTiles(probs);
  for (let k = 0; k < CLASSES; k++) for (const t of ALSO[k]) heights[t] += probs[k];
  return heights.map((h) => Math.min(1, h));
}

/** Class probabilities at one moment of the song, blended between the two nearest frames. */
export function probsAt({ probs, frameSeconds }: SongHeard, time: number) {
  const last = probs.length / CLASSES - 1;
  const at = Math.min(last, Math.max(0, time / frameSeconds));
  const a = Math.floor(at), b = Math.min(last, a + 1);
  return Float32Array.from({ length: CLASSES }, (_, k) => probs[a * CLASSES + k] * (1 - at + a) + probs[b * CLASSES + k] * (at - a));
}
