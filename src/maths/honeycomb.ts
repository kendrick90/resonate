// Notes and chords on one map: a note in every hexagon, a chord at every corner.

import { corners, flat, longName, middle, named, shortName, type Pair } from "../family/geometry.ts";
import { COLOUR, FONT, MIDDLE_C, NOTE, button, choice, drag, mod, noteColour, readout, row, sheet, sound, type Piece } from "./kit.ts";

// ---- Shared by the three flat maps (honeycomb, skips, nets) ----------------------------------------

/** Pitches with every note always in the same octave, so a note two chords share really does stay put. A root is doubled in the bass. */
export function voice(notes: number[], root?: number) {
  const steps = notes.map((n) => mod(n + 5, 12) - 5);
  if (root !== undefined) steps.push(mod(root + 5, 12) - 17);
  return steps.map((x) => MIDDLE_C * 2 ** (x / 12));
}
/** Calls `each` with 0, 1, 2 ... one at a time, then `done`. Returns a way to stop early. */
export function inTurn(count: number, seconds: number, each: (i: number) => void, done: () => void) {
  let timer = 0;
  const go = (i: number) => { if (i === count) return done(); each(i); timer = window.setTimeout(go, seconds * 1000, i + 1); };
  go(0);
  return () => clearTimeout(timer);
}
export type Glow = 0 | 1 | 2 | 3; // off, a copy elsewhere, lit, chosen
/** A name on a rounded tag, or in a circle when `round`. Brighter for a higher glow; the letters stay in ink so they can always be read. */
export function tag(c: CanvasRenderingContext2D, x: number, y: number, text: string, pc: number, glow: Glow, round = false) {
  const size = round ? 14 : 12.5;
  c.font = `${glow > 1 || round ? 650 : 450} ${size}px ${FONT}`;
  const h = round ? 30 : 20, w = round ? 30 : c.measureText(text).width + 11;
  c.beginPath();
  c.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
  c.fillStyle = COLOUR.card;
  c.fill();
  c.fillStyle = noteColour(pc, [round ? 0.12 : 0, 0.16, 0.34, 0.5][glow]);
  c.fill();
  c.strokeStyle = glow ? noteColour(pc, glow > 1 ? 1 : 0.6) : COLOUR.line;
  c.lineWidth = [1, 1.25, 2, 3.5][glow];
  c.stroke();
  c.fillStyle = COLOUR.ink;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(text, x, y + 0.5);
}
export function shape(c: CanvasRenderingContext2D, ps: Pair[], fill: string) {
  c.beginPath();
  for (const p of ps) c.lineTo(...p);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}
export function line(c: CanvasRenderingContext2D, p: Pair, q: Pair, colour: string, width: number) {
  c.beginPath();
  c.moveTo(...p);
  c.lineTo(...q);
  c.strokeStyle = colour;
  c.lineWidth = width;
  c.stroke();
}
export const byDistance = <T>(items: T[], where: (item: T) => Pair, [x, y]: Pair) => {
  const far = (item: T) => { const p = where(item); return Math.hypot(p[0] - x, p[1] - y); };
  return items.reduce((best, item) => (far(item) < far(best) ? item : best));
};
export const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

// ---- The map -----------------------------------------------------------------------------------------

export type Kind = "note" | "maj" | "min";
/** A place on the map: `at` counts fifths and major thirds from the middle, to the note itself or to a chord's root. */
export interface Place { kind: Kind; at: Pair }
export const pcAt = ([a, b]: Pair) => mod(7 * a + 4 * b, 12);
/** Places with the same name are the same note or chord. */
export const nameOf = (p: Place) => (p.kind === "note" ? NOTE[pcAt(p.at)] : shortName(named(pcAt(p.at), p.kind)));
const inWords = (p: Place) => (p.kind === "note" ? `the note ${nameOf(p)}` : longName(named(pcAt(p.at), p.kind)));
const same = (p: Place, q: Place) => p.kind === q.kind && p.at[0] === q.at[0] && p.at[1] === q.at[1];
/** The notes a place is made of: itself, or a chord's three. */
const notesOf = (p: Place) => (p.kind === "note" ? [p.at] : corners(p.at, p.kind === "min"));
/** Where it is drawn: a chord sits in the middle of its three notes. */
export const spotOf = (p: Place) => flat(middle(notesOf(p))).slice(0, 2) as Pair;
const sharedBy = (p: Place, q: Place) => notesOf(p).filter((n) => notesOf(q).some((m) => m[0] === n[0] && m[1] === n[1])).length;
/** One step joins a note to a chord that contains it, or two chords that share two notes. */
export const joined = (p: Place, q: Place) => !same(p, q) && (p.kind === "note" && q.kind === "note" ? false : sharedBy(p, q) === (p.kind === "note" || q.kind === "note" ? 1 : 2));

