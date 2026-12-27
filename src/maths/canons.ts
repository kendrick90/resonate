// Rhythms that tile time: every voice plays the same rhythm, starting later, and together they hit every beat once.

import { COLOUR, FONT, MIDDLE_C, NOTE, TAU, button, choice, drag, el, mod, noteColour, readout, row, sheet, slider, type Mounted, type Piece } from "./kit.ts";
import { looper, pluck } from "./necklaces.ts";

// ---- The maths ---------------------------------------------------------------------------------------
// Beats are counted from 0 here and from 1 on the page.

/** A voice comes in on beat `start`; `back` means it plays the rhythm backwards, first hit still on `start`. */
export interface Voice { start: number; back?: boolean }
export const beatsOf = (rhythm: number[], { start, back }: Voice, loop: number) => {
  const last = Math.max(...rhythm), first = Math.min(...rhythm);
  return rhythm.map((a) => mod(start + (back ? last + first - a : a), loop));
};
/** Which voices hit each beat. */
export const cover = (rhythm: number[], voices: Voice[], loop: number) => {
  const out: number[][] = Array.from({ length: loop }, () => []);
  voices.forEach((v, i) => beatsOf(rhythm, v, loop).forEach((b) => out[b].push(i)));
  return out;
};
export const tiles = (rhythm: number[], voices: Voice[], loop: number) => cover(rhythm, voices, loop).every((v) => v.length === 1);
/** True if the pattern already repeats inside the loop. */
export const repeats = (set: number[], loop: number) => Array.from({ length: loop - 1 }, (_, i) => i + 1).some((by) => set.every((x) => set.includes(mod(x + by, loop))));

/**
 * Tries every way to bring voices in until each beat is hit exactly once; undefined means there is no way.
 * It always fills the first empty beat next, so nothing is missed. Loops up to 30 beats, since each beat is one bit.
 */
export function findEntries(rhythm: number[], loop: number, backwards = false): Voice[] | undefined {
  if (!rhythm.length || loop % rhythm.length) return undefined;
  const all = 2 ** loop - 1, dead = new Set<number>(), options: { voice: Voice; bits: number }[] = [];
  for (const back of backwards ? [false, true] : [false]) for (let start = 0; start < loop; start++) options.push({ voice: back ? { start, back } : { start }, bits: beatsOf(rhythm, { start, back }, loop).reduce((s, b) => s | (1 << b), 0) });
  const fill = (done: number): Voice[] | undefined => {
    if (done === all) return [];
    if (dead.has(done)) return undefined;
    const hole = ~done & -~done; // the lowest beat not yet hit
    for (const { voice, bits } of options) if (bits & hole && !(bits & done)) { const rest = fill(done | bits); if (rest) return [voice, ...rest]; }
    dead.add(done);
    return undefined;
  };
  // Turning a whole solution changes nothing, so one voice may as well start on the first beat.
  const rest = fill(options[0].bits);
  return rest && [options[0].voice, ...rest].sort((a, b) => a.start - b.start);
}

export interface Preset { button: string; loop: number; rhythm: number[]; voices: Voice[]; say: string }
const at = (...starts: number[]): Voice[] => starts.map((start) => ({ start }));
export const PRESETS: Preset[] = [
  { button: "Two voices", loop: 8, rhythm: [0, 1, 4, 5], voices: at(0, 2), say: "" },
  { button: "Three voices", loop: 12, rhythm: [0, 1, 3, 6], voices: at(0, 4, 8), say: "Eight different four-note rhythms, not counting turns, fit these three entries." },
  { button: "Habanera and its mirror", loop: 8, rhythm: [0, 3, 4, 6], voices: [{ start: 0 }, { start: 7, back: true }], say: "Voice 2 is the habanera played backwards. No forward copy fits." },
  { button: "Tresillo in 8", loop: 8, rhythm: [0, 3, 6], voices: at(0, 1), say: "" },
  { button: "Tresillo in 9", loop: 9, rhythm: [0, 3, 6], voices: at(0, 1, 2), say: "One beat more, and the tresillo's hits fit after all." },
  { button: "Vuza, 72 beats", loop: 72, rhythm: [0, 19, 20, 24, 25, 31, 44, 48, 55, 61, 67, 68], voices: at(0, 38, 46, 54, 56, 64), say: "Neither the rhythm nor the list of entries repeats inside the loop, which is very rare." },
];

