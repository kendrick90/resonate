// Fokker's tiles: treat two tiny differences as "the same note" and the endless plane of pure notes folds into 12, 19, 22 or 31.

import { cents, flat, ratio, type Pair } from "../family/geometry.ts";
import { COLOUR, FONT, MIDDLE_C, NOTE, TAU, button, choice, drag, hush, mod, noteColour, readout, row, sheet, slider, sound, type Piece } from "./kit.ts";

/** Two edges, each a journey of [pure fifths, pure major thirds] that almost comes back, and how many steps a fifth and a third are. */
export interface Block { n: number; u: Pair; v: Pair; fifth: number; third: number }
export const BLOCKS: Block[] = [
  { n: 12, u: [0, -3], v: [4, -1], fifth: 7, third: 4 },
  { n: 19, u: [4, -1], v: [-1, 5], fifth: 11, third: 6 },
  { n: 22, u: [4, 2], v: [-1, 5], fifth: 13, third: 7 },
  { n: 31, u: [4, -1], v: [3, 7], fifth: 18, third: 10 },
];
export const area = ({ u, v }: Block) => u[0] * v[1] - u[1] * v[0];
/** Where a note is, counted in tile edges instead of fifths and thirds. */
export const inEdges = (k: Block, [a, b]: Pair): Pair => [(a * k.v[1] - b * k.v[0]) / area(k), (k.u[0] * b - k.u[1] * a) / area(k)];
/** Which tile a note belongs to. [0, 0] is the home tile. */
export const tileOf = (k: Block, p: Pair) => inEdges(k, p).map((x) => Math.floor(x + 1e-9) + 0) as Pair;
export const move = ({ u, v }: Block, [a, b]: Pair, [i, j]: Pair): Pair => [a + i * u[0] + j * v[0], b + i * u[1] + j * v[1]];
export const step = (k: Block, [a, b]: Pair) => mod(a * k.fifth + b * k.third, k.n);
/** Cents above C, inside one octave. */
export const height = ([a, b]: Pair) => cents(ratio(a, b));
/** How much higher (or lower) this journey leaves you, forgetting octaves: at most half an octave either way. */
export const drift = (p: Pair) => mod(height(p) + 600, 1200) - 600;

/** The notes of the home tile, lowest first. */
export function tile(k: Block) {
  const out: Pair[] = [], reach = 12;
  for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) if (tileOf(k, [a, b]).every((x) => x === 0)) out.push([a, b]);
  return out.sort((p, q) => height(p) - height(q));
}

/** Notes a fifth apart get neighbouring colours in every system; with 12 notes these are the site's usual colours. */
const colour = (k: Block, s: number, alpha = 1) => {
  let fifths = 0;
  while (mod(fifths * k.fifth, k.n) !== s) fifths++;
  return noteColour((fifths * 12) / k.n / 7, alpha);
};
const signed = (x: number) => `${Math.abs(x).toFixed(1)} cents ${x < 0 ? "lower" : "higher"}`;

export function describe(k: Block, s: number, copy: Pair) {
  const up = height(tile(k)[s]), semitone = Math.abs(up - 100 * Math.round(up / 100));
  const name = !s ? `Step 0 of ${k.n}: C, where we start.` : `Step ${s} of ${k.n}${k.n === 12 ? `, ${NOTE[s]}` : ""}: ${up.toFixed(1)} cents above C, ${semitone < 0.05 ? "right on one of the usual 12 notes" : `${semitone.toFixed(1)} cents away from the nearest of the usual 12 notes`}.`;
  if (!copy[0] && !copy[1]) return `${name} Its copies in the other tiles are lit too.`;
  return `${name} The ringed copy is ${signed(drift(move(k, [0, 0], copy)))}. This tiling calls them the same note.`;
}

