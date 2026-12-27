// The chord map (the Tonnetz) laid on a guitar neck. Places on the neck are [string, fret], string 0 = low E.
// Everything is worked out in all-fourths tuning, where the map is perfectly regular; `bend` then shifts it for standard tuning.

import { corners, longName, NOTE, type Pair } from "../family/geometry.ts";
import { button, choice, COLOUR, FONT, hue, mod, noteColour, readout, row, sheet, slider, sound, type Piece } from "./kit.ts";

export interface Tuning { name: string; /** Pitch of each open string, 60 = middle C. */ open: number[]; strings: string[] }
export const STANDARD: Tuning = { name: "Standard", open: [40, 45, 50, 55, 59, 64], strings: ["low E", "A", "D", "G", "B", "high E"] };
export const FOURTHS: Tuning = { name: "All fourths", open: [40, 45, 50, 55, 60, 65], strings: ["E", "A", "D", "G", "C", "F"] };
export const LAST = 12;

/** How many frets further along the map sits on this string than in all fourths. Between two strings it changes evenly. */
export function bend({ open }: Tuning, string: number) {
  const s = Math.min(4, Math.max(0, Math.floor(string))), at = (i: number) => 40 + 5 * i - open[i];
  return at(s) + (at(s + 1) - at(s)) * (Math.min(5, Math.max(0, string)) - s);
}
/** From the map (fifths, major thirds) to the neck in all fourths, and back. */
export const toNeck = ([a, b]: Pair): Pair => [b - a, 0 - b];
export const toMap = ([string, fret]: Pair): Pair => [0 - string - fret, 0 - fret];

/** One chord triangle: where its root sits on the map, and which way up it is. */
export interface Tile { at: Pair; minor: boolean }
/** Where the tile's three notes are pressed, lowest string first. */
export function fingers(t: Tile, tuning: Tuning) {
  return corners(t.at, t.minor).map(toNeck).sort((p, q) => p[0] - q[0]).map(([string, f]) => {
    const fret = f + bend(tuning, string);
    return { string, fret, pitch: tuning.open[string] + fret, note: mod(4 + 5 * string + f, 12) };
  });
}
export const chordOf = ({ at: [a, b], minor }: Tile) => ({ root: mod(4 + 7 * a + 4 * b, 12), kind: minor ? "min" as const : "maj" as const });
const onNeck = (t: Tile, tuning: Tuning) => corners(t.at, t.minor).map(toNeck).every(([s, f]) => s >= 0 && s <= 5 && f + bend(tuning, s) >= 0 && f + bend(tuning, s) <= LAST);

/** The tile's outline as [string, fret]. Its long side crosses the middle string, and that is where it can kink. */
export function outline(t: Tile, tuning: Tuning): Pair[] {
  const [low, mid, high] = corners(t.at, t.minor).map(toNeck).sort((p, q) => p[0] - q[0]);
  return [low, mid, high, [mid[0], (low[1] + high[1]) / 2] as Pair].map(([s, f]) => [s, f + bend(tuning, s)]);
}
/** Which tile covers a spot, which may lie between strings and frets. */
export function tileAt([string, fret]: Pair, tuning: Tuning): Tile {
  const [a, b] = toMap([string, fret - bend(tuning, string)]), x = Math.floor(a), y = Math.floor(b);
  return a - x + b - y < 1 ? { at: [x, y], minor: false } : { at: [x, y + 1], minor: true };
}
/** Every tile that fits on the neck whole. */
export function everyTile(tuning: Tuning) {
  const out: Tile[] = [];
  for (let string = 0; string < 6; string++) for (let f = -1; f <= LAST; f++) for (const minor of [false, true]) {
    const t = { at: toMap([string, f]), minor };
    if (onNeck(t, tuning)) out.push(t);
  }
  return out;
}
const middle = (t: Tile, tuning: Tuning) => [0, 1].map((i) => fingers(t, tuning).reduce((s, f) => s + (i ? f.fret : f.string), 0) / 3);
/** All the places where a chord fits, nut end first. */
export const places = (c: { root: number; kind: string }, tuning: Tuning) => everyTile(tuning)
  .filter((t) => chordOf(t).root === c.root && chordOf(t).kind === c.kind).sort((p, q) => middle(p, tuning)[1] - middle(q, tuning)[1] || p.at[0] - q.at[0]);
/** The place for a chord that is closest to a tile, which itself may lie off the neck. */
export function closest(t: Tile, tuning: Tuning, chord: { root: number; kind: string } = chordOf(t)) {
  const [s, f] = middle(t, tuning), far = (q: Tile) => { const [x, y] = middle(q, tuning); return Math.hypot(x - s, y - f); };
  return places(chord, tuning).sort((p, q) => far(p) - far(q))[0];
}

/** The three tiles that share a side, and so two notes: same root, relative, and the one that moves the root. */
export const neighbours = ({ at: [a, b], minor }: Tile): Tile[] =>
  ([[a, b], minor ? [a + 1, b - 1] : [a - 1, b + 1], [a, minor ? b - 1 : b + 1]] as Pair[]).map((at) => ({ at, minor: !minor }));
