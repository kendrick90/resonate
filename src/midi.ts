// MIDI keyboards: which keys are sounding, what chord they make, and how to connect one.
// A keyboard says exactly which notes are down, so nothing here has to be guessed from sound.

import { EXTRA, QUALITIES, UNKNOWN, chordName, chordTones, noteName } from "./analysis.ts";

/** Which notes are sounding, from raw MIDI messages. A note rings while its key or the sustain pedal is down. */
export class Keys {
  /** port/channel/pitch of every note that sounds, and whether its key is still down. */
  private ringing = new Map<string, boolean>();
  private pedals = new Set<string>();

  /** Takes in one message. Returns the note that was struck, "change" if notes may have stopped, or nothing. */
  message(data: ArrayLike<number>, port = ""): { pitch: number; force: number } | "change" | undefined {
    const [status, a, b = 0] = [data[0], data[1], data[2]], kind = status & 0xf0, channel = status & 0x0f;
    // Clock ticks and the like say nothing about keys. Channel 10 is drums by convention: pads, not notes.
    if (status >= 0xf0 || channel === 9) return;
    const line = `${port}/${channel}/`;
    if (kind === 0x90 && b > 0) {
      this.ringing.set(line + a, true);
      return { pitch: a, force: b / 127 };
    }
    if (kind === 0x80 || kind === 0x90) {
      if (!this.ringing.has(line + a)) return;
      if (this.pedals.has(line)) this.ringing.set(line + a, false);
      else this.ringing.delete(line + a);
      return "change";
    }
    if (kind !== 0xb0) return;
    if (a === 64 && b >= 64) { this.pedals.add(line); return; }
    if (a === 64) {
      this.pedals.delete(line);
      this.drop((id, down) => id.startsWith(line) && !down);
      return "change";
    }
    // All sound off, and all notes off.
    if (a === 120 || a >= 123) { this.drop((id) => id.startsWith(line)); return "change"; }
  }
  /** A keyboard was unplugged, so its keys will never be reported as let go. */
  unplug(port: string) {
    for (const line of this.pedals) if (line.startsWith(`${port}/`)) this.pedals.delete(line);
    this.drop((id) => id.startsWith(`${port}/`));
  }
  private drop(which: (id: string, down: boolean) => boolean) { for (const [id, down] of this.ringing) if (which(id, down)) this.ringing.delete(id); }
  /** Everything sounding, low to high. 60 is middle C. */
  get pitches() { return [...new Set([...this.ringing.keys()].map((id) => Number(id.split("/").at(-1))))].sort((x, y) => x - y); }
}

// -------------------------------------------------------------------- naming

interface Kind { suffix: string; tones: number[] }
/** Best known first, for when the same notes have two names and the bass doesn't settle it. */
const KINDS: Kind[] = [
  ...["maj", "min", "7", "min7", "maj7", "sus4", "dim", "aug", "hdim7", "dim7", "min6", "maj6", "minmaj7", "sus2"].map((q) => {
    const c = QUALITIES.indexOf(q as (typeof QUALITIES)[number]);
    return { suffix: chordName(c).slice(1), tones: chordTones(c) };
  }),
  ...EXTRA.map(([suffix, tones]) => ({ suffix, tones })),
  ...([["6/9", [0, 2, 4, 7, 9]], ["m6/9", [0, 2, 3, 7, 9]], ["9sus4", [0, 2, 5, 7, 10]], ["7b9", [0, 1, 4, 7, 10]], ["7#9", [0, 3, 4, 7, 10]], ["7b5", [0, 4, 6, 10]], ["7#5", [0, 4, 8, 10]],
    ["maj7#11", [0, 4, 6, 7, 11]], ["m11", [0, 2, 3, 5, 7, 10]], ["13", [0, 2, 4, 7, 9, 10]], ["maj13", [0, 2, 4, 7, 9, 11]]] as [string, number[]][]).map(([suffix, tones]) => ({ suffix, tones })),
];
const CLASS_OF = new Map(Array.from({ length: UNKNOWN }, (_, c) => [chordName(c), c]));
const bits = (tones: readonly number[]) => tones.reduce((s, t) => s | (1 << t % 12), 0);

export interface Played {
  /** "Am7/G", "E note", or the bare notes ("C, C#, D") when they have no everyday name. */
  name: string;
  /** The note the chord is named after, or -1 if it isn't a chord. */
  root: number;
  minor: boolean;
  /** Model class of the chord, without its bass. -1 if it has none. */
  chord: number;
  /** The different notes sounding, lowest first. */
  tones: number[];
}

/** Names exactly the notes given. Only a missing fifth is forgiven, since pianists often leave it out. */
export function nameNotes(pitches: readonly number[], flats = false): Played {
  const tones = [...new Set([...pitches].sort((x, y) => x - y).map((p) => p % 12))], bass = tones[0], all = bits(tones);
  const plain = { root: -1, minor: false, chord: -1, tones };
  if (tones.length < 2) return { ...plain, name: tones.length ? `${noteName(bass, flats)} note` : "" };
  let best: { cost: number; root: number; kind: Kind } | undefined;
  KINDS.forEach((kind, order) => {
    for (let root = 0; root < 12; root++) {
      const own = kind.tones.map((t) => (t + root) % 12), full = bits(own);
      const short = kind.tones.length > 3 && kind.tones.includes(7) ? full & ~(1 << (root + 7) % 12) : full;
      // Exact in root position, then a plain chord over a bass of its own (C/D), then turned round (C/E), then without its fifth.
      const cost = all === full ? (root === bass ? 0 : 2)
        : kind.tones.length === 3 && !own.includes(bass) && all === (full | (1 << bass)) ? 1
        : all === short ? (root === bass ? 3 : 4) : Infinity;
      if (cost + order / 100 < (best?.cost ?? Infinity)) best = { cost: cost + order / 100, root, kind };
    }
  });
  if (!best) return { ...plain, name: tones.map((t) => noteName(t, flats)).join(tones.length === 2 ? " and " : ", ") };
  const { root, kind } = best;
  return {
    name: noteName(root, flats) + kind.suffix + (root === bass ? "" : `/${noteName(bass, flats)}`),
    root, minor: kind.tones.includes(3) && !kind.tones.includes(4), chord: CLASS_OF.get(noteName(root) + kind.suffix) ?? -1, tones,
  };
}

