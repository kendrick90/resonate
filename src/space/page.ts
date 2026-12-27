import { NO_CHORD, UNKNOWN, chordName, chordTones, noteName, type Song } from "../analysis.ts";
import { SAMPLE_RATE } from "../dsp.ts";
import { Mic } from "../live.ts";
import { QUIET, Steady } from "../steady.ts";
import { Column, quietColumn } from "./column.ts";
import { probsAt, toHeights, toTiles, type LiveHeard, type SongHeard } from "./evidence.ts";
import { MOVES, type MovePattern } from "./moves.ts";
import { PATTERNS, type Pattern } from "./patterns.ts";
import { Pluck } from "./pluck.ts";
import { Scene, quiet } from "./scene.ts";
import { SECOND, fullName, lights, tileName, tileNotes, tileOf, tilesInside } from "./tonnetz.ts";
import { PLACES, describe, movement, placeName, placeOf, placeOfClass, placesInside, toPlaces } from "./triads.ts";
import type { Answer, Ask } from "./worker.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
const ask = (m: Ask, move: Transferable[] = []) => worker.postMessage(m, move);
const player = new Audio();
const seek = $<HTMLInputElement>("seek");
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const percent = (p: number) => (p > 0.99 ? "over 99%" : p < 0.01 ? "under 1%" : `${Math.round(p * 100)}%`);

function fail(message: string) {
  $("bar").hidden = true;
  $("status").textContent = "";
  $("error").hidden = false;
  $("error").textContent = message;
}

const stage = $("stage");
let scene: Scene | null = null;
try {
  scene = new Scene(stage, $<HTMLCanvasElement>("solid"), $<HTMLCanvasElement>("labels"));
} catch (err) {
  fail(err instanceof Error ? err.message : String(err));
}

const column = new Column($<HTMLCanvasElement>("column"));
/** Which of the two pictures is on show: the donut of shared notes, or the space of note movement. */
let moving = false;
const eye = () => (moving ? column : scene);

// ------------------------------------------------------------------- readout

interface Guess { name: string; p: number }

/** Large letters for a full name, with "major", "minor" or "note" smaller beside it. */
function write(el: HTMLElement, name: string) {
  if (el.dataset.name === name) return;
  el.dataset.name = name;
  const [, root, kind] = /^(\S+) (major|minor|note)$/.exec(name) ?? [];
  el.textContent = root || name || "–";
  if (kind) el.append(Object.assign(document.createElement("small"), { textContent: ` ${kind}` }));
  el.classList.toggle("long", !kind && name.length > 5);
  el.classList.toggle("idle", !name);
}

function say(name: string, sure: string, others: Guess[]) {
  $("now").hidden = $("key").hidden = false;
  write($("chord"), fullName(name));
  $("sure").innerHTML = sure;
  $("others").innerHTML = others.map(({ name, p }) => `<li><b>${fullName(name)}</b><i style="width:${(p * 100).toFixed(1)}%"></i><span>${Math.round(p * 100)}%</span></li>`).join("");
}

let made = "";
/** What the chord is made of, in the colours of the picture. */
function explain(name: string, tile: number, tones: readonly number[], flats: boolean) {
  const key = [name, tile, tones, flats].join();
  if (key === made) return;
  made = key;
  const { notes, standIn } = lights(tile, tones);
  const chips = [...new Set(tones)].map((pc) => `<b class="${notes[pc] === SECOND ? "second" : "main"}">${noteName(pc, flats)}</b>`).join("");
  const word = (list: number[]) => list.map((n) => noteName(n, flats)).join(", ");
  const inside = tilesInside(tones, tile), missing = tile < 0 ? [] : tileNotes(tile).filter((n) => !tones.includes(n)), extra = notes.flatMap((k, pc) => (k === SECOND ? [pc] : []));
  const text = tile < 0 ? "" : standIn ? `It has no tile of its own. It is drawn hollow on ${tileName(tile, flats)}, whose ${word(missing)} isn't playing.`
    : inside.length ? `${inside.map((t) => `${tileName(t, flats)} (${word(tileNotes(t))})`).join(" and ")} is inside it.`
    : extra.length ? `${tileName(tile, flats)} plus ${word(extra)}, with no second chord inside.` : "";
  $("made").innerHTML = `<span>${chips}</span>${text}`;
}

