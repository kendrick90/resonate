// The sound for a MIDI keyboard that has none of its own: struck like a piano, held as long as the key.

const MUTE = typeof location !== "undefined" && new URLSearchParams(location.search).has("mute"); // ?mute keeps automated tests silent

export class KeySound {
  private ctx?: AudioContext;
  private out!: GainNode;
  private wave!: PeriodicWave;
  private voices = new Map<number, { gain: GainNode; source: OscillatorNode }>();
  private volume = 0.5;

  /** Call this from a click if you can: browsers keep pages silent until the first one. */
  wake() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: "interactive" });
      this.out = new GainNode(this.ctx, { gain: MUTE ? 0 : this.volume });
      this.out.connect(new DynamicsCompressorNode(this.ctx, { threshold: -18 })).connect(this.ctx.destination);
      this.wave = this.ctx.createPeriodicWave([0, 0, 0, 0, 0, 0, 0], [0, 1, 0.45, 0.22, 0.16, 0.07, 0.04]);
    }
    void this.ctx.resume();
  }
  get on() { return this.volume > 0; }
  set on(on: boolean) {
    this.volume = on ? 0.5 : 0;
    if (this.ctx && !MUTE) this.out.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
  }
  /** True while the browser is still holding the sound back. */
  get asleep() { return !this.ctx || this.ctx.state !== "running"; }

  strike(pitch: number, force: number) {
    this.wake();
    // Struck before the first click, a note would wait and then sound with all the others at once.
    if (this.asleep) return;
    const ctx = this.ctx!, now = ctx.currentTime, hz = 440 * 2 ** ((pitch - 69) / 12), ring = Math.min(9, 5 * 2 ** ((60 - pitch) / 18));
    this.release(pitch);
    const source = new OscillatorNode(ctx, { type: "custom", periodicWave: this.wave, frequency: hz }), gain = new GainNode(ctx, { gain: 0 });
    // Harder means louder and brighter, and the brightness goes first.
    const tone = new BiquadFilterNode(ctx, { type: "lowpass", frequency: hz * (2 + 5 * force) + 300, Q: 0.3 });
    tone.frequency.setTargetAtTime(hz * 1.5 + 250, now, ring / 5);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.06 + 0.24 * force ** 1.5, now + 0.004);
    gain.gain.setTargetAtTime(0, now + 0.004, ring / 3);
    source.connect(tone).connect(gain).connect(this.out);
    source.onended = () => gain.disconnect();
    source.start(now);
    source.stop(now + ring * 3);
    this.voices.set(pitch, { gain, source });
  }
  /** Lets go of every note that is no longer in the list. */
  keep(pitches: readonly number[]) { for (const pitch of [...this.voices.keys()]) if (!pitches.includes(pitch)) this.release(pitch); }
  private release(pitch: number) {
    const voice = this.voices.get(pitch);
    if (!voice) return;
    const now = this.ctx!.currentTime;
    voice.gain.gain.cancelAndHoldAtTime?.(now);
    voice.gain.gain.setTargetAtTime(0, now, 0.05);
    voice.source.stop(now + 0.4);
    this.voices.delete(pitch);
  }
}
