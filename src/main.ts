import { NO_CHORD, UNKNOWN, chordName, chordRoot, noteName, transpose, type Song } from "./analysis.ts";
import { SAMPLE_RATE } from "./dsp.ts";
import { Mic } from "./live.ts";
import { diagram, shapeFor } from "./shapes.ts";
import { showTuner } from "./tuner-view.ts";
import { QUIET, Steady, type Answer } from "./steady.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
const player = new Audio();
player.preservesPitch = true;

let song: Song | null = null;
let job = 0;
let cells: HTMLElement[] = [];
let bars: { el: HTMLElement; from: number; to: number }[] = [];
let current = -1;
let loop: { picking: boolean; a: number; b: number } | null = null;

const capo = $<HTMLSelectElement>("capo");
capo.innerHTML = Array.from({ length: 8 }, (_, i) => `<option value="${i}">${i || "None"}</option>`).join("");
const simple = $<HTMLInputElement>("simple");
const seek = $<HTMLInputElement>("seek");

const chords = () => (simple.checked ? song!.simple : song!.full).map((c) => transpose(c, -Number(capo.value)));
const flats = () => {
  const { root, minor } = song!.key;
  return [5, 10, 3, 8, 1].includes((root + (minor ? 3 : 0) - Number(capo.value) + 24) % 12);
};
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

// ---------------------------------------------------------------------- song

function show(state: "drop" | "busy" | "result") {
  for (const id of ["drop", "busy", "result"]) $(id).hidden = id !== state;
  $("transport").hidden = state !== "result" || $("song-view").hidden;
}
function fail(message: string) {
  show("drop");
  $("error").hidden = false;
  $("error").textContent = message;
}
function progress(stage: string, p: number) {
  $("stage").textContent = stage;
  $<HTMLProgressElement>("bar").value = p;
}

async function open(file: Blob, name: string) {
  const id = ++job;
  player.pause();
  song = null;
  $("error").hidden = true;
  show("busy");
  progress("Opening the song", 0);
  try {
    const audio = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await file.arrayBuffer());
    if (id !== job) return;
    const mono = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) audio.getChannelData(c).forEach((v, i) => { mono[i] += v / audio.numberOfChannels; });
    URL.revokeObjectURL(player.src);
    player.src = URL.createObjectURL(file);
    player.playbackRate = Number($<HTMLSelectElement>("speed").value);
    $("title").textContent = name.replace(/\.[^.]+$/, "");
    worker.postMessage({ type: "song", id, audio: mono, duration: audio.duration }, [mono.buffer]);
  } catch {
    if (id === job) fail("That file couldn't be opened as audio. Try an MP3, WAV, M4A, FLAC or OGG.");
  }
}

function draw() {
  if (!song) return;
  const path = chords();
  const fl = flats();
  const { beats, bpm, beatsPerBar: n, key } = song;
  const grid = $("grid");
  grid.textContent = "";
  cells = [];
  bars = [];
  beats.forEach((beat, i) => {
    if (i === 0 || beat.pos === 1) {
      const el = document.createElement("div");
      el.className = "bar";
      // A pickup bar starts part-way through: keep its beats in their real places.
      if (beat.pos > 1) el.style.paddingLeft = `${((beat.pos - 1) / n) * 100}%`;
      grid.append(el);
      bars.push({ el, from: i, to: i });
    }
    bars[bars.length - 1].to = i;
    const c = path[i];
    const cell = document.createElement("button");
    const change = i === 0 || path[i - 1] !== c;
    cell.className = `beat${change ? " change" : ""}${c >= UNKNOWN ? " none" : ""}`;
    if (c < UNKNOWN) cell.style.setProperty("--hue", String(((chordRoot(c) * 7) % 12) * 30));
    cell.setAttribute("aria-label", `${chordName(c, fl) || "No chord"} at ${clock(beat.time)}`);
    if (change) {
      const s = document.createElement("span");
      s.textContent = c >= UNKNOWN ? "–" : chordName(c, fl);
      cell.append(s);
    }
    cell.onclick = () => pick(i);
    bars[bars.length - 1].el.append(cell);
    cells.push(cell);
  });
  const shift = Number(capo.value);
  const facts: [string, string][] = [
    ["Key", `${noteName(key.root, key.flats)} ${key.minor ? "minor" : "major"}`],
    ["Tempo", bpm ? `${Math.round(bpm)} BPM` : "No steady beat found"],
    ["Time", bpm ? (n === 6 ? "6/8" : `${n}/4`) : "–"],
  ];
  if (shift) facts.push(["Shapes shown for", `capo ${shift}`]);
  $("facts").innerHTML = facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  const count = new Map<number, number>();
  path.forEach((c) => c < UNKNOWN && count.set(c, (count.get(c) ?? 0) + 1));
  $("shapes").innerHTML = [...count].sort((a, b) => b[1] - a[1])
    .map(([c]) => `<figure>${diagram(shapeFor(c), chordName(c, fl))}<figcaption>${chordName(c, fl)}</figcaption></figure>`).join("");
  current = -1;
  markLoop();
  tick();
}

