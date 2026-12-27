// Honeycomb keyboards. A key is a pair [x, y]: x keys to the right and y keys to the upper right.
// Two step sizes decide every note, so a chord is the same handful of steps wherever it starts.

import { flat, rootName, type Pair } from "../family/geometry.ts";
import { button, choice, COLOUR, FONT, mod, NOTE, noteColour, readout, row, sheet, slider, sound, type Piece } from "./kit.ts";
import { onNote } from "./neck.ts";

/** Semitones for one key to the right and one to the upper right; how many keys lie either side of the middle one, and how many rows. */
export interface Layout { name: string; right: number; up: number; across: number; rows: number; note: string; /** The real instrument is a square grid, not a honeycomb. */ square?: boolean }
export const LAYOUTS: Layout[] = [
  { name: "Wicki-Hayden", right: 2, up: 7, across: 4.5, rows: 3, note: "An octave is two rows straight up." },
  { name: "Jankó", right: 2, up: 1, across: 6, rows: 4, note: "Two rows straight up is the very same key again, so the hand can choose." },
  { name: "Harmonic table", right: 7, up: 4, across: 4.5, rows: 3, note: "Major and minor chords are three touching keys. Real ones are usually turned so that fifths run upwards." },
  { name: "Guitar in fourths", right: 1, up: 5, across: 4.5, rows: 3, note: "Rows are strings and steps are frets, each string pushed over by half a fret.", square: true },
];
export const SHAPES = [
  { name: "Major chord", steps: [0, 4, 7] },
  { name: "Minor chord", steps: [0, 3, 7] },
  { name: "Major scale", steps: [0, 2, 4, 5, 7, 9, 11, 12] },
  { name: "One key", steps: [0] },
];
export const pitchOf = ({ right, up }: Layout, [x, y]: Pair) => right * x + up * y;
const add = (p: Pair, q: Pair): Pair => [p[0] + q[0], p[1] + q[1]];
const apart = (p: Pair, q: Pair, square = false) => { const [x, y] = [p[0] - q[0], p[1] - q[1]]; return x * x + (square ? 0 : x * y) + y * y; };

/** The most compact way to play these steps, starting at [0, 0]. When two are equally compact, the one that reaches upwards. */
export function shape(layout: Layout, steps: number[]): Pair[] {
  let best: Pair[] = [], least = Infinity;
  const go = (keys: Pair[], size: number) => {
    if (size >= least) return;
    if (keys.length === steps.length) { best = keys; least = size; return; }
    for (let y = 7; y >= -7; y--) {
      const x = (steps[keys.length] - layout.up * y) / layout.right;
      if (Number.isInteger(x)) go([...keys, [x, y]], keys.reduce((s, k) => s + apart(k, [x, y], layout.square), size));
    }
  };
  go([[0, 0]], 0);
  return best;
}
/** Every key on the drawing. The middle one, [0, 0], is middle C. */
export function keysOf({ across, rows }: Layout) {
  const out: Pair[] = [];
  for (let y = -rows; y <= rows; y++) for (let x = Math.ceil(-across - y / 2); x + y / 2 <= across; x++) out.push([x, y]);
  return out;
}
export const fits = ({ across, rows }: Layout, keys: Pair[]) => keys.every(([x, y]) => Math.abs(y) <= rows && Math.abs(x + y / 2) <= across);
/** The key to start from for this note: the shape must fit, as close to the middle as it can. */
export function home(layout: Layout, keys: Pair[], note: number) {
  const off = (k: Pair) => { const [x, y] = flat(k), [cx, cy] = [0, 1].map((i) => keys.reduce((s, p) => s + flat(p)[i], 0) / keys.length); return Math.hypot(x + cx, y + cy); };
  return keysOf(layout).filter((k) => mod(pitchOf(layout, k), 12) === note && fits(layout, keys.map((p) => add(p, k)))).sort((p, q) => off(p) - off(q))[0];
}
const semis = (n: number) => `${Math.abs(n)} ${n < 0 ? "down" : "up"}`;

