// Decides when a take starts and stops. No microphone, clock or page in here: it only sees blocks of sound, so it can be tested.

import { Ear, clipped, peakOf, type Strum } from "./ear.ts";

/** Sound kept from before the strum, in seconds. */
export const LEAD = 0.3;
/**
 * How each kind of take is played: its length after the strum, and the quietest it may be next to the usual strum, in dB.
 * If something `louder` by that many dB follows, the first sound was only a finger noise and the take starts again from there.
 */
export const WAYS = {
  strum: { seconds: 3.5, least: -12, louder: 8 },
  soft: { seconds: 3.5, least: -20, louder: 8 },
  picked: { seconds: 5, least: -20, louder: 12 },
  changes: { seconds: 0, least: -12, louder: Infinity },
};
export type Way = keyof typeof WAYS;

/** This soon after a new chord appears, a strum can only be the old chord. */
const TOO_SOON = 1;
/** Quieter than allowed by up to this much still sounds like a strum, so say something. */
const FAINT = 8;
/** From the starting strum to the count-in, in seconds. */
const PAUSE = 1.2;
/** Sound kept after the last bar, in seconds. */
const TAIL = 1;
const BEATS = 4;
const LONGEST = 45;

export interface Take {
  sound: Float32Array;
  /** Seconds into the sound at which the chord, or bar 1, starts. */
  start: number;
  /** Loudness in dB between 70 and 900 Hz: of the strum, of the room, and of what still rang before the strum. */
  level: number;
  noise: number;
  before: number;
  peak: number;
  /** Samples cut off at the top. */
  clipped: number;
  /** Strums heard, in seconds. */
  strums: number[];
  /** Changes only: how late each bar was played, in seconds. Null where no strum was heard. */
  late?: (number | null)[];
}

export type Happening =
  | { type: "room"; restless: boolean }
  | { type: "level"; count: number }
  | { type: "level-clipped" }
  | { type: "heard" }
  | { type: "early" }
  | { type: "quiet" }
  | { type: "clipped" }
  | { type: "take"; take: Take };

export type State = "off" | "room" | "level" | "change" | "ready" | "taking" | "count" | "playing";

const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

export class Taker {
  state: State = "off";
  readonly ear: Ear;
  /** Loudness of the player's normal strums, or null before the first ones. */
  usual: number | null = null;

  private tape: Float32Array;
  private way: Way = "strum";
  private since = 0;
  private soonest = 0;
  private readyAt = 0;
  private strums: Strum[] = [];
  private levels: number[] = [];
  private base = 0;
  private timing: { bpm: number; bars: number } | null = null;
  /** Sample at which the chord, or bar 1, starts. */
  private origin = 0;
  private end = 0;

  constructor(rate: number) {
    this.ear = new Ear(rate);
    this.tape = new Float32Array(rate * LONGEST);
  }

  private get rate() { return this.ear.rate; }

  /** Listen to the empty room. */
  room() { this.enter("room"); }

  /** Listen to a few normal strums, to know how loud this player is. */
  level() { this.enter("level"); this.levels = []; this.usual = null; }

  /** A new chord is on the screen. Leave `change` seconds to get there, then wait for a strum. */
  next(way: Way, change: number, timing: { bpm: number; bars: number } | null = null) {
    this.enter("change");
    this.way = way;
    this.timing = timing;
    this.soonest = this.ear.at + Math.min(TOO_SOON, change) * this.rate;
    this.readyAt = this.ear.at + change * this.rate;
  }

  stop() { this.enter("off"); }

  /** Beats since bar 1; negative during the count-in. Give it the current sample for a smooth picture. */
  beat(at = this.ear.at) { return ((at - this.origin) / this.rate / 60) * (this.timing?.bpm ?? 0); }

  /** How far through the current state, 0 to 1. */
  get progress() {
    const [from, to] = this.state === "change" ? [this.since, this.readyAt] : this.state === "taking" || this.state === "playing" ? [this.origin, this.end] : [0, 0];
    return to > from ? Math.min(1, Math.max(0, (this.ear.at - from) / (to - from))) : 0;
  }

  push(x: Float32Array): Happening[] {
    let at = this.ear.at % this.tape.length;
    for (const v of x) { this.tape[at] = v; if (++at === this.tape.length) at = 0; }
    const out: Happening[] = [];
    for (const s of this.ear.push(x)) this.strum(s, out);
    const now = this.ear.at;
    if (this.state === "room") this.checkRoom(out);
    else if (this.state === "change" && now >= this.readyAt) this.state = "ready";
    else if (this.state === "count" && now >= this.origin) this.state = "playing";
    else if ((this.state === "taking" || this.state === "playing") && now >= this.end) this.finish(out);
    return out;
  }

