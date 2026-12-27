// Same models, cache and start-up as ../worker.ts, but it also hands back the probabilities.

import * as ort from "onnxruntime-web/webgpu";
import runtimeUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import type { Run } from "../analysis.ts";
import { hearNow, hearSong, type LiveHeard, type SongHeard } from "./evidence.ts";

export type Ask =
  | { type: "warm" }
  | { type: "live"; audio: Float32Array }
  | { type: "song"; id: number; audio: Float32Array; duration: number };
export type Answer =
  | { type: "progress"; id?: number; stage: string; p: number }
  | { type: "ready" }
  | { type: "live"; heard: LiveHeard }
  | { type: "song"; id: number; heard: SongHeard }
  | { type: "error"; id?: number; message: string };

// See ../worker.ts: only a bundled build needs to be told where the runtime lives.
if (import.meta.env.PROD) {
  ort.env.wasm.wasmPaths = {
    mjs: new URL(runtimeUrl, import.meta.url).href,
    wasm: new URL(wasmUrl, import.meta.url).href,
  };
}

const post = (m: Answer) => (self as unknown as Worker).postMessage(m);

async function download(name: string, label: string) {
  // A built worker sits in assets/, one folder below the page, wherever the site is hosted (GitHub Pages puts it under /resonate/).
  const url = new URL(import.meta.env.PROD ? `../models/${name}` : `/models/${name}`, self.location.href).href;
  const cache = await caches.open("resonate-models-v1");
  const saved = await cache.match(url);
  if (saved) return saved.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Couldn't download ${name} (${res.status})`);
  const total = Number(res.headers.get("content-length")) || 0;
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let got = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    post({ type: "progress", stage: `Downloading the ${label} model (first time only)`, p: total ? got / total : 0 });
  }
  const blob = new Blob(parts);
  await cache.put(url, new Response(blob)).catch(() => {}); // storage full: just download again next time
  return blob.arrayBuffer();
}

const sessions = new Map<string, Promise<Run>>();
function model(name: string, label: string, gpu = true) {
  let run = sessions.get(name);
  if (!run) {
    run = (async (): Promise<Run> => {
      const bytes = await download(name, label);
      post({ type: "progress", stage: `Starting the ${label} model`, p: 1 });
      const make = (ep: string) => ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: [ep], logSeverityLevel: 3 });
      const session = await (gpu && "gpu" in navigator ? make("webgpu").catch(() => make("wasm")) : make("wasm"));
      return async (input, dims) => {
        const r = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, dims) });
        return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.data as Float32Array]));
      };
    })();
    run.catch(() => sessions.delete(name));
    sessions.set(name, run);
  }
  return run;
}

// One job at a time: a model session can't run two inputs at once.
let queue = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<Ask>) => {
  queue = queue.then(async () => {
    const id = data.type === "song" ? data.id : undefined;
    try {
      const chords = await model("chordnet.onnx", "chord");
      if (data.type === "warm") post({ type: "ready" });
      else if (data.type === "live") post({ type: "live", heard: await hearNow(data.audio, chords) });
      else {
        const beats = await model("beat_this.onnx", "beat");
        // This one is recurrent, which graphics cards run slowly, so it stays on the processor.
        const second = await model("chords_lvc.onnx", "second chord", false);
        const heard = await hearSong(data.audio, data.duration, chords, beats, second, (stage, p) => post({ type: "progress", id, stage, p }));
        post({ type: "song", id: data.id, heard });
      }
    } catch (err) {
      post({ type: "error", id, message: err instanceof Error ? err.message : String(err) });
    }
  });
};