/** A tall stack of thirds from the C below middle C, so neighbouring voices differ in pitch and in colour. */
const STACK = [0, 4, 7, 11, 14, 18, 21, 25];
const pitchOf = (voice: number) => STACK[voice % STACK.length] - 12;

/** "1, 4 and 9", counted from 1. */
const list = (beats: number[]) => { const b = beats.map((x) => x + 1); return b.length > 1 ? `${b.slice(0, -1).join(", ")} and ${b[b.length - 1]}` : String(b[0]); };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Says in words how the canon stands. */
export function verdict(rhythm: number[], voices: Voice[], loop: number) {
  if (!rhythm.length) return "Tap some hits to make a rhythm.";
  const c = cover(rhythm, voices, loop), empty = c.flatMap((v, b) => (v.length ? [] : [b])), twice = c.flatMap((v, b) => (v.length > 1 ? [b] : []));
  if (!empty.length && !twice.length) return `It fits: ${plural(voices.length, "voice")} hit all ${loop} beats, each exactly once.`;
  const some = (beats: number[], what: string) => beats.length ? [beats.length > 8 ? `${beats.length} beats ${beats.length > 1 ? "are" : "is"} ${what}` : `beat${beats.length > 1 ? "s" : ""} ${list(beats)} ${beats.length > 1 ? "are" : "is"} ${what}`] : [];
  const why = loop % rhythm.length ? ` It can never fit: ${loop} beats cannot be shared out in lots of ${rhythm.length}.` : "";
  return `Not yet: ${[...some(twice, "hit more than once"), ...some(empty, "empty")].join(", and ")}.${why}`;
}

// ---- The piece ---------------------------------------------------------------------------------------------