  private enter(state: State) { this.state = state; this.since = this.ear.at; }

  private cut(from: number, to: number) {
    const out = new Float32Array(to - from);
    for (let i = 0; i < out.length; i++) out[i] = from + i < 0 ? 0 : this.tape[(from + i) % this.tape.length];
    return out;
  }

  private checkRoom(out: Happening[]) {
    const { ear, rate } = this, now = Math.floor(ear.at / ear.hop), secs = (ear.at - this.since) / rate;
    // The first moment is the click that started this.
    if (secs < 2.5) return;
    const last = ear.levels.slice(-200).sort((a, b) => a - b);
    const restless = last[190] - last[100] > 12;
    if (restless && secs < 10) return;
    ear.noise = Math.max(-90, restless ? last[40] : ear.loud(now - 200, now));
    this.enter("off");
    out.push({ type: "room", restless });
  }

  private strum(s: Strum, out: Happening[]) {
    const { ear, rate } = this;
    if (this.state === "level" && s.at > this.since) {
      if (clipped(this.cut(s.at, ear.at)) >= 8) { this.levels = []; out.push({ type: "level-clipped" }); return; }
      this.levels.push(s.level);
      out.push({ type: "level", count: this.levels.length });
      if (this.levels.length < 3) return;
      this.usual = this.base = median(this.levels);
      this.enter("off");
      return;
    }
    if (this.state === "playing" || (this.state === "taking" && s.level < this.strums[0].level + WAYS[this.way].louder)) { this.strums.push(s); return; }
    if (this.state === "taking") { this.begin(s); return; }
    if (this.state !== "change" && this.state !== "ready") return;
    const least = (this.usual ?? ear.noise + 20) + WAYS[this.way].least;
    if (s.level < least) {
      if (s.level >= least - FAINT && s.at >= this.readyAt) out.push({ type: "quiet" });
      return;
    }
    if (s.at < this.soonest) {
      // Still the last chord. Give the full pause again.
      this.soonest = Math.max(this.soonest, s.at + TOO_SOON * rate);
      this.readyAt = Math.max(this.readyAt, s.at + 1.5 * TOO_SOON * rate);
      out.push({ type: "early" });
      return;
    }
    this.strums = [s];
    if (this.timing) {
      this.origin = Math.round(s.at + (PAUSE + (BEATS * 60) / this.timing.bpm) * rate);
      this.end = Math.round(this.origin + ((this.timing.bars * BEATS * 60) / this.timing.bpm + TAIL) * rate);
      this.state = "count";
    } else this.begin(s);
    out.push({ type: "heard" });
  }

  private begin(s: Strum) {
    this.strums = [s];
    this.origin = s.at;
    this.end = Math.round(s.at + WAYS[this.way].seconds * this.rate);
    this.state = "taking";
  }

  private finish(out: Happening[]) {
    const { ear, rate, origin, timing } = this;
    const from = origin - Math.round(LEAD * rate);
    const sound = this.cut(from, this.end);
    const cutOff = clipped(sound), first = this.strums[0];
    this.enter("off");
    if (cutOff >= (timing ? 200 : 8)) { out.push({ type: "clipped" }); return; }
    const take: Take = {
      sound, start: LEAD, level: first.level, noise: ear.noise, before: first.before, peak: peakOf(sound), clipped: cutOff,
      strums: this.strums.map((s) => (s.at - from) / rate).filter((t) => t >= 0),
    };
    if (timing) {
      const bar = (BEATS * 60 * rate) / timing.bpm, near = Math.min(0.35 * (bar / BEATS), 0.25 * rate);
      const hop = (at: number) => Math.round(at / ear.hop);
      const loud: number[] = [];
      take.late = [];
      for (let b = 0; b < timing.bars; b++) {
        const line = origin + b * bar, hit = ear.attack(line - near, line + near);
        loud.push(ear.loud(hop(line), hop(line + bar)));
        take.late.push(hit === null ? null : (hit - line) / rate);
      }
      take.level = median(loud);
      // The odd rest is fine; several empty bars are not.
      if (loud.filter((l) => l < (this.usual ?? 0) + WAYS.changes.least - 6).length > timing.bars / 4) { out.push({ type: "quiet" }); return; }
      // Sound reaches the computer a little late, and so do hands: move the bar lines to where the chords really changed.
      const heard = take.late.filter((l) => l !== null);
      if (heard.length >= timing.bars / 2) take.start += median(heard);
    } else if (this.way === "strum") {
      this.levels = [...this.levels, first.level].slice(-7);
      // Follow slow changes, but never far: a few odd takes must not teach it that finger noise is normal.
      this.usual = Math.max(this.base - 5, Math.min(this.base + 5, median(this.levels)));
    }
    out.push({ type: "take", take });
  }
}