export const keyboards: Piece = {
  id: "keyboards",
  title: "One honeycomb, many instruments",
  see: "Each hexagon is a key you can play. One step right always changes the pitch by the same amount, and so does one step to the upper right. The outlined keys are one chord or scale. Tap any key to move it there and hear it.",
  why: "On a piano, C major and D major need different hand shapes, because black and white keys are not spread evenly. Here every key is treated alike, so a shape you learn once works from any note, much like sliding a barre chord along the neck.",
  tryThis: "Move the root slider and watch the outline slide without changing. Then switch the layout: the same notes, but a new shape to learn.",
  limits: "People often say such keyboards are easier to learn, but that has not been tested rigorously. Few pianists would want to learn everything again.",
  who: "Kaspar Wicki patented his layout in 1896 and Brian Hayden found it again in 1986. Paul von Jankó's piano keyboard is from 1882, and Peter Davies's harmonic table from 1983. Milne, Sethares and Plamondon worked out the theory in 2008. Read more:",
  links: [["Wicki-Hayden", "https://en.wikipedia.org/wiki/Wicki%E2%80%93Hayden_note_layout"], ["Jankó", "https://en.wikipedia.org/wiki/Jank%C3%B3_keyboard"], ["harmonic table", "https://en.wikipedia.org/wiki/Harmonic_table_note_layout"], ["the 2008 theory", "https://sethares.engr.wisc.edu/paperspdf/tuningcontinua.pdf"]],
  mount(box) {
    let layout = LAYOUTS[0], kind = 0, keys = shape(layout, SHAPES[0].steps), root: Pair = home(layout, keys, 0);
    let from = flat(root), slid = 1; // Where the outline slides from, and how far it has come.
    const size = (w: number, h: number) => Math.min((w - 8) / (2 * layout.across + 1), (h - 8) / (layout.rows * Math.sqrt(3) + 2 / Math.sqrt(3)));

    const view = sheet(box, "A keyboard of hexagons with one chord or scale outlined. The text below names its notes.", 0.64, (c, w, h) => {
      const s = size(w, h), lit = keys.map((k) => String(add(k, root)));
      const at = ([x, y]: number[]): Pair => [w / 2 + x * s, h / 2 - y * s];
      const hexagon = (x: number, y: number, r: number) => { c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(x + r * Math.sin((i * Math.PI) / 3), y - r * Math.cos((i * Math.PI) / 3)); c.closePath(); };
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineJoin = "round";
      for (const key of keysOf(layout)) {
        const [x, y] = at(flat(key)), note = mod(pitchOf(layout, key), 12), on = lit.includes(String(key));
        hexagon(x, y, s / Math.sqrt(3) - 1.5);
        c.fillStyle = COLOUR.card;
        c.fill();
        c.fillStyle = noteColour(note, on ? 1 : 0.16);
        c.fill();
        c.fillStyle = on ? onNote(note) : COLOUR.ink;
        c.font = `${on ? 700 : 500} ${Math.max(12, Math.min(17, s * 0.3))}px ${FONT}`;
        c.fillText(NOTE[note], x, y + 1);
      }
      const ease = 1 - (1 - slid) ** 3, to = flat(root), shift = [0, 1].map((i) => from[i] + (to[i] - from[i]) * ease);
      c.strokeStyle = COLOUR.ink;
      c.lineWidth = 3;
      for (const k of keys) { const p = flat(k), [x, y] = at([p[0] + shift[0], p[1] + shift[1]]); hexagon(x, y, s / Math.sqrt(3) - 1.5); c.stroke(); }
    });
    view.canvas.style.cursor = "pointer";
    view.canvas.addEventListener("click", (e) => {
      const b = view.canvas.getBoundingClientRect(), s = size(b.width, b.height), far = (k: Pair) => { const [x, y] = flat(k); return Math.hypot(b.width / 2 + x * s - (e.clientX - b.left), b.height / 2 - y * s - (e.clientY - b.top)); };
      const key = keysOf(layout).sort((p, q) => far(p) - far(q))[0];
      if (far(key) > s * 0.6) return;
      if (fits(layout, keys.map((k) => add(k, key)))) return move(key);
      play([pitchOf(layout, key)]);
      say(`${NOTE[mod(pitchOf(layout, key), 12)]}. From here the ${SHAPES[kind].name.toLowerCase()} would run off the edge, so only this key sounds.`);
    });

    const say = readout(box);
    choice(row(box), "Layout", LAYOUTS.map((l) => l.name), 0, (i) => { layout = LAYOUTS[i]; change(); });
    choice(row(box), "Shape", SHAPES.map((s) => s.name), 0, (i) => { kind = i; change(); });
    const last = row(box);
    const slide = slider(last, "Root", { min: 0, max: 11, value: 0 }, (v) => NOTE[v], (v) => move(home(layout, keys, v)));
    button(last, "Play it", () => play());

    /** A new shape: it appears in place, without sliding. */
    function change() {
      const note = +slide.input.value;
      keys = shape(layout, SHAPES[kind].steps);
      root = home(layout, keys, note);
      from = flat(root);
      show();
      play();
    }
    function move(to: Pair) {
      from = flat(root);
      root = to;
      slid = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 0;
      view.run((seconds) => (slid = Math.min(1, slid + seconds / 0.4)) < 1);
      show();
      play();
    }
    function show() {
      const start = pitchOf(layout, root), note = mod(start, 12), names = SHAPES[kind].steps.map((n) => NOTE[mod(note + n, 12)]);
      slide.set(note);
      say(`${rootName(note, kind === 1)} ${SHAPES[kind].name.toLowerCase().replace("one ", "")}: ${names.join(", ")}. In semitones (frets), a step right is ${semis(layout.right)}, upper right ${semis(layout.up)}, upper left ${semis(layout.up - layout.right)}. ${layout.note}`);
      view.redraw();
    }
    /** Chords are strummed, scales are played one note at a time. */
    function play(notes = SHAPES[kind].steps.map((n) => n + pitchOf(layout, root))) {
      const gap = notes.length > 3 ? 0.24 : 0.045;
      notes.forEach((n, i) => sound([440 * 2 ** ((n - 9) / 12)], { at: i * gap, keep: i > 0, seconds: gap > 0.1 ? 0.8 : 2 }));
    }
    show();
    return { redraw: view.redraw, stop() { slid = 1; } };
  },
};
