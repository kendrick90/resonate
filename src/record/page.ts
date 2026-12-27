// The recording page: shows what to play, and saves what the taker hears.

import { Mic } from "../live.ts";
import { diagram } from "../shapes.ts";
import { showTuner } from "../tuner-view.ts";
import { describe, wav } from "./files.ts";
import { SETS, baseName, finished, fretsOf, type Item, type RecordingSet } from "./plan.ts";
import { Taker, type Happening, type Take } from "./taker.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SCREENS = ["welcome", "checks", "choose", "play", "paused"] as const;
type Screen = (typeof SCREENS)[number];

let screen: Screen = "welcome";
let mic: Mic | null = null;
let taker: Taker | null = null;
/** Items with a good take, and the name of its files. */
let done = new Map<string, string>();
let set: RecordingSet = SETS[0];
let item: Item = set.items[0];
/** The take saved last, for "Do that one again". */
let last: { item: Item; base: string } | null = null;
/** The earlier take that the next one stands in for. */
let replaces: string | undefined;

function show(next: Screen) {
  screen = next;
  for (const s of SCREENS) $(s).hidden = s !== next;
  document.body.classList.toggle("playing", next === "play");
  if (next === "play") void stayAwake(); else asleep();
}

// ------------------------------------------------------------------- saving

interface File { name: string; body: BodyInit }
const waiting: File[] = [];
let sending = false;

/** Saves one after the other, and keeps what couldn't be saved so it can be tried again. */
async function send(...files: File[]) {
  waiting.push(...files);
  if (sending) return;
  sending = true;
  while (waiting.length) {
    const { name, body } = waiting[0];
    const status = await fetch(`/recordings/${name}`, { method: "PUT", body }).then((r) => r.status, () => 0);
    // 409: it got there on an earlier try.
    if (status !== 201 && status !== 409) {
      sending = false;
      pause("That couldn't be saved", "Is the window that runs Resonate still open? The recording is kept here. Carry on to try again.");
      return;
    }
    waiting.shift();
  }
  sending = false;
}
addEventListener("beforeunload", (e) => { if (waiting.length) e.preventDefault(); });

const markReplaced = (base: string) => send({ name: `${base}.replaced.json`, body: JSON.stringify({ format: 1, replaced: base, time: new Date().toISOString() }) });

async function look() {
  const r = await fetch("/recordings/");
  if (!r.ok) throw new Error();
  const { folder, names } = await r.json() as { folder: string; names: string[] };
  done = finished(names);
  $("folder").textContent = folder;
}

// --------------------------------------------------------------- microphone

function trouble(message: string) {
  $("trouble").textContent = message;
  $("trouble").hidden = !message;
}

async function openMic(device?: string) {
  trouble("");
  mic?.close();
  mic = null;
  try {
    const opened = await Mic.open({ device, own: true, lost: () => { if (mic === opened) unplugged(); } });
    mic = opened;
    const t = taker = new Taker(opened.rate);
    opened.block = (x) => { for (const e of t.push(x)) if (t === taker) hear(e); };
    const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
    $("device").replaceChildren(...all.map((d, i) => new Option(d.label || `Microphone ${i + 1}`, d.deviceId, false, d.deviceId === opened.device)));
    $("mic-on").hidden = true;
    $("mic-ready").hidden = false;
  } catch (err) {
    $("mic-on").hidden = false;
    $("mic-ready").hidden = true;
    trouble(err instanceof DOMException && err.name === "NotAllowedError"
      ? "The browser blocked the microphone. Allow it in the address bar, then try again." : "No microphone could be opened.");
  }
}
function unplugged() {
  mic?.close();
  mic = taker = null;
  hideTuner?.();
  $("mic-on").hidden = false;
  $("mic-ready").hidden = true;
  show("welcome");
  trouble("The microphone was unplugged. What you recorded is saved. Plug it back in and turn it on again.");
}
$("open-mic").onclick = () => void openMic();
$<HTMLSelectElement>("device").onchange = (e) => void openMic((e.target as HTMLSelectElement).value);

// ------------------------------------------------------------------- checks

let hideTuner: (() => void) | null = null;
let step: "room" | "level" | "tune" = "room";

function check(next: typeof step) {
  step = next;
  show("checks");
  hideTuner?.();
  hideTuner = null;
  $("pips").hidden = next !== "level";
  $("tuner").hidden = next !== "tune";
  $("skip-check").hidden = next === "room";
  if (next === "room") {
    ask("Quiet for a moment", "Listening to the room for two seconds.");
    taker!.room();
  } else if (next === "level") {
    ask("Strum three times", "Any chord, the way you normally play. Let each one ring.");
    pips(0);
    taker!.level();
  } else {
    taker!.stop();
    ask("Now a quick tune-up", "One string at a time. It moves on when all six are in tune.");
    hideTuner = showTuner($("tuner"), mic!, () => setTimeout(() => { if (screen === "checks") choose(); }, 1500));
  }
}
function ask(title: string, text: string) {
  $("check-title").textContent = title;
  $("check-text").textContent = text;
}
const pips = (n: number) => [...$("pips").children].forEach((p, i) => p.classList.toggle("on", i < n));
$("check").onclick = () => check("room");
$("recheck").onclick = () => check("room");
$("skip-check").onclick = () => (step === "level" ? check("tune") : choose());