export const fokker: Piece = {
  id: "fokker",
  title: "Why 12, 19, 22 or 31 notes",
  see: "Every circle is a pure note: go right for a pure fifth (3 vibrations against 2), slant up to the right for a pure major third (5 against 4). \"Pure\" means a simple ratio like these, which sounds smooth. Every tile holds one full set of notes, and circles with the same label count as the same note.",
  why: "Tuned purely, you never quite return to the note you left, so the notes never run out. Decide that two tiny differences do not count, and the plane folds into a fixed number of notes: how many depends only on which two you pick. A piano, with 12 notes to the octave, ignores exactly the two on the 12 tile.",
  tryThis: "Tap a lit note in another tile and listen: first the home note, then its copy, then both together. On 12 one edge is 21.5 cents, about a fifth of a semitone. Then switch to 31, where the smaller edge is only 10.1 cents.",
  limits: "Notes inside a tile are not evenly spaced, and some sit more than 40 cents from the usual note; a piano goes further and evens out all 12 steps. Fokker gives several possible tiles for the same number, and an even count such as 12 or 22 has no note in its exact middle, so where to cut its edges is a free choice.",
  who: "Adriaan Fokker, a Dutch physicist, 1969. These four pairs of edges are from his list:",
  links: [["Unison Vectors and Periodicity Blocks", "https://www.huygens-fokker.org/docs/fokkerpb.html"]],
  mount(box) {
    let k = BLOCKS[0], home = tile(k), at = 0, copy: Pair = [0, 1], playing = -1;
    const ratioOf = box.clientWidth < 500 ? 0.95 : 0.72;
    /** Pixels per step, and the place in the middle of the drawing. */
    function view(w: number, h: number) {
      const corners = ([[0, 0], [1, 0], [0, 1], [1, 1]] as Pair[]).map((c) => flat(move(k, [0, 0], c)));
      const span = (i: number) => Math.max(...corners.map((c) => c[i])) - Math.min(...corners.map((c) => c[i]));
      const [x, y] = flat([(k.u[0] + k.v[0]) / 2, (k.u[1] + k.v[1]) / 2]);
      const size = Math.min(62, w / (span(0) * 1.45), h / (span(1) * 1.45 + 0.5));
      return { size, x, y, to: (p: Pair) => { const [fx, fy] = flat(p); return [w / 2 + (fx - x) * size, h / 2 - (fy - y) * size] as const; } };
    }
    const plane = sheet(box, "The plane of pure fifths and thirds, cut into repeating tiles", ratioOf, (c, w, h) => {
      const area = h - 30, { size, to } = view(w, area), nudge = 0.5 / k.n;
      const lit = playing >= 0 ? mod(playing, k.n) : at;
      c.save();
      c.beginPath();
      c.rect(0, 0, w, area);
      c.clip();
      const outline = (i: number, j: number) => {
        c.beginPath();
        for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) c.lineTo(...to(move(k, [0, 0], [i + s - nudge, j + t - nudge])));
        c.closePath();
      };
      for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
        if (mod(i + j, 2)) continue;
        outline(i, j);
        c.globalAlpha = COLOUR.dark ? 0.16 : 0.13;
        c.fillStyle = COLOUR.accent;
        c.fill();
        c.globalAlpha = 1;
      }
      outline(0, 0);
      c.strokeStyle = COLOUR.accent;
      c.lineWidth = 3;
      c.lineJoin = "round";
      c.stroke();
      c.textAlign = "center";
      c.textBaseline = "middle";
      const radius = Math.min(17, size * 0.42);
      // The arrow goes under the circles, so that it never hides a label.
      if (playing < 0 && (copy[0] || copy[1])) {
        const [x0, y0] = to(home[at]), [x1, y1] = to(move(k, home[at], copy)), long = Math.hypot(x1 - x0, y1 - y0), [dx, dy] = [(x1 - x0) / long, (y1 - y0) / long];
        const [ex, ey] = [x1 - dx * (radius + 4), y1 - dy * (radius + 4)];
        c.strokeStyle = c.fillStyle = COLOUR.ink;
        c.lineWidth = 2.5;
        c.beginPath();
        c.moveTo(x0 + dx * radius, y0 + dy * radius);
        c.lineTo(ex - dx * 8, ey - dy * 8);
        c.stroke();
        c.beginPath();
        c.moveTo(ex, ey);
        c.lineTo(ex - dx * 11 - dy * 6, ey - dy * 11 + dx * 6);
        c.lineTo(ex - dx * 11 + dy * 6, ey - dy * 11 - dx * 6);
        c.fill();
      }
      for (let a = -24; a <= 28; a++) for (let b = -20; b <= 22; b++) {
        const [x, y] = to([a, b]);
        if (x < -20 || y < -20 || x > w + 20 || y > area + 20) continue;
        const s = step(k, [a, b]), on = s === lit, inside = tileOf(k, [a, b]).every((x) => x === 0);
        c.beginPath();
        c.arc(x, y, radius, 0, TAU);
        c.fillStyle = on ? colour(k, s) : COLOUR.card;
        c.fill();
        c.strokeStyle = colour(k, s, on || inside ? 1 : 0.4);
        c.lineWidth = inside ? 3 : 1.5;
        c.stroke();
        c.fillStyle = on ? COLOUR.bg : COLOUR.ink;
        c.font = `${on || inside ? 700 : 400} ${Math.max(12, Math.min(15, size * 0.32))}px ${FONT}`;
        c.fillText(k.n === 12 ? NOTE[s] : String(s), x, y + 0.5);
      }
      if (playing < 0 && (copy[0] || copy[1])) {
        c.beginPath();
        c.arc(...to(move(k, home[at], copy)), radius + 3.5, 0, TAU);
        c.strokeStyle = COLOUR.ink;
        c.lineWidth = 2.5;
        c.stroke();
      }
      c.restore();
      c.font = `13px ${FONT}`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = COLOUR.soft;
      c.fillText(w < 500 ? `→ fifth    ↗ major third    bold: home tile` : `→ pure fifth      ↗ pure major third      bold: the home tile, ${k.n} notes`, w / 2, h - 11);
    });

    const top = row(box), middle = row(box), which = row(box), say = readout(box);
    choice(top, "Notes", BLOCKS.map((b) => String(b.n)), 0, (i) => {
      k = BLOCKS[i];
      home = tile(k);
      at = 0;
      copy = [0, 1];
      note.input.max = String(k.n - 1);
      update();
    });
    const note = slider(middle, "Note", { min: 0, max: k.n - 1, value: at }, (v) => (k.n === 12 ? NOTE[v] : `step ${v}`), (v) => { at = v; update(); });
    const stop = () => { playing = -1; hush(); plane.stop(); plane.redraw(); };
    const COPIES: Pair[] = [[0, 0], [1, 0], [0, 1]];
    function update() {
      stop();
      note.set(at);
      which.replaceChildren();
      choice(which, "Compare with", ["no copy", ...[k.u, k.v].map((e) => `copy ${signed(drift(e))}`)], COPIES.findIndex(([i, j]) => i === copy[0] && j === copy[1]), (i) => { copy = COPIES[i]; stop(); say(describe(k, at, copy)); hear(); });
      say(describe(k, at, copy));
    }
    function hear() {
      const low = MIDDLE_C * 2 ** (height(home[at]) / 1200), high = low * 2 ** (drift(move(k, [0, 0], copy)) / 1200);
      sound([low], { seconds: 1.2 });
      if (!copy[0] && !copy[1]) return;
      sound([high], { at: 0.8, seconds: 1.2, keep: true });
      sound([low, high], { at: 1.6, seconds: 3, keep: true });
    }
    button(middle, "Hear it", () => { stop(); hear(); });
    button(middle, "Play the tile as a scale", () => {
      stop();
      const each = Math.min(0.32, 6 / k.n);
      [...home.map(height), 1200].forEach((x, i) => sound([MIDDLE_C * 2 ** (x / 1200)], { at: i * each, seconds: 0.6, keep: true }));
      let time = 0;
      plane.run((seconds) => {
        playing = Math.floor((time += seconds) / each);
        if (playing <= k.n) return true;
        playing = -1;
        return false;
      });
    });
    drag(plane.canvas, (px, py, first) => {
      if (!first) return;
      const w = plane.canvas.clientWidth, h = plane.canvas.clientHeight - 30, { size, x, y } = view(w, h);
      const b = Math.round(((h / 2 - py) / size + y) / (Math.sqrt(3) / 2)), a = Math.round((px - w / 2) / size + x - b / 2);
      if (py > h) return false;
      [at, copy] = [step(k, [a, b]), tileOf(k, [a, b])];
      update();
      hear();
    });
    update();
    return { redraw: plane.redraw, stop };
  },
};