let told = "";
/** The same for the other view: where the chord sits there, and how far its notes came. */
function explainMove(name: string, place: number, tones: readonly number[], trail: readonly number[], flats: boolean) {
  const from = trail.at(-1) === place ? trail.at(-2) ?? -1 : trail.at(-1) ?? -1;
  const key = [name, place, tones, from, flats].join();
  if (key === told) return;
  told = key;
  const own = place < 0 ? [] : PLACES[place].notes;
  const chips = [...new Set(tones)].map((pc) => `<b class="${own.includes(pc) ? "main" : "second"}">${noteName(pc, flats)}</b>`).join("");
  const title = place < 0 ? "" : placeName(place, flats), full = fullName(name);
  const inside = placesInside(tones, place).map((p) => `${placeName(p, flats)} (${PLACES[p].notes.map((n) => noteName(n, flats)).join(", ")})`).join(" and ");
  const text = place < 0 ? (tones.length ? "It has no place here: this view needs three different notes." : "")
    : tones.length > 3 ? `This view holds three notes at a time, so it is drawn at ${title}.${inside ? ` ${inside} is inside it.` : ""}`
    : full.replace("aug", " augmented").replace("dim", " diminished") !== title ? `The same three notes as ${title}, so they share a place.` : "";
  $("placed").innerHTML = `<span>${chips}</span>${text}`;
  if (place < 0 || from < 0) { $("moved").textContent = ""; return; }
  const { total, words } = describe(from, place, flats);
  $("moved").innerHTML = `From ${placeName(from, flats)} to ${title}: ${words}. <b>${total} semitone${total === 1 ? "" : "s"}</b> in all.`;
}

/** Everything the picture needs to know about the chord playing now. */
const picture = (name: string, tile: number, tones: readonly number[]) => {
  const { kinds, notes, links, standIn } = lights(tile, tones);
  return { kinds, noteKinds: notes, linkKinds: links, links: links.map((k) => (k ? 1 : 0)), standIn, current: tile, name: fullName(name), second: `inside ${name}` };
};

// ---------------------------------------------------------------------- song

let job = 0;
let heard: SongHeard | null = null;
/** Where the chart changes chord. */
let changes: { time: number; tile: number }[] = [];
let hops: { time: number; place: number }[] = [];
let spoken = 0;
let lastBeat = -1;

const flatsOf = (song: Song) => song.key.flats;

async function open(file: Blob, name: string) {
  const id = ++job;
  endLesson();
  stopLive();
  player.pause();
  heard = null;
  clearView();
  $("transport").hidden = true;
  $("error").hidden = true;
  $("bar").hidden = false;
  $("status").textContent = "Opening the song";
  try {
    const audio = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await file.arrayBuffer());
    if (id !== job) return;
    const mono = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) audio.getChannelData(c).forEach((v, i) => { mono[i] += v / audio.numberOfChannels; });
    URL.revokeObjectURL(player.src);
    player.src = URL.createObjectURL(file);
    document.title = `${name.replace(/\.[^.]+$/, "")} · Resonate`;
    ask({ type: "song", id, audio: mono, duration: audio.duration }, [mono.buffer]);
  } catch {
    if (id === job) fail("That file couldn't be opened as audio. Try an MP3, WAV, M4A, FLAC or OGG.");
  }
}

function clearView() {
  $("now").hidden = $("key").hidden = true;
  if (scene) scene.view = quiet();
  column.view = quietColumn();
}