function pick(i: number) {
  const bar = bars.findIndex((b) => i >= b.from && i <= b.to);
  if (loop?.picking) {
    if (loop.a < 0) loop.a = bar;
    else {
      loop = { picking: false, a: Math.min(loop.a, bar), b: Math.max(loop.a, bar) };
      player.currentTime = song!.beats[bars[loop.a].from].time;
    }
    markLoop();
    return;
  }
  player.currentTime = song!.beats[i].time;
  tick();
}
function markLoop() {
  bars.forEach((b, i) => b.el.classList.toggle("looped", !!loop && loop.a >= 0 && i >= loop.a && i <= Math.max(loop.a, loop.b)));
  const button = $("loop");
  button.setAttribute("aria-pressed", String(!!loop));
  button.textContent = !loop ? "Loop bars" : loop.picking ? (loop.a < 0 ? "Pick the first bar" : "Pick the last bar") : "Stop looping";
}

function tick() {
  if (!song) return;
  if (loop && !loop.picking) {
    const end = song.beats[bars[loop.b].to + 1]?.time ?? song.duration;
    const start = song.beats[bars[loop.a].from].time;
    if (player.currentTime >= end - 0.02 || player.currentTime < start - 0.1) player.currentTime = start;
  }
  const t = player.currentTime;
  $("clock").textContent = `${clock(t)} / ${clock(song.duration)}`;
  seek.max = String(song.duration);
  seek.value = String(t);
  let i = 0;
  while (i + 1 < song.beats.length && song.beats[i + 1].time <= t + 0.01) i++;
  if (i === current) return;
  cells[current]?.classList.remove("on");
  cells[i]?.classList.add("on");
  current = i;
  const path = chords();
  const fl = flats();
  let j = i;
  while (j < path.length && path[j] === path[i]) j++;
  $("now-chord").textContent = chordName(path[i], fl) || "–";
  $("next-chord").textContent = chordName(path[j] ?? NO_CHORD, fl) || "–";
  $("now-diagram").innerHTML = diagram(shapeFor(path[i]), chordName(path[i], fl));
  if (!player.paused) {
    const box = cells[i].getBoundingClientRect();
    if (box.top < 80 || box.bottom > innerHeight - 160) cells[i].scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
}
function frame() {
  tick();
  if (!player.paused) requestAnimationFrame(frame);
}
player.onplay = () => { $("play").textContent = "Pause"; frame(); };
player.onpause = () => { $("play").textContent = "Play"; };
player.onseeked = tick;
const toggle = () => (player.paused ? void player.play() : player.pause());

function chart() {
  const path = chords();
  const fl = flats();
  const lines: string[] = [];
  bars.forEach((b, i) => {
    let text = "";
    for (let k = b.from; k <= b.to; k++) text += (k === b.from || path[k] !== path[k - 1] ? chordName(path[k], fl) || "N.C." : ".") + " ";
    if (i % 4 === 0) lines.push("|");
    lines[lines.length - 1] += ` ${text}|`;
  });
  const facts = [...$("facts").children].map((d) => [...d.children].map((x) => x.textContent).join(": ")).join("   ");
  return `${$("title").textContent}\n${facts}\n\n${lines.join("\n")}\n`;
}

$<HTMLInputElement>("file").onchange = (e) => {
  const input = e.target as HTMLInputElement;
  if (input.files?.[0]) void open(input.files[0], input.files[0].name);
  input.value = "";
};
$("demo").onclick = async () => {
  const r = await fetch(`${import.meta.env.BASE_URL}demo.mp3`);
  if (r.ok) void open(await r.blob(), "Demo");
  else fail("The demo couldn't be loaded.");
};
$("another").onclick = () => { job++; player.pause(); song = null; loop = null; show("drop"); };
$("play").onclick = toggle;
seek.oninput = () => { player.currentTime = Number(seek.value); };
$("speed").onchange = (e) => { player.playbackRate = Number((e.target as HTMLSelectElement).value); };
capo.onchange = draw;
simple.onchange = draw;
$("loop").onclick = () => { loop = loop ? null : { picking: true, a: -1, b: -1 }; markLoop(); };
$("copy").onclick = async () => {
  const ok = await navigator.clipboard.writeText(chart()).then(() => true, () => false);
  $("copy").textContent = ok ? "Copied" : "Couldn't copy";
  setTimeout(() => { $("copy").textContent = "Copy chart"; }, 1500);
};
addEventListener("keydown", (e) => {
  if (e.code !== "Space" || !song || $("song-view").hidden || (e.target as HTMLElement).closest("button,input,select")) return;
  e.preventDefault();
  toggle();
});
addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("dragging"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("dragging"); });
addEventListener("drop", (e) => {
  e.preventDefault();
  document.body.classList.remove("dragging");
  const f = e.dataTransfer?.files[0];
  if (f) { tab("song"); void open(f, f.name); }
});

// ---------------------------------------------------------------------- live