// ------------------------------------------------------------------ choosing

const left = (s: RecordingSet) => s.items.filter((i) => !done.has(i.id));

function choose(title = "What shall we record?") {
  hideTuner?.();
  hideTuner = null;
  taker?.stop();
  $("choose-title").textContent = title;
  $("sets").replaceChildren(...SETS.map((s) => {
    const card = document.createElement("button"), n = s.items.length - left(s).length;
    card.className = "set";
    card.innerHTML = `<b>${s.name}</b><span>${s.about}</span><progress max="${s.items.length}" value="${n}"></progress><em>${n === s.items.length ? "All done" : n ? `${n} of ${s.items.length} done. Carry on` : "Start"}</em>`;
    card.onclick = () => start(s);
    return card;
  }));
  show("choose");
}
function start(s: RecordingSet) {
  set = s;
  last = null;
  replaces = undefined;
  item = left(s)[0] ?? s.items[0];
  if (left(s).length) begin(3);
  // Everything is recorded already: let the player pick what to redo.
  else pause("All done here", "Every one of these is saved.");
}

// ------------------------------------------------------------------- playing

const changeTime = () => Number($<HTMLSelectElement>("change").value);
const picture = (chord: string) => diagram(fretsOf(chord), chord);
/** Smaller letters for longer names. */
function name(el: HTMLElement, chord: string) {
  el.textContent = chord;
  el.style.setProperty("--long", String(Math.max(2, chord.length)));
}
function note(text = "", bad = false) {
  $("note").textContent = text;
  $("note").classList.toggle("bad", bad);
}

/** Shows the current item and starts listening for it. */
function begin(seconds = changeTime(), message = "", bad = false) {
  const n = set.items.indexOf(item), after = following();
  $("count").textContent = `${n + 1} of ${set.items.length}`;
  $<HTMLProgressElement>("far").value = (set.items.length - left(set).length) / set.items.length;
  $("bars").hidden = item.way !== "changes";
  $("beats").hidden = true;
  $("play").classList.toggle("changes", item.way === "changes");
  $("bars").innerHTML = item.bpm ? item.chords.map((c) => `<li>${c}</li>`).join("") : "";
  bar = -2;
  chords(item.chords[0], item.bpm ? item.chords[1] : after?.chords[0]);
  note(message, bad);
  show("play");
  taker!.next(item.way, seconds, item.bpm ? { bpm: item.bpm, bars: item.chords.length } : null);
  draw();
}
function chords(now: string, next?: string) {
  name($("chord"), now);
  $("shape").innerHTML = picture(now);
  $("next").style.visibility = next ? "" : "hidden";
  if (next) { name($("next-chord"), next); $("next-shape").innerHTML = picture(next); }
}
const following = () => set.items.slice(set.items.indexOf(item) + 1).find((i) => !done.has(i.id));

function advance(message = "") {
  const next = following();
  replaces = undefined;
  if (next) { item = next; begin(changeTime(), message); return; }
  const n = left(set).length;
  choose(n ? `${set.name}: ${n} still to do` : `${set.name}: all done. Lovely.`);
}

const READY = {
  strum: "Strum once and let it ring", soft: "Strum once, very softly", picked: "Pick each string once, low to high",
  changes: "Strum once to start, then follow the beat",
};
let bar = -2;
/** Runs every frame while playing: the coloured band, and the beat. */
function draw() {
  if (screen !== "play" || !taker) return;
  const { state } = taker, band = $("band");
  band.className = state;
  band.style.setProperty("--p", String(state === "change" ? 0 : taker.progress));
  if (state === "count" || state === "playing") {
    const beat = taker.beat(), b = Math.floor(beat / 4), inBar = Math.floor(beat) - b * 4;
    [...$("beats").children].forEach((el, i) => el.classList.toggle("on", beat >= -4 && beat < item.chords.length * 4 && i === inBar));
    const say = beat < -4 ? "Get ready" : beat < item.chords.length * 4 ? "" : "Let it ring";
    if ($("say").textContent !== say) $("say").textContent = say;
    $("beats").hidden = !!say;
    if (b !== bar && b < item.chords.length) {
      bar = b;
      if (b < 0) note("Count four, then play");
      else { note(); chords(item.chords[b], item.chords[b + 1]); }
      [...$("bars").children].forEach((li, i) => { li.classList.toggle("on", i === b); li.classList.toggle("past", i < b); });
    }
    $("next").classList.toggle("soon", inBar === 3 && beat >= 0);
  } else {
    $("beats").hidden = true;
    $("next").classList.remove("soon");
    const text = state === "change" ? (item.bpm ? `Next up at ${item.bpm} beats a minute` : `Change to ${item.chords[0]}`) : state === "taking" ? (item.way === "picked" ? "Recording. Keep picking" : "Recording. Let it ring") : READY[item.way];
    if ($("say").textContent !== text) $("say").textContent = text;
  }
  requestAnimationFrame(draw);
}