const KINDS: Kind[] = ["note", "maj", "min"];
export function places(reach: number, [a0, b0]: Pair = [0, 0]) {
  const out: Place[] = [];
  for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (const kind of KINDS) out.push({ kind, at: [a0 + a, b0 + b] });
  return out;
}
/** Six neighbours: a note's chords in the order they stand around it, or a chord's root, third and fifth and then its three chords. */
export function neighbours(p: Place) {
  const [x, y] = spotOf(p), angle = (q: Place) => { const [u, v] = spotOf(q); return mod(Math.atan2(v - y, u - x), Math.PI * 2); };
  const near = places(1, p.at).filter((q) => joined(p, q)).sort((q, r) => angle(q) - angle(r));
  return p.kind === "note" ? near : [...[0, 2, 1].map((i): Place => ({ kind: "note", at: notesOf(p)[i] })), ...near.filter((q) => q.kind !== "note")];
}

// ---- The drawing ---------------------------------------------------------------------------------------

type View = "both" | "notes" | "chords";
const VIEWS: View[] = ["both", "notes", "chords"];

export const honeycomb: Piece = {
  id: "honeycomb",
  title: "Notes and chords on one honeycomb",
  see: "Every hexagon holds a note, and every corner holds a chord made of the three notes around it. Where two chords are joined, they share two notes. The map repeats for ever, so whatever you choose lights up again, more faintly, wherever it comes back.",
  tryThis: "Tap the note C and hear the only six major and minor chords that contain it. Then tap one of those chords and see which three notes hold it up.",
  why: "Read it from a note and you get chords for a melody: hold one note and any chord around it will fit. Read it from a chord and you get its closest relatives. Bend this flat map round until the repeats meet and it becomes the site's 3D donut, with no names hidden at the back.",
  limits: "Only plain major and minor chords are here: sevenths, sus chords and the order of the notes are left out. Sharing notes is also just one reason two chords go well together.",
  who: "The net of notes goes back to Leonhard Euler (1739), and the net of chords was drawn by several people later. Jeffrey Boland and Lane Hughston put both on one honeycomb in a 2026 preprint, which means other experts may not have checked it yet; they mention a similar one by Cubarsi (2024).",
  links: [["The same map as a 3D donut", "space.html"], ["Boland and Hughston 2026", "https://arxiv.org/abs/2604.19960"], ["Tymoczko 2010", "https://mtosmt.org/issues/mto.10.16.1/mto.10.16.1.tymoczko.html"]],
  mount(box) {
    let view: View = "both", chosen: Place = { kind: "note", at: [0, 0] }, near = neighbours(chosen), sounding: Place | undefined, stopTurn = () => {};
    let scale = 100, middleX = 0, middleY = 0;
    const small = innerWidth < 720;
    const xy = (p: Place): Pair => { const [x, y] = spotOf(p); return [middleX + x * scale, middleY - y * scale]; };
    const onSheet = ([x, y]: Pair, edge: number) => x > edge && x < 2 * middleX - edge && y > edge && y < 2 * middleY - edge;
    const all = places(11);

    const board = sheet(box, "A honeycomb with a note in each hexagon and a chord at each corner", small ? 1.32 : 0.88, (c, w, h) => {
      scale = w / (small ? 4.65 : 6.55);
      [middleX, middleY] = [w / 2, h / 2];
      const seen = all.filter((p) => onSheet(xy(p), -scale)), names = new Set(near.map(nameOf)), own = nameOf(chosen);
      const glow = (p: Place): Glow => same(p, chosen) || (sounding && same(p, sounding)) ? 3 : near.some((q) => same(p, q)) ? 2 : names.has(nameOf(p)) || nameOf(p) === own ? 1 : 0;
      // The chosen place and its copies as areas: a hexagon for a note, a triangle for a chord.
      for (const p of seen) if (nameOf(p) === own || (sounding && same(p, sounding))) {
        const around = neighbours(p), outline = p.kind === "note" ? around : around.slice(0, 3);
        shape(c, outline.map(xy), noteColour(pcAt(p.at), glow(p) === 3 ? 0.2 : 0.09));
      }
      for (const p of seen) {
        if (p.kind === "note") {
          if (view === "notes") for (const [a, b] of [[1, 0], [0, 1], [1, -1]]) line(c, xy(p), xy({ kind: "note", at: [p.at[0] + a, p.at[1] + b] }), COLOUR.line, 1.5);
          continue;
        }
        for (const q of neighbours(p)) {
          const spoke = q.kind === "note";
          if (spoke ? view !== "both" : view === "notes" || p.kind === "min") continue;
          if (spoke) c.setLineDash([2, 4]);
          line(c, xy(p), xy(q), COLOUR.line, spoke ? 1.25 : 2);
          c.setLineDash([]);
        }
      }
      for (const q of near) line(c, xy(chosen), xy(q), noteColour(pcAt(q.kind === "note" ? q.at : chosen.at)), 2.5);
      for (const p of seen) {
        const g = glow(p), note = p.kind === "note";
        if (!onSheet(xy(p), note ? 17 : 12) || !onSheet([xy(p)[0], middleY], note ? 17 : 25)) continue; // would be cut off
        if (view === "both" || view === (note ? "notes" : "chords") || g > 1) tag(c, ...xy(p), nameOf(p), pcAt(p.at), g, note);
      }
    });
    drag(board.canvas, (x, y, first) => { if (!first) return; choose(byDistance(all, xy, [x, y])); });

    const steps = row(box);
    const buttons = near.map((_, i) => button(steps, "", () => choose(near[i])));
    button(steps, "Hear it again", () => play());
    const options = row(box);
    choice(options, "Show", ["Notes and chords", "Only notes", "Only chords"], 0, (i) => { view = VIEWS[i]; board.redraw(); });
    const says = readout(box);

    function choose(p: Place, aloud = true) {
      // Too near the edge to show its neighbours: carry on from the copy nearest the middle. It is the same place.
      chosen = middleX && !onSheet(xy(p), 0.75 * scale) ? byDistance(all.filter((q) => nameOf(q) === nameOf(p)), xy, [middleX, middleY]) : p;
      near = neighbours(chosen);
      buttons.forEach((b, i) => { b.textContent = near[i].kind === "note" ? `Note ${nameOf(near[i])}` : nameOf(near[i]); });
      const words = near.map(inWords);
      says(chosen.kind === "note"
        ? `The note ${nameOf(chosen)} is in ${list(words)}.`
        : `${inWords(chosen)} is made of ${list(near.slice(0, 3).map(nameOf))}. It shares two notes with ${list(words.slice(3))}.`);
      if (aloud) play();
      board.redraw();
    }
    const chord = (p: Place) => sound(voice(notesOf(p).map(pcAt), pcAt(p.at)));
    function play() {
      stop();
      if (chosen.kind !== "note") return chord(chosen);
      stopTurn = inTurn(near.length, 0.85, (i) => { sounding = near[i]; chord(near[i]); board.redraw(); }, stop);
    }
    function stop() { stopTurn(); sounding = undefined; board.redraw(); }
    choose(chosen, false);
    return {
      redraw: board.redraw, stop,
      chord(root, minor) { stop(); choose(byDistance(all.filter((p) => p.kind === (minor ? "min" : "maj") && pcAt(p.at) === root), xy, xy(chosen)), false); },
    };
  },
};