/** How many letters above the root each semitone is written: a third is always two letters up, so D major has F#, never Gb. */
const LETTERS = [0, 1, 1, 2, 2, 3, 4, 4, 4, 5, 6, 6];
/** Whether to write a chord with flats. When neither way is better, as for C major or F# major, it stays as it was. */
export function spelling({ root, tones }: Played, before: boolean) {
  if (root < 0) return before;
  const letter = (pc: number, flats: boolean) => "CDEFGAB".indexOf(noteName(pc, flats)[0]);
  const [sharps, flats] = [false, true].map((f) => tones.filter((t) => (letter(t, f) - letter(root, f) + 7) % 7 !== LETTERS[(t - root + 12) % 12]).length);
  return sharps === flats ? before : flats < sharps;
}

// ---------------------------------------------------------------- connecting

/** Fingers never land at quite the same moment, so wait this long (ms) for the rest of the chord. */
const LANDING = 45;
/** Nor do they lift together: wait longer before believing that what is left is a new chord. */
const LIFTING = 160;

export interface Listener {
  /** A key went down. Comes at once, for the sound. */
  strike(pitch: number, force: number): void;
  /** What is sounding now, at once and after every change. */
  sounding(pitches: number[]): void;
  /** What is sounding, once the hands have settled. Empty when everything has been let go. */
  settled(pitches: number[]): void;
  /** Keyboards came or went. `busy` ones are plugged in, but could not be opened. */
  keyboards(names: string[], busy: string[]): void;
}

export const canReadMidi = () => "requestMIDIAccess" in navigator;
/** True once the browser has been told it may, so that a page can connect by itself. */
export const mayReadMidi = async () => canReadMidi() && (await navigator.permissions?.query({ name: "midi" as PermissionName }).catch(() => null))?.state === "granted";

/** Listens to every MIDI keyboard, now or later plugged in. The browser may ask first. Returns how to stop. */
export async function openKeyboards(on: Listener): Promise<() => void> {
  const access = await navigator.requestMIDIAccess();
  const keys = new Keys(), open = new Map<string, MIDIInput>(), busy = new Map<string, string>();
  let timer = 0, closed = false;
  const settle = (ms: number) => {
    clearTimeout(timer);
    if (!keys.pitches.length) on.settled([]);
    else timer = window.setTimeout(() => on.settled(keys.pitches), ms);
  };
  const tell = () => on.keyboards([...open.values()].map((p) => p.name || "MIDI keyboard"), [...busy.values()]);
  const hear = (port: string) => (e: MIDIMessageEvent) => {
    const what = e.data && keys.message(e.data, port);
    if (!what) return;
    if (what !== "change") on.strike(what.pitch, what.force);
    on.sounding(keys.pitches);
    settle(what === "change" ? LIFTING : LANDING);
  };
  const look = async () => {
    const here = [...access.inputs.values()].filter((p) => p.state === "connected" && !/midi through/i.test(p.name ?? ""));
    for (const id of [...open.keys(), ...busy.keys()]) if (!here.some((p) => p.id === id)) {
      open.delete(id);
      busy.delete(id);
      keys.unplug(id);
      on.sounding(keys.pitches);
      settle(0);
    }
    await Promise.all(here.filter((p) => !open.has(p.id)).map(async (p) => {
      open.set(p.id, p);
      busy.delete(p.id);
      p.onmidimessage = hear(p.id);
      // On Windows only one program at a time can use some keyboards.
      await p.open().catch(() => { open.delete(p.id); busy.set(p.id, p.name || "MIDI keyboard"); });
    }));
    if (!closed) tell();
  };
  // Opening a port also counts as a change of state, so only look again when one comes or goes.
  let seen = "";
  const list = () => [...access.inputs.values()].filter((p) => p.state === "connected").map((p) => p.id).join();
  access.onstatechange = () => { if (list() !== seen) { seen = list(); void look(); } };
  seen = list();
  await look();
  return () => {
    closed = true;
    clearTimeout(timer);
    access.onstatechange = null;
    for (const p of open.values()) { p.onmidimessage = null; void p.close(); }
    on.sounding([]);
  };
}

/** Why connecting failed, in words for the page. */
export const midiTrouble = (err: unknown) => !canReadMidi() ? "This browser can't read MIDI keyboards. Chrome, Edge and Firefox can."
  : err instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(err.name) ? "The browser blocked MIDI keyboards. Allow them in the address bar, then try again." : "MIDI keyboards couldn't be opened.";
/** What is connected, in words for the page. */
export const midiStatus = (names: string[], busy: string[]) => names.length ? `Connected to ${names.join(" and ")}. Play something.`
  : busy.length ? `${busy.join(" and ")} couldn't be opened. Another program may be using it: close that, then unplug the keyboard and plug it in again.`
  : "No keyboard found yet. Plug one in and it will connect by itself.";