function hear(e: Happening) {
  if (screen === "checks") {
    if (e.type === "room") {
      check("level");
      if (e.restless) $("check-text").textContent += " (The room is a bit noisy. Quieter is better if you can.)";
    } else if (e.type === "level") {
      pips(e.count);
      if (taker!.usual === null) return;
      const faint = taker!.usual - taker!.ear.noise < 25;
      setTimeout(() => {
        if (screen !== "checks" || step !== "level") return;
        check("tune");
        if (faint) $("check-text").textContent = "Your guitar is not much louder than the room. Move closer to the microphone if you can. Then tune up, one string at a time.";
      }, 800);
    } else if (e.type === "level-clipped") {
      pips(0);
      ask("A bit too loud", "Sit back a little or turn the microphone down, then strum three times again.");
    }
    return;
  }
  if (screen !== "play") return;
  if (e.type === "heard") note();
  else if (e.type === "early") note(`That was early. Change to ${item.chords[0]} and wait for green.`, true);
  else if (e.type === "clipped") begin(changeTime(), "Too loud for the microphone. Sit a little further back, then once more.", true);
  else if (e.type === "take") save(e.take);
  else if (e.type === "quiet") {
    if (taker!.state === "off") begin(changeTime(), "I didn't hear you all the way through. Once more?", true);
    else note("That was very quiet. Once more, a bit louder.", true);
  }
}

function save(take: Take) {
  const time = new Date(), base = baseName(item, time);
  const about = describe(item, take, { rate: mic!.rate, mic: mic!.name, usual: taker!.usual, time, replaces });
  void send({ name: `${base}.wav`, body: wav(take.sound, mic!.rate) }, { name: `${base}.json`, body: JSON.stringify(about, null, 2) });
  const old = done.get(item.id);
  if (old) void markReplaced(old);
  done.set(item.id, base);
  last = { item, base };
  if (screen === "play") advance(`${item.bpm ? "That one" : item.chords[0]} is saved`);
}

function again() {
  // Part-way through one: that is the one to do again.
  if (last && taker!.state !== "taking" && taker!.state !== "count" && taker!.state !== "playing") {
    void markReplaced(last.base);
    done.delete(last.item.id);
    replaces = last.base;
    item = last.item;
    last = null;
  }
  begin(changeTime(), item.bpm ? "Once more from the top" : `${item.chords[0]} once more`);
}

// ------------------------------------------------------------------- pausing

function pause(title = "Paused", text = "Take your time.") {
  if (screen === "welcome") { trouble(`${title}. ${text}`); return; }
  taker?.stop();
  $("paused-title").textContent = title;
  $("paused-text").textContent = text;
  $("resume").hidden = done.has(item.id) && !waiting.length;
  $("items").replaceChildren(...set.items.map((i) => {
    const b = document.createElement("button");
    b.textContent = i.bpm ? `${i.chords.slice(0, 4).join(" ")}, ${i.bpm}` : i.way === "strum" ? i.chords[0] : `${i.chords[0]} ${i.way}`;
    b.className = `item${done.has(i.id) ? " done" : ""}`;
    if (done.has(i.id)) b.setAttribute("aria-label", `${b.textContent}, saved`);
    b.onclick = () => { item = i; replaces = done.get(i.id); void send(); begin(3); };
    return b;
  }));
  show("paused");
}
function resume() {
  void send();
  if (done.has(item.id)) choose(); else begin(3);
}
$("again").onclick = again;
$("skip").onclick = () => advance();
$("pause").onclick = () => pause();
$("resume").onclick = resume;
$("finish").onclick = () => { void send(); choose(); };

addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || (e.key === " " && (e.target as HTMLElement).closest("button,select,a"))) return;
  // The page keys are what page-turning pedals send.
  const act = screen === "play"
    ? { " ": () => pause(), ArrowLeft: again, PageUp: again, ArrowRight: () => advance(), PageDown: () => advance() }[e.key]
    : screen === "paused" && e.key === " " && !$("resume").hidden ? resume : undefined;
  if (act) { e.preventDefault(); act(); }
});
// After a mouse click the space bar should pause, not press the same button again.
addEventListener("click", (e) => { if (e.detail) (e.target as HTMLElement).closest("button")?.blur(); });

let lock: WakeLockSentinel | null = null;
/** Nobody touches the computer while playing, so stop the screen from going dark. */
async function stayAwake() {
  if (!lock || lock.released) lock = await navigator.wakeLock?.request("screen").catch(() => null) ?? null;
}
function asleep() {
  void lock?.release();
  lock = null;
}
document.addEventListener("visibilitychange", () => { if (document.hidden && screen === "play") pause("Paused", "This page was out of sight, so it stopped listening."); });

setInterval(() => { if (screen === "welcome" && mic) $<HTMLMeterElement>("level").value = Math.min(1, mic.level * 4); }, 60);
look().catch(() => {
  $<HTMLButtonElement>("open-mic").disabled = true;
  trouble("Recording only works from the copy of Resonate on your own computer, opened at localhost.");
});