/** What changes on the way to a neighbour: the two notes that stay, and how far the third finger slides on its own string for the new note. */
export function step(from: Tile, to: Tile, tuning: Tuning) {
  const old = fingers(from, tuning), next = fingers(to, tuning).map((f) => f.note);
  const moved = old.find((f) => !next.includes(f.note))!, note = next.find((n) => !old.some((f) => f.note === n))!;
  return { stay: old.filter((f) => f !== moved).map((f) => f.note), moved, note, slide: mod(note - moved.note + 6, 12) - 6 };
}

/** Text that stays readable on a note's own colour. */
export const onNote = (pc: number) => (COLOUR.dark ? COLOUR.bg : hue(pc) >= 30 && hue(pc) <= 180 ? "#111" : "#fff");
const hertz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

export const neck: Piece = {
  id: "neck",
  title: "The guitar neck is the chord map, slanted",
  see: "Your neck, drawn as in tab with the thin string on top, or upright like a chord box on a phone. Every triangle is a chord of three notes you can press: stronger tints are major, paler ones minor. The lit chord's other places glow too, and thin outlines mark the chords next door.",
  why: "The chord map puts chords that share notes side by side, and your neck turns out to be that map, leaning over. Two small shapes, one major and one minor, cover it all. Triangles that share a side share two notes, which helps those chords follow each other smoothly.",
  tryThis: "Play G major, then walk to a chord next door and listen for the one note that changes. Then press \"Same chord elsewhere\" until you reach the open D, G and B strings: a G major chord with no fingers at all.",
  limits: "The map ignores octaves, so the lowest note you play is not always the chord's root. The B string is tuned one fret closer than the others, which bends the map there and changes the shapes. Switch to all fourths and the kink is gone.",
  who: "The exact fit between map and neck was worked out for this page. Timothy Koozin set guitar shapes beside the same kind of map, called a Tonnetz, in 2011. Allen and Goudeseune studied the geometry of the neck in a 2011 preprint, and note that uneven tunings make it regular only in patches. Read more:",
  links: [["Koozin", "https://www.mtosmt.org/issues/mto.11.17.3/mto.11.17.3.koozin.php"], ["Allen and Goudeseune", "https://arxiv.org/abs/1105.1383"], ["the same map rolled into a donut, in 3D", "space.html"]],
  mount(box) {
    let tuning = STANDARD, tile: Tile = { at: toMap([2, 5]), minor: false }, upright = false;
    // Where things are drawn. A cell is one fret long and one string wide; open strings get the cell before the nut.
    const PAD = 26;
    let long = 1, wide = 1;
    const place = ([s, f]: Pair): Pair => (upright ? [PAD + (s + 0.5) * wide, 4 + (f + 0.5) * long] : [4 + (f + 0.5) * long, 4 + (5.5 - s) * wide]);
    const spotAt = (x: number, y: number): Pair => (upright ? [(x - PAD) / wide - 0.5, (y - 4) / long - 0.5] : [5.5 - (y - 4) / wide, (x - 4) / long - 0.5]);

    const view = sheet(box, "A guitar neck covered in chord triangles. The text below names the lit chord and where to press it.", 0.54, (c, w, h) => {
      if (upright !== w < 520) {
        upright = !upright;
        view.canvas.style.aspectRatio = upright ? "0.64" : String(1 / 0.54);
        return view.redraw();
      }
      long = ((upright ? h : w) - 8) / (LAST + 1);
      wide = ((upright ? w : h) - PAD - 4) / 6;
      const line = (from: Pair, to: Pair, width: number, colour: string) => { c.beginPath(); c.moveTo(...place(from)); c.lineTo(...place(to)); c.lineWidth = width; c.strokeStyle = colour; c.stroke(); };
      const dot = (at: Pair, r: number) => { c.beginPath(); c.arc(...place(at), r, 0, 7); };
      const path = (t: Tile) => { c.beginPath(); for (const p of outline(t, tuning)) c.lineTo(...place(p)); c.closePath(); };
      c.textAlign = "center";
      c.textBaseline = "middle";

      // The board: wood, inlays, frets and strings.
      const [x0, y0] = place([upright ? -0.5 : 5.5, 0.5]), [x1, y1] = place([upright ? 5.5 : -0.5, LAST + 0.5]);
      c.fillStyle = COLOUR.card;
      c.fillRect(x0, y0, x1 - x0, y1 - y0);
      const now = chordOf(tile), lit = fingers(tile, tuning);
      for (const t of everyTile(tuning)) {
        const { root, kind } = chordOf(t), twin = root === now.root && kind === now.kind;
        path(t);
        c.fillStyle = noteColour(root, twin ? 0.5 : t.minor ? 0.07 : 0.2);
        c.fill();
      }
      c.fillStyle = COLOUR.soft;
      for (const f of [3, 5, 7, 9, 12]) for (const s of f === 12 ? [1.5, 3.5] : [2.5]) { dot([s, f], 3.5); c.fill(); }
      for (let f = 0; f <= LAST; f++) line([-0.5, f + 0.5], [5.5, f + 0.5], f ? 1 : 5, f ? COLOUR.line : COLOUR.ink);
      for (let s = 0; s < 6; s++) line([s, -0.5], [s, LAST + 0.5], 2.6 - s * 0.35, COLOUR.soft);
      c.lineJoin = "round";
      c.lineWidth = 1.5;
      c.strokeStyle = COLOUR.ink;
      for (const t of neighbours(tile)) if (onNeck(t, tuning)) { path(t); c.stroke(); }
      path(tile);
      c.fillStyle = noteColour(now.root, 0.75);
      c.fill();
      c.lineWidth = 3;
      c.stroke();

      const size = Math.min(long, wide) * 0.29;
      for (let s = 0; s < 6; s++) for (let f = 0; f <= LAST; f++) {
        const note = mod(tuning.open[s] + f, 12), on = lit.some((p) => p.string === s && p.fret === f);
        dot([s, f], on ? size + 3 : size);
        c.fillStyle = on ? noteColour(note) : COLOUR.bg;
        c.fill();
        c.lineWidth = on ? 2.5 : 1.5;
        c.strokeStyle = on ? COLOUR.ink : noteColour(note);
        c.stroke();
        c.fillStyle = on ? onNote(note) : COLOUR.ink;
        c.font = `${on ? 700 : 500} ${on ? 14 : 12}px ${FONT}`;
        const [x, y] = place([s, f]);
        c.fillText(NOTE[note], x, y + 1);
      }
      c.fillStyle = COLOUR.soft;
      c.font = `13px ${FONT}`;
      for (let f = 0; f <= LAST; f++) { const [x, y] = place([0, f]); c.fillText(String(f), upright ? PAD / 2 - 2 : x, upright ? y : h - PAD / 2 + 2); }
    });
    // A click, not a press, so that a finger scrolling past does not play.
    view.canvas.style.cursor = "pointer";
    view.canvas.addEventListener("click", (e) => {
      const b = view.canvas.getBoundingClientRect(), t = tileAt(spotAt(e.clientX - b.left, e.clientY - b.top), tuning);
      if (onNeck(t, tuning)) go(t);
    });

    const say = readout(box);
    const next = row(box);
    next.append("Next door:");
    const doors = [0, 1, 2].map((i) => button(next, "", () => {
      const to = neighbours(tile)[i], { stay, moved, note, slide } = step(tile, to, tuning), fret = moved.fret + slide;
      const near = onNeck(to, tuning) ? "" : " The triangle next door falls off the edge, so this is its nearest copy.";
      go(closest(to, tuning), ` ${NOTE[stay[0]]} and ${NOTE[stay[1]]} stay, ${NOTE[moved.note]} becomes ${NOTE[note]}.${near}`
        + (fret >= 0 ? ` Short cut: from the last chord, slide only that finger ${Math.abs(slide)} ${Math.abs(slide) > 1 ? "frets" : "fret"} ${slide > 0 ? "up" : "back"}.` : ""));
    }));
    const pick = row(box);
    const root = slider(pick, "Root", { min: 0, max: 11, value: 0 }, (v) => NOTE[v], (v) => go(closest(tile, tuning, { ...chordOf(tile), root: v })));
    const kind = choice(row(pick), "Chord", ["Major", "Minor"], 0, (i) => go(closest(tile, tuning, { ...chordOf(tile), kind: i ? "min" : "maj" })));
    const more = row(box);
    button(more, "Play it", play);
    button(more, "Same chord elsewhere", () => {
      const all = places(chordOf(tile), tuning), i = all.findIndex((t) => String(t.at) === String(tile.at));
      go(all[(i + 1) % all.length]);
    });
    choice(row(more), "Tuning", [STANDARD.name, FOURTHS.name], 0, (i) => { tuning = [STANDARD, FOURTHS][i]; go(closest(tile, tuning)); });

    function go(t: Tile, extra = "") {
      tile = t;
      show(extra);
      play();
    }
    function show(extra = "") {
      say(`${longName(chordOf(tile))}: ${fingers(tile, tuning).map((f) => `${tuning.strings[f.string]} string ${f.fret ? `fret ${f.fret}` : "open"} (${NOTE[f.note]})`).join(", ")}.${extra}`);
      neighbours(tile).forEach((t, i) => { doors[i].textContent = longName(chordOf(t)); doors[i].title = `Keeps ${step(tile, t, tuning).stay.map((n) => NOTE[n]).join(" and ")}`; });
      root.set(chordOf(tile).root);
      kind.set(tile.minor ? 1 : 0);
      view.redraw();
    }
    /** Lowest string first, a slight strum. */
    function play() { fingers(tile, tuning).forEach((f, i) => sound([hertz(f.pitch)], { at: i * 0.045, keep: i > 0, seconds: 2.2 })); }
    show();
    return { redraw: view.redraw };
  },
};