/** The song's controls, unless a pattern has the stage. */
function showTransport() {
  $("transport").hidden = !heard || !!lesson;
  $("status").textContent = heard ? "Playing now" : "";
}

function songReady(result: SongHeard) {
  heard = result;
  const { song } = result;
  changes = [];
  hops = [];
  song.full.forEach((c, i) => {
    const place = placeOfClass(c);
    if (place >= 0 && place !== hops.at(-1)?.place) hops.push({ time: song.beats[i].time, place });
    const tile = tileOf(c);
    if (tile >= 0 && tile !== changes.at(-1)?.tile) changes.push({ time: song.beats[i].time, tile });
  });
  $("bar").hidden = true;
  showTransport();
  seek.max = String(song.duration);
  lastBeat = -1;
  // Someone may have started a pattern while the song was being worked out: leave them to it.
  if (lesson) return showTransport();
  // If the browser wants a fresh click before it plays sound, the Play button is right there.
  player.play().catch(() => {});
}

/** Shows the song at the player's position. Everything is worked out from the time, so seeking just works. */
function showSong() {
  if (!heard || lesson) return;
  const { song } = heard;
  const t = player.currentTime;
  $("clock").textContent = `${clock(t)} / ${clock(song.duration)}`;
  seek.value = String(t);
  let i = 0;
  while (i + 1 < song.beats.length && song.beats[i + 1].time <= t + 0.01) i++;
  const chord = song.full[i] ?? NO_CHORD;
  const name = chordName(chord, flatsOf(song));
  const probs = probsAt(heard, t);
  const tiles = toTiles(probs);
  const tones = chordTones(chord);
  const past = changes.filter((c) => c.time <= t + 0.01);
  if (scene) Object.assign(scene.view, {
    ...picture(name, tileOf(chord), tones), tiles: toHeights(probs), flats: flatsOf(song),
    notes: Float32Array.from({ length: 12 }, (_, pc) => (tones.includes(pc) ? 1 : 0)),
    trail: past.slice(-9).map((c) => c.tile),
    step: past.length ? Math.min(1, (t - past[past.length - 1].time) / 0.4) : 1,
  });
  const place = placeOfClass(chord), route = hops.filter((h) => h.time <= t + 0.01), trail = route.slice(-9).map((h) => h.place);
  column.view = {
    levels: toPlaces(probs), main: place, seconds: placesInside(tones, place), name: fullName(name), partial: tones.length > 3, flats: flatsOf(song),
    trail, step: route.length ? hop((t - route[route.length - 1].time) * 1000, trail) : 1,
  };
  // The words change a few times a second, so they can be read.
  if (i === lastBeat && performance.now() - spoken < 220) return;
  lastBeat = i;
  spoken = performance.now();
  const others = Array.from(probs, (p, c) => ({ name: c === NO_CHORD ? "No chord" : c === UNKNOWN ? "Unsure" : chordName(c, flatsOf(song)), p, c }))
    .filter((g) => g.c !== chord && g.p >= 0.01).sort((a, b) => b.p - a.p).slice(0, 3);
  const tile = tileOf(chord);
  explain(name, tile, tones, flatsOf(song));
  explainMove(name, place, tones, trail, flatsOf(song));
  // "Some kind of C major" takes in C6, C7, Cmaj7 and so on: everything that is pooled on that tile.
  say(name, tile < 0 ? "No chord here" : `<b>${percent(tiles[tile])}</b> sure it is some kind of ${tileName(tile, flatsOf(song))}, <b>${percent(probs[chord])}</b> that it is exactly ${fullName(name)}`, others);
}

player.onplay = () => { $("play").textContent = "Pause"; };
player.onpause = () => { $("play").textContent = "Play"; };
const toggle = () => (player.paused ? void player.play() : player.pause());
$("play").onclick = toggle;
seek.oninput = () => { player.currentTime = Number(seek.value); };
$<HTMLInputElement>("file").onchange = (e) => {
  const input = e.target as HTMLInputElement;
  if (input.files?.[0]) void open(input.files[0], input.files[0].name);
  input.value = "";
};
$("demo").onclick = async () => {
  const r = await fetch(`${import.meta.env.BASE_URL}demo.mp3`).catch(() => null);
  if (r?.ok) void open(await r.blob(), "Demo");
  else fail("The demo couldn't be loaded.");
};
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files[0];
  if (f) void open(f, f.name);
});