let mic: Mic | null = null;
let opening = false;
let waiting = false;
let steady = new Steady();
// Strings fade at different speeds, so a ringing chord slowly turns into another one.
// Name it soon after the strum, then hold that until the next strum.

const VIEWS = ["song", "live", "tuner"] as const;
function tab(view: (typeof VIEWS)[number]) {
  for (const v of VIEWS) {
    $(`${v}-view`).hidden = v !== view;
    $(`tab-${v}`).setAttribute("aria-pressed", String(v === view));
  }
  $("transport").hidden = view !== "song" || !song;
  if (view !== "song") player.pause();
  if (view !== "live") stopLive();
  if (view !== "tuner") stopTuner();
}
for (const v of VIEWS) $(`tab-${v}`).onclick = () => tab(v);

function stopLive() {
  mic?.close();
  mic = null;
  $("live-toggle").textContent = "Start listening";
  $("live-status").textContent = "Play a chord and see what the app hears.";
  $<HTMLMeterElement>("live-level").value = 0;
}
$("live-toggle").onclick = async () => {
  if (mic) return stopLive();
  if (opening) return;
  opening = true;
  $("live-status").textContent = "Getting the microphone ready";
  try {
    const opened = await Mic.open();
    if ($("live-view").hidden) opened.close(); // switched tabs while the prompt was up
    else {
      mic = opened;
      steady = new Steady();
      worker.postMessage({ type: "warm" });
      $("live-toggle").textContent = "Stop listening";
      void listen();
    }
  } catch (err) {
    $("live-status").textContent = micTrouble(err);
  }
  opening = false;
};
const micTrouble = (err: unknown) => err instanceof DOMException && err.name === "NotAllowedError"
  ? "The browser blocked the microphone. Allow it in the address bar, then try again." : "No microphone could be opened.";

let ready = false;
async function listen() {
  while (mic) {
    const m = mic;
    $<HTMLMeterElement>("live-level").value = Math.min(1, m.level * 6);
    steady.level(performance.now() / 1000, m.level);
    if (ready && !waiting) {
      if (m.level < QUIET) {
        $("live-status").textContent = "Listening. Strum a chord and let it ring.";
        $("live-chord").classList.add("idle");
        steady.silence();
      } else {
        waiting = true;
        const audio = await m.recent();
        worker.postMessage({ type: "live", audio });
      }
    }
    await new Promise((r) => setTimeout(r, 60));
  }
}

function heard(answer: Answer) {
  if (!mic) return;
  steady.hear(performance.now() / 1000, answer);
  $("live-notes").innerHTML = steady.notes.map((v, i) => `<div><i style="height:${Math.round(v * 56)}px"></i>${noteName(i)}</div>`).join("");
  if (!steady.shown) return;
  const { name, chord, p } = steady.shown;
  if ($("live-chord").textContent !== name) {
    $("live-chord").textContent = name;
    $("live-diagram").innerHTML = chord < 0 ? "" : diagram(shapeFor(chord), name);
  }
  $("live-chord").classList.remove("idle");
  const others = steady.ranked.filter((r) => r.name !== name).map((r) => r.name);
  $("live-status").textContent = p > 0.7 ? "Clear match" : "Close call";
  $("live-alts").textContent = p > 0.7 || !others.length ? "" : `Could also be ${others.join(" or ")}`;
}

// --------------------------------------------------------------------- tuner

let leaveTuner: (() => void) | null = null;
function stopTuner() {
  leaveTuner?.();
  leaveTuner = null;
  $("tuner-toggle").textContent = "Start the tuner";
}
$("tuner-toggle").onclick = async () => {
  if (leaveTuner) return stopTuner();
  if (opening) return;
  opening = true;
  try {
    const opened = await Mic.open();
    if ($("tuner-view").hidden) opened.close();
    else {
      const hide = showTuner($("tuner"), opened);
      leaveTuner = () => { hide(); opened.close(); };
      $("tuner-status").textContent = "";
      $("tuner-toggle").textContent = "Stop the tuner";
    }
  } catch (err) {
    $("tuner-status").textContent = micTrouble(err);
  }
  opening = false;
};
if (location.hash === "#tuner") tab("tuner");
// The recording page saves through the dev server, so there is nothing to link to on the published site.
$("to-record").hidden = !import.meta.env.DEV;

worker.onmessage = ({ data }) => {
  if (data.type === "progress") {
    if (!$("live-view").hidden) $("live-status").textContent = data.stage;
    if (data.id === undefined || data.id === job) progress(data.stage, data.p);
  } else if (data.type === "ready") ready = true;
  else if (data.type === "live") { waiting = false; heard(data); }
  else if (data.type === "song" && data.id === job) { song = data.song; loop = null; show("result"); draw(); }
  else if (data.type === "error") {
    waiting = false;
    if (data.id === undefined) { stopLive(); $("live-status").textContent = `Live mode stopped: ${data.message}`; }
    else if (data.id === job) fail(`The song couldn't be analysed: ${data.message}`);
  }
};
