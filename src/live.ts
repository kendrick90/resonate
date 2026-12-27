import { SAMPLE_RATE } from "./dsp.ts";

const SECONDS = 4;
const TAP = `registerProcessor("tap", class extends AudioWorkletProcessor {
  process([input]) { if (input[0]) this.port.postMessage(input[0].slice()); return true; }
});`;

export interface MicOptions {
  /** Which microphone; the browser's choice when left out. */
  device?: string;
  /** Keep the microphone's own sample rate and mix its channels, for recording. */
  own?: boolean;
  /** Called with every block of sound as it arrives. */
  block?: (x: Float32Array) => void;
  /** Called when the microphone is unplugged. */
  lost?: () => void;
}

/** Keeps the last few seconds of microphone sound. */
export class Mic {
  level = 0;
  block?: (x: Float32Array) => void;
  private ring: Float32Array;
  private at = 0;
  private ctx: AudioContext;
  private stream: MediaStream;

  private constructor(ctx: AudioContext, stream: MediaStream) {
    this.ctx = ctx;
    this.stream = stream;
    this.ring = new Float32Array(Math.ceil(ctx.sampleRate * SECONDS));
  }

  static async open({ device, own, block, lost }: MicOptions = {}) {
    // Voice clean-up filters eat guitar notes, so switch them all off.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...(own && { channelCount: 1 }), ...(device && { deviceId: { exact: device } }) },
    });
    const track = stream.getAudioTracks()[0], rate = own ? track.getSettings().sampleRate : undefined;
    const ctx = new AudioContext(rate ? { sampleRate: rate } : {});
    try {
      const mic = new Mic(ctx, stream);
      mic.block = block;
      if (lost) track.onended = lost;
      const url = URL.createObjectURL(new Blob([TAP], { type: "text/javascript" }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const tap = new AudioWorkletNode(ctx, "tap", { numberOfOutputs: 0 });
      tap.port.onmessage = (e) => mic.push(e.data);
      ctx.createMediaStreamSource(stream).connect(tap);
      await ctx.resume();
      return mic;
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      throw err;
    }
  }

  private push(x: Float32Array) {
    let sum = 0;
    for (const v of x) {
      this.ring[this.at] = v;
      this.at = (this.at + 1) % this.ring.length;
      sum += v * v;
    }
    this.level = Math.max(Math.sqrt(sum / x.length), this.level * 0.985);
    this.block?.(x);
  }

  get rate() { return this.ctx.sampleRate; }
  get name() { return this.stream.getAudioTracks()[0].label; }
  get device() { return this.stream.getAudioTracks()[0].getSettings().deviceId; }

  /** The last `seconds` of sound as it came in. */
  latest(seconds: number) {
    const n = Math.round(seconds * this.rate), size = this.ring.length;
    return Float32Array.from({ length: n }, (_, i) => this.ring[(this.at - n + i + size) % size]);
  }

  /** The buffer, oldest first, at the models' sample rate. */
  async recent() {
    const n = this.ring.length;
    const off = new OfflineAudioContext(1, SECONDS * SAMPLE_RATE, SAMPLE_RATE);
    const buf = off.createBuffer(1, n, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    ch.set(this.ring.subarray(this.at));
    ch.set(this.ring.subarray(0, this.at), n - this.at);
    const src = off.createBufferSource();
    src.buffer = buf;
    src.connect(off.destination);
    src.start();
    return (await off.startRendering()).getChannelData(0);
  }

  close() {
    this.stream.getTracks().forEach((t) => t.stop());
    void this.ctx.close();
  }
}
