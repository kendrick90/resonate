// A soft plucked string for the guided patterns. Nothing is created until the first note is asked for.

const SECONDS = 2.6;

/** Karplus-Strong: a burst of noise going round a loop as long as one wave, losing its brightness on every lap. */
export function pluck(midi: number, rate: number) {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const out = new Float32Array(Math.round(SECONDS * rate));
  // The averaging filter adds half a sample to the loop; reading between samples keeps the pitch true.
  const lap = rate / hz - 0.5, whole = Math.floor(lap), part = lap - whole, first = whole + 2;
  let dull = 0, seed = 1 + midi, sum = 0;
  for (let i = 0; i < first; i++) {
    seed = (seed * 16807) % 2147483647;
    dull += (seed / 1073741823.5 - 1 - dull) * 0.35;
    sum += out[i] = dull;
  }
  for (let i = 0; i < first; i++) out[i] -= sum / first;
  const ring = 0.001 ** (1 / (hz * 3.2));
  const back = (i: number) => out[i - whole] * (1 - part) + out[i - whole - 1] * part;
  for (let i = first; i < out.length; i++) out[i] = ring * 0.5 * (back(i) + back(i - 1));
  const peak = out.reduce((a, x) => Math.max(a, Math.abs(x)), 0), tail = 0.25 * rate;
  return out.map((x, i) => (x / peak) * Math.min(1, i / (rate * 0.002), (out.length - i) / tail));
}

export class Pluck {
  on = true;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private strings = new Map<number, AudioBuffer>();
  private ringing: { source: AudioBufferSourceNode; gain: GainNode }[] = [];

  /** Notes from low to high, like a slow strum. Whatever was ringing fades out first. */
  play(pitches: readonly number[], spread = 0.035) {
    this.stop();
    if (!this.on || !pitches.length) return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.5;
      const soft = this.ctx.createBiquadFilter();
      soft.type = "lowpass";
      soft.frequency.value = 3200;
      this.out.connect(soft).connect(this.ctx.destination);
    }
    const ctx = this.ctx;
    void ctx.resume();
    this.ringing = [...pitches].sort((a, b) => a - b).map((midi, i) => {
      if (!this.strings.has(midi)) {
        const samples = pluck(midi, ctx.sampleRate), buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
        buffer.getChannelData(0).set(samples);
        this.strings.set(midi, buffer);
      }
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = this.strings.get(midi)!;
      gain.gain.value = 0.9 / Math.sqrt(pitches.length);
      source.connect(gain).connect(this.out);
      source.start(ctx.currentTime + 0.02 + i * spread);
      return { source, gain };
    });
  }

  stop() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const { source, gain } of this.ringing) { gain.gain.setTargetAtTime(0, now, 0.04); source.stop(now + 0.3); }
    this.ringing = [];
  }
}