function mount(box: HTMLElement): Mounted {
  let loop = 12, rhythm: number[] = [], voices: Voice[] = [], off = new Set<number>(), speed = 240, oneByOne = false, note = "";
  /** Voices sounding on this step. One by one, a new voice joins each time round. */
  const sounding = (step: number) => voices.map((_, i) => !off.has(i) && (!oneByOne || step < 0 || i <= Math.floor(step / loop)));

  const player = looper(() => 60 / speed, (step, when, bus) => {
    const on = sounding(step);
    cover(rhythm, voices, loop)[step % loop].forEach((v) => { if (on[v]) pluck(bus, MIDDLE_C * 2 ** (pitchOf(v) / 12), when, 0.7, 0.32); });
  });

  // The grid breaks into lines, like written music, so that a long loop stays readable on a phone.
  const LABEL = 30;
  const layout = (w: number) => {
    const phone = w < 520, ring = phone ? Math.min(w, 270) : 250, wide = phone ? w : w - ring - 20;
    const across = Math.min(loop, 24), lines = Math.ceil(loop / across), cell = Math.min(44, (wide - LABEL) / across);
    const tall = Math.min(cell, Math.max(15, Math.min(34, 300 / (voices.length + 1) / lines))), lineHigh = 20 + tall * voices.length + 6 + Math.max(tall, 17) + 14;
    const grid = lines * lineHigh;
    return { phone, ring, wide, across, lines, cell, tall, lineHigh, grid, high: phone ? grid + ring + 6 : Math.max(grid, ring) };
  };
  const s = sheet(box, "A grid with one row per voice and one column per beat, a bottom row that fills up, and the same canon drawn round a ring.", 0.5, (c, w, h) => {
    const l = layout(w), heard = player.heard(), now = heard < 0 ? -1 : Math.floor(heard) % loop, on = sounding(Math.floor(heard));
    const full = cover(rhythm, voices, loop).map((v) => v.filter((i) => on[i]));
    const shade = (v: number, alpha = 1) => noteColour(mod(pitchOf(v), 12), alpha), print = COLOUR.dark ? "#0b1d18" : "#fff";
    const box = (x: number, y: number, wide: number, tall: number) => { const gap = wide > 24 ? 2 : 1; c.beginPath(); c.roundRect(x + gap, y + gap, wide - 2 * gap, tall - 2 * gap, Math.min(5, wide / 5)); };
    c.textAlign = "center";
    c.textBaseline = "middle";

    for (let line = 0; line < l.lines; line++) {
      const top = l.phone ? line * l.lineHigh : line * l.lineHigh + (h - l.grid) / 2, sum = top + 20 + l.tall * voices.length + 6, sumTall = Math.max(l.tall, 17);
      const beats = Math.min(l.across, loop - line * l.across), x = (i: number) => LABEL + i * l.cell;
      if (now >= 0 && Math.floor(now / l.across) === line) { c.globalAlpha = 0.4; c.fillStyle = COLOUR.play; c.beginPath(); c.roundRect(x(now % l.across), top, l.cell, sum + sumTall - top, 4); c.fill(); c.globalAlpha = 1; }
      c.font = `12px ${FONT}`;
      for (let i = 0; i < beats; i++) {
        const b = line * l.across + i;
        if (l.cell >= 22 || i % 4 === 0) { c.fillStyle = COLOUR.soft; c.fillText(String(b + 1), x(i) + l.cell / 2, top + 10); }
      }
      voices.forEach((v, r) => {
        const y = top + 20 + r * l.tall, mine = beatsOf(rhythm, v, loop);
        c.fillStyle = on[r] ? COLOUR.ink : COLOUR.soft;
        c.font = `${on[r] ? 650 : 400} 12px ${FONT}`;
        c.fillText(`${r + 1}${v.back ? " ◂" : ""}`, 13, y + l.tall / 2);
        for (let i = 0; i < beats; i++) {
          box(x(i), y, l.cell, l.tall);
          if (mine.includes(line * l.across + i)) { c.fillStyle = shade(r, on[r] ? 1 : 0.22); c.fill(); }
          else { c.globalAlpha = 0.45; c.fillStyle = COLOUR.line; c.fill(); c.globalAlpha = 1; }
        }
      });
      // What all the voices make together: the voice's number, a black box with a count for a clash, an outline for a hole.
      c.fillStyle = COLOUR.soft;
      c.font = `650 12px ${FONT}`;
      c.fillText("All", 13, sum + sumTall / 2);
      for (let i = 0; i < beats; i++) {
        const who = full[line * l.across + i];
        box(x(i), sum, l.cell, sumTall);
        if (!who.length) { c.strokeStyle = COLOUR.soft; c.lineWidth = 1; c.stroke(); continue; }
        c.fillStyle = who.length > 1 ? COLOUR.ink : shade(who[0]);
        c.fill();
        c.fillStyle = who.length > 1 ? COLOUR.bg : print;
        c.font = `${l.cell < 15 && who.length === 1 && who[0] > 8 ? 400 : 650} 12px ${FONT}`;
        c.fillText(who.length > 1 ? `${l.cell > 22 ? "×" : ""}${who.length}` : String(who[0] + 1), x(i) + l.cell / 2, sum + sumTall / 2 + 0.5);
      }
    }

    // The same thing round a ring: every voice is one shape, turned.
    const x0 = l.phone ? w / 2 : w - l.ring / 2, y0 = l.phone ? h - l.ring / 2 : h / 2, R = l.ring / 2 - 29, bead = Math.min(11, (TAU * R) / loop / 2.4);
    const place = (b: number, r = R) => [x0 + r * Math.sin((TAU * b) / loop), y0 - r * Math.cos((TAU * b) / loop)] as const;
    c.lineWidth = loop > 24 ? 1.25 : 2;
    voices.forEach((v, r) => {
      if (!on[r] || !rhythm.length) return;
      c.beginPath();
      for (const b of beatsOf(rhythm, v, loop).sort((p, q) => p - q)) c.lineTo(...place(b));
      c.closePath();
      c.fillStyle = shade(r, 0.08); c.fill();
      c.strokeStyle = shade(r, 0.8); c.stroke();
    });
    full.forEach((who, b) => {
      c.beginPath(); c.arc(...place(b), who.length ? bead : bead * 0.6, 0, TAU);
      c.fillStyle = who.length > 1 ? COLOUR.ink : who.length ? shade(who[0]) : COLOUR.bg;
      c.fill();
      if (!who.length) { c.strokeStyle = COLOUR.soft; c.lineWidth = 1; c.stroke(); }
      if (b === now) { c.strokeStyle = COLOUR.play; c.lineWidth = 3; c.beginPath(); c.arc(...place(b), bead + 4, 0, TAU); c.stroke(); }
      if (loop <= 24 || b % 12 === 0) { c.fillStyle = COLOUR.soft; c.font = `12px ${FONT}`; c.fillText(String(b + 1), ...place(b, R + bead + 10)); }
    });
  });
  const fit = () => { const w = box.clientWidth; if (w) s.canvas.style.aspectRatio = `${w} / ${Math.ceil(layout(w).high)}`; };
  new ResizeObserver(fit).observe(box);

  const say = readout(box);
  const pick = choice(row(box), "Canons", PRESETS.map((p) => p.button), 1, (i) => use(PRESETS[i]));
  const main = row(box);
  const play = button(main, "Play", () => { if (player.playing) stop(); else { player.start(); s.run(() => player.playing); show(); } });
  choice(main, "Voices", ["All at once", "Join one by one"], 0, (i) => { oneByOne = i === 1; show(); });
  const switches = row(box), taps = row(box), entries = row(box), tools = row(box);
  button(tools, "Find entries that fit", () => {
    const forward = findEntries(rhythm, loop), found = forward ?? findEntries(rhythm, loop, true);
    if (found) { voices = found; off.clear(); }
    note = forward ? "" : found ? "No set of forward copies fits, but it works when some voices play it backwards." : loop % rhythm.length || !rhythm.length ? "" : "Every way to bring the voices in was tried, forwards and backwards, and none fits.";
    show(true);
  });
  button(tools, "Turn the last voice backwards", () => { const v = voices[voices.length - 1]; if (v) v.back = !v.back; note = ""; show(true); });
  const size = slider(row(box), "Beats in the loop", { min: 4, max: 24, value: 12 }, (v) => `${v} beats`, (v) => { loop = v; rhythm = rhythm.filter((a) => a < v); voices = voices.filter((x) => x.start < v); off.clear(); note = ""; show(true); });
  slider(size.input.parentElement!.parentElement!, "Speed", { min: 90, max: 600, step: 10, value: speed }, (v) => `${v} beats a minute`, (v) => { speed = v; });

  /** A row of buttons, kept between changes so that the keyboard does not lose its place. */
  function keys(box: HTMLElement, name: string, count: number, on: (i: number) => boolean, label: (i: number) => string, full: (i: number) => string, press: (i: number) => void) {
    const group = (box.querySelector(".choice") ?? box.appendChild(el("div", { className: "choice" }))) as HTMLElement;
    if (!box.querySelector(".choice-name")) { box.prepend(el("span", { className: "choice-name", textContent: name })); group.setAttribute("role", "group"); group.setAttribute("aria-label", name); }
    while (group.children.length > count) group.lastChild!.remove();
    while (group.children.length < count) { const i = group.children.length, b = el("button", { onclick: () => press(i) }); b.style.minWidth = "2.35rem"; b.style.paddingInline = ".3rem"; group.append(b); }
    [...group.children].forEach((b, i) => { b.textContent = label(i); b.setAttribute("aria-label", full(i)); b.setAttribute("aria-pressed", String(on(i))); });
  }
  const flip = <T>(items: T[], item: T, same: (x: T) => boolean) => (items.some(same) ? items.filter((x) => !same(x)) : [...items, item]);
  const hit = (a: number) => { rhythm = flip(rhythm, a, (x) => x === a).sort((p, q) => p - q); note = ""; show(true); };
  const enter = (b: number) => { voices = flip(voices, { start: b }, (v) => v.start === b).sort((p, q) => p.start - q.start); off.clear(); note = ""; show(true); };

  function use(p: Preset) {
    [loop, rhythm, voices, note] = [p.loop, [...p.rhythm], p.voices.map((v) => ({ ...v })), p.say];
    off.clear();
    show();
  }
  function show(edited = false) {
    if (edited) pick.set(-1);
    const short = loop <= 24;
    for (const r of [taps, entries, tools]) r.hidden = !short;
    keys(switches, "Switch voices", voices.length, (i) => !off.has(i), (i) => `${i + 1} ${NOTE[mod(pitchOf(i), 12)]}`, (i) => `Voice ${i + 1}, note ${NOTE[mod(pitchOf(i), 12)]}, comes in on beat ${voices[i].start + 1}`, (i) => { if (!off.delete(i)) off.add(i); show(); });
    if (short) {
      keys(taps, "The rhythm", loop, (i) => rhythm.includes(i), (i) => String(i + 1), (i) => `Hit on beat ${i + 1}`, hit);
      keys(entries, "Voices come in on", loop, (i) => voices.some((v) => v.start === i), (i) => String(i + 1), (i) => `A voice comes in on beat ${i + 1}`, enter);
    }
    size.set(loop);
    play.textContent = player.playing ? "Stop" : "Play";
    const on = voices.filter((_, i) => !off.has(i)), parts = [verdict(rhythm, voices, loop)];
    if (off.size) parts.push(`${on.length} of ${voices.length} voices switched on: ${cover(rhythm, on, loop).filter((v) => v.length).length} beats filled so far.`);
    if (note) parts.push(note);
    if (voices.some((v) => v.back)) parts.push("An arrow beside a voice's number means it plays backwards.");
    say(parts.join(" "));
    fit();
    s.redraw();
  }
  function stop() { player.stop(); s.stop(); play.textContent = "Play"; s.redraw(); }

  // Tapping a voice's row adds or takes away that hit, for every voice at once.
  drag(s.canvas, (x, y, first) => {
    const l = layout(s.canvas.clientWidth), top = l.phone ? 0 : (s.canvas.clientHeight - l.grid) / 2, line = Math.floor((y - top) / l.lineHigh);
    const i = Math.floor((x - LABEL) / l.cell), r = Math.floor((y - top - line * l.lineHigh - 20) / l.tall), v = voices[r], b = line * l.across + i;
    if (!first || line < 0 || line >= l.lines || i < 0 || i >= l.across || b >= loop || !v) return false;
    hit(mod(v.back ? v.start + Math.max(...rhythm) + Math.min(...rhythm) - b : b - v.start, loop));
  });
  use(PRESETS[1]);
  return { redraw: s.redraw, stop };
}

