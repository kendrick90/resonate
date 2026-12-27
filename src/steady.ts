// Turns a stream of quick guesses into one steady answer: hear a strum, settle on its chord, then hold it while it rings.

import { NOTES, UNKNOWN, chordRoot, type Heard } from "./analysis.ts";

/** Below this level the strings are taken to be silent. */
export const QUIET = 0.004;
/** Straight after a strum there is only pick noise to hear. */
const SCRAPE = 0.25;
/** After this long the chord is settled; what the fading strings suggest later is mostly overtones. */
const SETTLED = 1.3;
/** Seconds over which guesses are averaged. */
const MEMORY = 0.3;
/** Seconds a new name must keep winning when it is a slash chord or the chord model hears another root. Otherwise two answers will do. */
const ALONE = 0.7;

const rootOf = (name: string) => /^[A-G]#?/.exec(name)?.[0];

export interface Answer { ranked: Heard[]; notes: number[]; probs: ArrayLike<number> }

export class Steady {
  /** What to show. Empty until a chord has been settled on. */
  shown: Heard | null = null;
  ranked: Heard[] = [];
  notes: number[] = [];
  probs: Float32Array | null = null;

  private strumAt = -Infinity;
  private recent: { t: number; level: number }[] = [];
  private names = new Map<string, Heard>();
  private last = 0;
  private rival = "";
  private rivalAt = 0;

  /** Feed the loudness often. A strum is a jump above the quietest moment just before it. */
  level(t: number, level: number) {
    this.recent = this.recent.filter((r) => t - r.t < 0.3);
    const before = this.recent.length ? Math.min(...this.recent.map((r) => r.level)) : 0;
    this.recent.push({ t, level });
    if (level < QUIET || level < before * 1.6 || t - this.strumAt < 0.15) return false;
    // Start again from now, so one strum isn't counted twice.
    this.recent = [{ t, level }];
    this.strumAt = t;
    // What came before still counts a little: the next strum is usually the same chord.
    for (const n of this.names.values()) n.p *= 0.1;
    return true;
  }

  /** Feed each answer. Returns whether what is shown has changed name. */
  hear(t: number, { ranked, notes, probs }: Answer) {
    const age = t - this.strumAt;
    if (age < SCRAPE || (age > SETTLED && this.shown)) return false;
    const keep = Math.exp(-Math.min(1, t - this.last) / MEMORY);
    this.last = t;
    const blend = (old: ArrayLike<number> | null, now: ArrayLike<number>) => Float32Array.from(now, (v, i) => (old?.length === now.length ? old[i] * keep + v * (1 - keep) : v));
    this.notes = Array.from(blend(this.notes, notes));
    this.probs = blend(this.probs, probs);
    for (const n of this.names.values()) n.p *= keep;
    for (const r of ranked) this.names.set(r.name, { ...r, p: (this.names.get(r.name)?.p ?? 0) + r.p * (1 - keep) });
    const total = [...this.names.values()].reduce((a, n) => a + n.p, 0) || 1;
    this.ranked = [...this.names.values()].map((n) => ({ ...n, p: n.p / total })).sort((a, b) => b.p - a.p).slice(0, 3);
    const best = this.ranked[0];
    if (best.name === this.shown?.name) this.shown = best;
    const wins = best.name !== this.shown?.name;
    const again = wins && best.name === this.rival;
    if (!again) this.rivalAt = t;
    this.rival = wins ? best.name : "";
    const agreed = rootOf(best.name) === this.root() && !best.name.includes("/");
    if (!again || (!agreed && t - this.rivalAt < ALONE)) return false;
    this.shown = best;
    this.rival = "";
    return true;
  }

  /** The root the chord model hears, whatever the kind of chord. */
  private root() {
    const mass = new Float64Array(12);
    for (let c = 0; c < UNKNOWN; c++) mass[chordRoot(c)] += this.probs![c];
    return NOTES[mass.indexOf(Math.max(...mass))];
  }

  /** The strings have gone quiet. */
  silence() {
    this.shown = null;
    this.names.clear();
    this.notes = [];
    this.probs = null;
    this.rival = "";
  }
}