(function loop() {
  requestAnimationFrame(loop);
  showSong();
})();

// ---------------------------------------------------------------------- live
// Same listening rhythm as the main page: name a chord soon after the strum, then hold the name while it rings.

let mic: Mic | null = null;
let opening = false;
let ready = false;
let waiting = false;
let steady = new Steady();
let trail: number[] = [];
let steppedAt = 0;
/** The same for the other view, whose places are finer than the donut's tiles. */
let route: number[] = [];
let hoppedAt = 0;

/** Model class for a plain chord name, to find the tile of names the model has no class for. */
const CLASS_OF = new Map(Array.from({ length: UNKNOWN }, (_, c) => [chordName(c), c]));
function understand(name: string, chord: number, notes: number[]) {
  if (chord >= 0) return { tile: tileOf(chord), tones: chordTones(chord), place: placeOfClass(chord) };
  const [top, bass] = name.split("/");
  const known = CLASS_OF.get(top);
  if (known !== undefined) return { tile: tileOf(known), place: placeOfClass(known), tones: [...chordTones(known), ...(bass ? chordTones(CLASS_OF.get(bass) ?? UNKNOWN).slice(0, 1) : [])] };
  const root = /^[A-G]#?/.exec(name)?.[0] ?? "C";
  const minor = /^m(?!aj)/.test(name.slice(root.length));
  const tones = notes.flatMap((v, pc) => (v > 0.5 ? [pc] : []));
  // The name says what was heard, so a power chord stays two notes even if an overtone rings along.
  const place = /^[A-G]#?5$/.test(name) ? -1 : placeOf(chordTones(CLASS_OF.get(root)!)[0], tones);
  return { tile: tileOf(CLASS_OF.get(root + (minor ? "m" : ""))!), tones, place };
}

function stopLive() {
  if (!mic) return;
  mic.close();
  mic = null;
  $("live").textContent = "Listen to my guitar";
  $("live").setAttribute("aria-pressed", "false");
  $("status").textContent = "Stopped listening.";
  clearView();
}

$("live").onclick = async () => {
  if (mic) return stopLive();
  if (opening) return;
  opening = true;
  job++;
  endLesson();
  heard = null;
  player.pause();
  $("transport").hidden = true;
  $("error").hidden = true;
  $("bar").hidden = true;
  clearView();
  $("status").textContent = "Getting the microphone ready";
  try {
    mic = await Mic.open();
    trail = [];
    route = [];
    steady = new Steady();
    if (scene) scene.view.flats = false;
    ask({ type: "warm" });
    $("live").textContent = "Stop listening";
    $("live").setAttribute("aria-pressed", "true");
    void listen();
  } catch (err) {
    const denied = err instanceof DOMException && err.name === "NotAllowedError";
    fail(denied ? "The browser blocked the microphone. Allow it in the address bar, then try again." : "No microphone could be opened.");
  }
  opening = false;
};

async function listen() {
  while (mic) {
    const m = mic;
    steady.level(performance.now() / 1000, m.level);
    if (ready && !waiting) {
      if (m.level < QUIET) {
        $("status").textContent = "Listening. Strum a chord and let it ring.";
        if (scene) scene.view = { ...quiet(), trail };
        column.view = { ...quietColumn(), trail: route };
        // Keep the last name in sight, greyed out, but claim nothing about the silence.
        $("chord").classList.add("idle");
        $("sure").textContent = trail.length ? "The last chord you played" : "";
        $("others").textContent = $("made").textContent = $("placed").textContent = $("moved").textContent = made = told = "";
        steady.silence();
      } else {
        waiting = true;
        const audio = await m.recent();
        ask({ type: "live", audio }, [audio.buffer]);
      }
    }
    if (scene) scene.view.step = Math.min(1, (performance.now() - steppedAt) / 400);
    column.view.step = hop(performance.now() - hoppedAt, route);
    await new Promise((r) => setTimeout(r, 60));
  }
}