export const canons: Piece = {
  id: "canons",
  title: "Rhythms that tile time",
  see: "Each row is one voice. They all play the same rhythm, but each comes in later, and the loop goes round. The bottom row adds them up: a number says which voice has that beat, an outline is a hole, and a dark box is a clash.",
  why: "A round like Frère Jacques is one tune starting at different times. Here the rhythm is chosen so well that the voices never bump into each other and never leave a gap, so together they sound like one steady stream.",
  tryThis: "Choose Join one by one and press Play to hear the holes fill up. Then change a hit in the rhythm, and press Find entries that fit.",
  limits: "Emmanuel Amiot says no formula is known that gives or even counts them all. And this remark is ours: a rhythm that fills time perfectly is a puzzle solved, not always good music.",
  who: "Dan Tudor Vuza, 1991, as told by Franck Jedrzejewski and by Emmanuel Amiot. The eight rhythms for three voices were counted by Rachel Hall and Paul Klingsberg, 2004.",
  links: [["Jedrzejewski's paper (preprint)", "https://arxiv.org/abs/1304.6609"], ["Amiot for the CNRS", "https://www.insmi.cnrs.fr/en/cnrsinfo/maths-musique-6-canons-rythmiques"], ["Hall and Klingsberg", "https://archive.bridgesmathart.org/2004/bridges2004-189.html"]],
  mount,
};
