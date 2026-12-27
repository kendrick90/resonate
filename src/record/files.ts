// Turns a take into the two files that are kept: the sound, and a note of what was played.

import { fretsOf, type Item } from "./plan.ts";
import type { Take } from "./taker.ts";

export const FORMAT = 1;

/** 16-bit mono WAV. */
export function wav(x: Float32Array, rate: number) {
  const b = new DataView(new ArrayBuffer(44 + x.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); b.setUint32(4, 36 + x.length * 2, true); text(8, "WAVEfmt ");
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true);
  text(36, "data"); b.setUint32(40, x.length * 2, true);
  x.forEach((v, i) => b.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true));
  return b.buffer;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/** Start and end of every chord, in seconds. What comes before the first or after the last is not labelled. */
export function segments(item: Item, take: Take, rate: number) {
  const seconds = take.sound.length / rate, long = item.bpm ? 240 / item.bpm : seconds - take.start;
  return item.chords.map((chord, i) => ({ start: round(take.start + i * long), end: round(Math.min(seconds, take.start + (i + 1) * long)), chord }));
}

export function describe(item: Item, take: Take, more: { rate: number; mic: string; usual: number | null; time: Date; replaces?: string }) {
  const frets = Object.fromEntries([...new Set(item.chords)].map((c) => [c, fretsOf(c)]));
  return {
    format: FORMAT,
    item: item.id,
    chord: item.bpm ? null : item.chords[0],
    frets: item.bpm ? frets : fretsOf(item.chords[0]),
    played: item.way,
    segments: segments(item, take, more.rate),
    bpm: item.bpm ?? null,
    beatsPerBar: item.bpm ? 4 : null,
    sampleRate: more.rate,
    seconds: round(take.sound.length / more.rate),
    microphone: more.mic,
    peak: round(take.peak),
    clippedSamples: take.clipped,
    // Loudness in dB below full scale, between 70 and 900 Hz.
    levelDb: round(take.level),
    usualLevelDb: more.usual === null ? null : round(more.usual),
    noiseDb: round(take.noise),
    beforeDb: round(take.before),
    strums: take.strums.map(round),
    barsLate: take.late?.map((l) => (l === null ? null : round(l))) ?? null,
    tuning: "EADGBE",
    time: more.time.toISOString(),
    replaces: more.replaces ?? null,
  };
}