function showLive(answer: LiveHeard) {
  if (!mic) return;
  const changed = steady.hear(performance.now() / 1000, answer);
  if (!steady.shown || !steady.probs) return;
  const { name, chord, p } = steady.shown;
  const { tile, tones, place } = understand(name, chord, steady.notes);
  if (changed && trail.at(-1) !== tile) {
    trail = [...trail, tile].slice(-9);
    steppedAt = performance.now();
    if (scene) scene.view.step = 0;
  }
  if (changed && place >= 0 && route.at(-1) !== place) {
    route = [...route, place].slice(-9);
    hoppedAt = performance.now();
  }
  const look = picture(name, tile, tones);
  // Overtones the chord doesn't account for may glimmer, but only its own notes light up.
  if (scene) Object.assign(scene.view, look, { tiles: toHeights(steady.probs), notes: steady.notes.map((x, pc) => (look.noteKinds[pc] ? x : x * 0.3)), trail });
  column.view = { levels: toPlaces(steady.probs), main: place, seconds: placesInside(tones, place), name: fullName(name), partial: tones.length > 3, flats: false, trail: route, step: hop(performance.now() - hoppedAt, route) };
  explain(name, tile, tones, false);
  explainMove(name, place, tones, route, false);
  $("status").textContent = "Listening";
  say(name, `<b>${percent(p)}</b> sure it is ${fullName(name)}`, steady.ranked.filter((r) => r.name !== name && r.p >= 0.01));
}

worker.onmessage = ({ data }: MessageEvent<Answer>) => {
  if (data.type === "progress") {
    if (data.id === undefined ? !heard : data.id === job) {
      $("status").textContent = data.stage;
      $<HTMLProgressElement>("bar").value = data.p;
    }
  } else if (data.type === "ready") ready = true;
  else if (data.type === "live") { waiting = false; showLive(data.heard); }
  else if (data.type === "song") { if (data.id === job) songReady(data.heard); }
  else {
    waiting = false;
    if (data.id === undefined) { stopLive(); fail(`Live mode stopped: ${data.message}`); }
    else if (data.id === job) fail(`The song couldn't be analysed: ${data.message}`);
  }
};

// ------------------------------------------------------------------ patterns

const strings = new Pluck();
/** One tour, told twice: on the donut and in the space of note movement, step for step. */
let lesson: { id: string; share: Pattern; move: MovePattern } | null = null;
const telling = () => (moving ? lesson!.move : lesson!.share);
let stepAt = 0;
let timer = 0;
let running = false;
let drawing = 0;

$("pattern-list").append(...PATTERNS.map((p) => {
  const button = Object.assign(document.createElement("button"), { onclick: () => startLesson(p) });
  button.dataset.id = p.id;
  return button;
}));

function startLesson(p: Pattern) {
  if (mic) stopLive();
  player.pause();
  lesson = { id: p.id, share: p, move: MOVES.find((m) => m.id === p.id)! };
  $("transport").hidden = $("now").hidden = $("key").hidden = $("status").hidden = $("error").hidden = true;
  $("lesson").hidden = false;
  document.body.classList.add("learning");
  for (const b of $("pattern-list").children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.id === p.id));
  title();
  $("readout").scrollTop = 0;
  scrollTo({ top: 0 });
  if (scene) scene.view = { ...quiet(), flats: !!p.flats, keep: p.keep, stand: p.stand };
  column.view = quietColumn();
  follow(true);
  go(0, true);
}

