// Soft tones. Nothing is created, let alone heard, until the first click.

let ctx: AudioContext | undefined;
let master: GainNode;
let volume = new URLSearchParams(location.search).has("mute") ? 0 : 0.5; // ?mute keeps automated tests silent
let room: GainNode | undefined; // the chord sounding now; fading the room leaves the notes' own fades alone, which would click

/** Semitones above C, any fraction allowed, to a chord in a comfortable register: a low root and the notes close together above it. */
export function voicing(notes: number[]) {
  const up = (x: number, floor: number) => floor + ((((x - floor) % 12) + 12) % 12);
  return [up(notes[0], 40), ...notes.map((x) => up(x, 55))];
}

/** Plays pitches given in MIDI numbers (60 = middle C); fractions are fine. */
export function play(pitches: number[], seconds = 1.6) {
  if (!ctx) {
    ctx = new AudioContext();
    master = new GainNode(ctx, { gain: volume });
    const soften = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 2200 });
    master.connect(soften).connect(new DynamicsCompressorNode(ctx, { threshold: -18 })).connect(ctx.destination);
  }
  void ctx.resume();
  const now = ctx.currentTime + 0.01;
  const old = room, here = (room = new GainNode(ctx, { gain: 1 }));
  here.connect(master);
  if (old) { old.gain.setTargetAtTime(0, now, 0.05); setTimeout(() => old.disconnect(), 500); }
  pitches.forEach((pitch, i) => {
    const at = now + i * 0.014, peak = 0.32 / Math.sqrt(pitches.length);
    const g = new GainNode(ctx!, { gain: 0 });
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.03);
    g.gain.exponentialRampToValueAtTime(peak * 0.35, at + seconds * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, at + seconds + 0.4);
    g.connect(here);
    for (const [type, times, level] of [["triangle", 1, 1], ["sine", 2, 0.22]] as const) {
      const o = new OscillatorNode(ctx!, { type, frequency: 440 * 2 ** ((pitch - 69) / 12) * times });
      o.connect(new GainNode(ctx!, { gain: level })).connect(g);
      o.start(at);
      o.stop(at + seconds + 0.5);
    }
  });
}
export function setSound(on: boolean) {
  if (new URLSearchParams(location.search).has("mute")) return;
  volume = on ? 0.5 : 0;
  if (ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.03);
}
/** For tests: the output level, or 0 before anything was ever played. */
export const level = () => (ctx ? master.gain.value : 0);