function title() {
  $("lesson-title").textContent = telling().title;
  $("lesson-about").textContent = telling().about;
}

function go(to: number, play: boolean) {
  if (!lesson) return;
  clearTimeout(timer);
  const { share, move } = lesson, { steps } = telling();
  stepAt = Math.min(steps.length - 1, Math.max(0, to));
  const step = steps[stepAt], tile = share.steps[stepAt], place = move.steps[stepAt], last = stepAt === steps.length - 1;
  running = play && !last;
  write($("lesson-name"), /^[A-G][#b]?$/.test(step.name) ? `${step.name} note` : step.name);
  $("lesson-say").textContent = step.say;
  $("lesson-count").textContent = `Step ${stepAt + 1} of ${steps.length}`;
  $("run").textContent = running ? "Pause" : last ? "Play again" : "Play";
  $<HTMLButtonElement>("back").disabled = !stepAt;
  $<HTMLButtonElement>("next").disabled = last;
  if (scene) {
    Object.assign(scene.view, {
      tiles: tile.heights, kinds: tile.kinds, notes: tile.notes, noteKinds: tile.noteKinds, links: tile.links, linkKinds: tile.linkKinds,
      current: tile.main, name: tile.name, second: `inside ${tile.name}`, trail: share.trail ? share.steps.slice(0, stepAt + 1).map((s) => s.main) : [],
    });
  }
  const { trail } = place, arrived = trail.length === (move.steps[stepAt - 1]?.trail.length ?? 0);
  column.view = { levels: place.levels, main: place.main, seconds: place.inside, group: place.group, stand: move.stand, name: place.name, partial: place.partial, flats: !!move.flats, trail, step: arrived ? 1 : 0 };
  // The trail draws itself towards the new chord.
  const from = performance.now(), turn = ++drawing;
  const draw = () => {
    if (!lesson || turn !== drawing) return;
    const ms = performance.now() - from;
    if (scene) scene.view.step = Math.min(1, ms / 400);
    column.view.step = arrived ? 1 : hop(ms, trail);
    if (ms < 400 || column.view.step < 1) requestAnimationFrame(draw);
  };
  draw();
  strings.play(step.pitches);
  if (running) timer = window.setTimeout(() => go(stepAt + 1, true), step.seconds * 1000);
}

function endLesson() {
  if (!lesson) return;
  clearTimeout(timer);
  strings.stop();
  lesson = null;
  running = false;
  $("lesson").hidden = true;
  $("status").hidden = false;
  document.body.classList.remove("learning");
  for (const b of $("pattern-list").children) b.setAttribute("aria-pressed", "false");
  clearView();
  if (heard) { showTransport(); lastBeat = -1; }
}

function runLesson() {
  if (!lesson) return;
  if (running) { clearTimeout(timer); running = false; $("run").textContent = "Play"; return; }
  const last = stepAt === lesson.share.steps.length - 1;
  go(last ? 0 : stepAt, true);
}
$("run").onclick = runLesson;
$("back").onclick = () => go(stepAt - 1, false);
$("next").onclick = () => go(stepAt + 1, false);
$("again").onclick = () => go(0, true);
$("done").onclick = () => { const id = lesson?.id; endLesson(); $("pattern-list").querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus(); };
$("sound").onclick = () => {
  strings.on = !strings.on;
  if (!strings.on) strings.stop();
  $("sound").setAttribute("aria-pressed", String(strings.on));
};

// ---------------------------------------------------------------------- view

/** How far along its line a move is. A longer line takes longer, so the speed is the same for all. */
function hop(ms: number, trail: readonly number[]) {
  const [a, b] = trail.slice(-2);
  return b === undefined ? 1 : Math.min(1, ms / (250 + 90 * movement(a, b).total));
}

const HELLO = [$("status").textContent!, "Every name is a chord of three notes. The shorter the way between two chords, the less their notes move. Play something, or try a pattern below. Drag the picture to look round it."];
function show(movement: boolean) {
  const changed = movement !== moving;
  if (HELLO.includes($("status").textContent!)) $("status").textContent = HELLO[Number(movement)];
  moving = movement;
  column.on = movement;
  if (scene) scene.on = !movement;
  document.body.classList.toggle("moving", movement);
  $("by-sharing").setAttribute("aria-pressed", String(!movement));
  $("by-moving").setAttribute("aria-pressed", String(movement));
  stage.setAttribute("aria-label", `${movement ? "3D space of three-note chords" : "3D chord map"}. Arrow keys turn it, plus and minus zoom, 0 resets the view.`);
  for (const b of $("pattern-list").children as HTMLCollectionOf<HTMLElement>) {
    const p = (movement ? MOVES : PATTERNS).find((x) => x.id === b.dataset.id)!;
    b.textContent = p.title;
    b.title = p.about;
  }
  // A tour carries on from the same step, told for the view now on show.
  if (lesson && changed) { title(); go(stepAt, running); }
  history.replaceState(null, "", movement ? "#movement" : location.pathname + location.search);
}
$("by-sharing").onclick = () => show(false);
$("by-moving").onclick = () => show(true);
addEventListener("hashchange", () => show(location.hash === "#movement"));
show(location.hash === "#movement");

function follow(on: boolean) {
  column.follow = on;
  if (scene) scene.follow = on;
  $("follow").setAttribute("aria-pressed", String(on));
}
$("follow").onclick = () => follow(!column.follow);
$("glass").onclick = () => {
  if (!scene) return;
  scene.glass = !scene.glass;
  $("glass").setAttribute("aria-pressed", String(scene.glass));
};
$("closer").onclick = () => eye()?.zoom(1.2);
$("further").onclick = () => eye()?.zoom(1 / 1.2);

const fingers = new Map<number, { x: number; y: number }>();
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
stage.addEventListener("pointerdown", (e) => {
  if ((e.target as HTMLElement).closest("#view, #which")) return;
  stage.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
stage.addEventListener("pointermove", (e) => {
  const was = fingers.get(e.pointerId);
  if (!was) return;
  const gap = fingers.size === 2 ? spread() : 0;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (gap) return eye()?.zoom(spread() / gap);
  if (fingers.size > 1 || (e.clientX === was.x && e.clientY === was.y)) return;
  follow(false);
  eye()?.turn((e.clientX - was.x) * 0.006, (e.clientY - was.y) * 0.006);
});
for (const type of ["pointerup", "pointercancel"] as const) stage.addEventListener(type, (e) => { fingers.delete(e.pointerId); });
stage.addEventListener("wheel", (e) => { e.preventDefault(); eye()?.zoom(Math.exp(-e.deltaY * 0.0012)); }, { passive: false });

const KEYS: Record<string, () => void> = {
  ArrowLeft: () => { follow(false); eye()?.turn(-0.2, 0); },
  ArrowRight: () => { follow(false); eye()?.turn(0.2, 0); },
  ArrowUp: () => { follow(false); eye()?.turn(0, -0.15); },
  ArrowDown: () => { follow(false); eye()?.turn(0, 0.15); },
  "+": () => eye()?.zoom(1.2),
  "=": () => eye()?.zoom(1.2),
  "-": () => eye()?.zoom(1 / 1.2),
  0: () => { eye()?.reset(); follow(true); },
};
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement;
  if (e.code === "Space" && (heard || lesson) && !target.closest("button,input,a,summary")) { e.preventDefault(); if (lesson) runLesson(); else toggle(); }
  else if (e.key === "Escape" && lesson) endLesson();
  else if (target === stage && KEYS[e.key]) { e.preventDefault(); KEYS[e.key](); }
});

if (matchMedia("(min-width: 721px)").matches) $<HTMLDetailsElement>("help").open = true;
if (import.meta.env.DEV) Object.assign(window, { space: { scene, column, player, strings, get heard() { return heard; } } });
