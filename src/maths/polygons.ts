// A chord or scale as a shape in the circle of 12 notes: how many ways it can be turned, and how evenly it is spread.
// Notes are counted in semitones from C = 0; adding 12 changes nothing here.

import { button, choice, COLOUR, drag, el, FONT, MIDDLE_C, mod, NOTE, noteColour, readout, row, sheet, sound, TAU, type Piece } from "./kit.ts";

const TWELVE = Array.from({ length: 12 }, (_, i) => i);
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const move = (notes: number[], by: number) => notes.map((n) => n + by);
/** The same for every way of writing the same notes. */
export const sameNotes = (notes: number[]) => [...new Set(notes.map((n) => mod(n, 12)))].sort((a, b) => a - b).join();
/** How many different sets of notes you meet while turning the shape through all 12 semitones. */
export const positions = (notes: number[]) => new Set(TWELVE.map((t) => sameNotes(move(notes, t)))).size;

/** The straight lines between all pairs of notes, added up, on a circle of radius 1. Longer means better spread (Block and Douthett). */
export const reach = (notes: number[]) => total(notes.flatMap((a, i) => notes.slice(0, i).map((b) => 2 * Math.abs(Math.sin((Math.PI * (a - b)) / 12)))));
/** Clough and Douthett's recipe: divide the octave into equal parts, then round each down to a real note. */
export const evenest = (count: number) => Array.from({ length: count }, (_, k) => Math.floor((12 * k) / count));
/** 0 for notes side by side, 1 for the best spread that this many notes can have. */
export function evenness(notes: number[]) {
  const best = reach(evenest(notes.length)), least = reach(TWELVE.slice(0, notes.length));
  return best - least < 1e-9 ? 1 : (reach(notes) - least) / (best - least);
}
/** The notes moved, as little as possible and without swapping places, to the evenest shape of their number. */
export function spread(notes: number[]) {
  const n = notes.length, near = (d: number) => mod(d + 6, 12) - 6;
  let best = notes, least = Infinity;
  for (const turn of TWELVE) for (let shift = 0; shift < n; shift++) {
    const goal = move(evenest(n), turn), moves = notes.map((x, i) => near(goal[(i + shift) % n] - x)), cost = total(moves.map(Math.abs));
    if (cost < least) [best, least] = [notes.map((x, i) => x + moves[i]), cost];
  }
  return best;
}
/** Notes written upwards within one octave, from the first one. */
export const upwards = (notes: number[]) => notes.map((n) => mod(notes[0], 12) + mod(n - notes[0], 12)).sort((a, b) => a - b);
/** Adds the note if it is missing, removes it if it is there. */
export const toggled = (notes: number[], pc: number) => {
  const left = notes.filter((n) => mod(n - pc, 12) !== 0);
  return left.length ? upwards(left.length < notes.length ? left : [...left, pc]) : notes.length ? [] : [pc];
};

export const PRESETS: [label: string, name: string, notes: number[]][] = [
  ["Major chord", "major chord", [0, 4, 7]], ["Minor chord", "minor chord", [0, 3, 7]],
  ["Augmented", "augmented chord", [0, 4, 8]], ["Diminished 7th", "diminished seventh", [0, 3, 6, 9]],
  ["Pentatonic", "major pentatonic scale", [0, 2, 4, 7, 9]], ["Whole tone", "whole-tone scale", [0, 2, 4, 6, 8, 10]],
  ["Major scale", "major scale", [0, 2, 4, 5, 7, 9, 11]], ["Octatonic", "octatonic scale", [0, 1, 3, 4, 6, 7, 9, 10]],
];
/** Which preset these notes are, and every note it could be named after, the first note first if possible. */
export function identify(notes: number[], among = PRESETS) {
  for (const [i, [, name, shape]] of among.entries()) {
    const roots = TWELVE.map((t) => mod((notes[0] ?? 0) + t, 12)).filter((r) => sameNotes(move(shape, r)) === sameNotes(notes));
    if (roots.length) return { i, name, roots };
  }
}
/** The notes upwards from the one the chord or scale is named after. */
export const fromRoot = (notes: number[]) => { const root = identify(notes)?.roots[0] ?? notes[0]; return upwards([root, ...notes.filter((n) => mod(n - root, 12) !== 0)]); };
export const list = (words: string[], and = "and") => (words.length < 2 ? words.join() : `${words.slice(0, -1).join(", ")} ${and} ${words.at(-1)}`);
export const say = (notes: number[]) => notes.map((n) => NOTE[mod(n, 12)]);

export function describe(notes: number[], turns: number) {
  if (!notes.length) return "No notes yet. Tap one in the circle, or pick a shape.";
  const known = identify(notes), count = positions(notes), names = say(fromRoot(notes));
  const semitones = (n: number) => `${n} semitone${n === 1 ? "" : "s"}`;
  const spreadWell = Math.min(evenness(notes) > 1 - 1e-9 ? 100 : 99, Math.round(evenness(notes) * 100));
  return [
    known ? `${NOTE[known.roots[0]]} ${known.name}: ${names.join(" ")}.` : `${names.join(" ")}.`,
    count === 12 ? "12 different positions: only a full circle brings it back onto itself." : count === 1 ? "Every turn looks the same: 1 position." : `Only ${count} different positions: every ${semitones(count)} it lands on itself.`,
    known && known.roots.length > 1 ? `The same notes are also the ${known.name} on ${list(known.roots.slice(1).map((r) => NOTE[r]))}.` : "",
    turns ? `Turned ${semitones(turns)} so far${turns % count ? "" : ", and the notes are the same as at the start"}.` : "",
    notes.length > 1 ? `Evenness ${spreadWell} out of 100${spreadWell === 100 ? `, the best ${notes.length} notes can do` : ""}.` : "",
  ].filter(Boolean).join(" ");
}

/** Twelve on-off buttons, one per note. Returns a way to show which are on. */
export function noteButtons(box: HTMLElement, press: (pc: number) => void) {
  const group = el("div", { className: "choice" });
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Notes, on or off");
  group.append(...NOTE.map((textContent, pc) => el("button", { textContent, onclick: () => press(pc) })));
  box.append(el("span", { className: "choice-name", textContent: "Notes" }), group);
  return (notes: number[]) => [...group.children].forEach((b, pc) => b.setAttribute("aria-pressed", String(notes.some((n) => mod(n - pc, 12) === 0))));
}
/** Few notes sound together, more than four one after the other. */
export function hear(notes: number[]) {
  const up = notes.length ? fromRoot(notes) : [], pitch = (n: number) => MIDDLE_C * 2 ** (n / 12);
  if (up.length <= 4) { if (up.length) sound(up.map(pitch)); }
  else [...up, up[0] + 12].forEach((n, i) => sound([pitch(n)], { at: i * 0.26, seconds: 0.9, keep: i > 0 }));
}

export const polygons: Piece = {
  id: "polygons",
  title: "Shapes that turn into themselves",
  see: "Each chord or scale is the shape its notes make in the circle of 12. The dashed outline is where it started. The small pictures show all 12 turns; pale ones repeat an earlier one.",
  tryThis: "Pick the diminished 7th and turn it three times. The ringed corner has moved, but the shape covers the same four notes.",
  why: "Moving a chord up a semitone turns its shape one step. A lopsided shape needs the whole circle to come back, so there are 12 major scales. Regular ones fit sooner: there are only 4 augmented chords, 3 diminished sevenths and 2 whole-tone scales. That is why a diminished 7th moved up three semitones gives the same four notes, in another order.",
  limits: "Even does not mean better, and the circle ignores which octave a note is in. Olivier Messiaen named seven scales that repeat early and wrote that no others were possible. Reza Akhtar counts ten with six or more notes; the three left out all have exactly six, and it is not clear what Messiaen meant his list to cover.",
  who: "John Clough and Jack Douthett described the evenest scales in 1991; the measure used here, explained by Erik Demaine and others, adds up the straight lines between all the notes, and 0 means side by side. Messiaen's list is from 1944. Trying every set of notes for this page gave 15 kinds with fewer than 12 positions, the same number as Akhtar's formula.",
  links: [["Demaine and others (free copy)", "https://arxiv.org/pdf/0705.4085"], ["Akhtar on Messiaen's scales (author's copy)", "https://reza-akhtar.github.io/research/final/mlt.pdf"]],
  mount(box) {
    let home = PRESETS[3][2], goal = home, shown = home, turns = 0;
    const NARROW = 560;
    const layout = (w: number, h: number) => {
      const narrow = w < NARROW, size = narrow ? w : Math.min(h, w * 0.62), left = narrow ? 0 : size + 14, top = narrow ? size + 4 : 8;
      return { cx: size / 2, cy: size / 2, r: size / 2 - 24, left, top, columns: narrow ? 6 : 3, cell: (w - left) / (narrow ? 6 : 3), high: narrow ? 74 : (h - 108) / 4 };
    };
    const s = sheet(box, "Twelve notes in a circle, joined into a shape, with small pictures of its 12 turns", 0.66, (c, w, h) => {
      const { cx, cy, r, left, top, columns, cell, high } = layout(w, h), count = positions(goal);
      const at = (x: number, y: number, radius: number, n: number): [number, number] => [x + radius * Math.sin((n * TAU) / 12), y - radius * Math.cos((n * TAU) / 12)];
      const shape = (notes: number[], x: number, y: number, radius: number) => { c.beginPath(); notes.forEach((n) => c.lineTo(...at(x, y, radius, n))); c.closePath(); };
      const disc = (x: number, y: number, radius: number) => { c.beginPath(); c.arc(x, y, radius, 0, TAU); };
      c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";

      c.strokeStyle = COLOUR.line; c.lineWidth = 1.5;
      disc(cx, cy, r); c.stroke();
      shape(home, cx, cy, r);
      c.setLineDash([5, 6]); c.strokeStyle = COLOUR.soft; c.stroke(); c.setLineDash([]);
      shape(shown, cx, cy, r);
      c.fillStyle = c.strokeStyle = COLOUR.accent; c.lineWidth = 3;
      c.globalAlpha = 0.16; c.fill(); c.globalAlpha = 1; c.stroke();
      const on = new Set(goal.map((n) => mod(n, 12)));
      for (const pc of TWELVE) {
        const [x, y] = at(cx, cy, r, pc), lit = on.has(pc);
        disc(x, y, 18);
        c.fillStyle = lit ? noteColour(pc) : COLOUR.bg; c.fill();
        c.strokeStyle = lit ? noteColour(pc) : COLOUR.line; c.lineWidth = 1.5; c.stroke();
        c.fillStyle = lit ? COLOUR.bg : COLOUR.soft; c.font = `${lit ? 650 : 400} 14px ${FONT}`; c.fillText(NOTE[pc], x, y + 0.5);
      }
      if (shown.length) { disc(...at(cx, cy, r, shown[0]), 22); c.strokeStyle = COLOUR.ink; c.lineWidth = 2; c.stroke(); }

      c.textAlign = "left"; c.fillStyle = COLOUR.ink; c.font = `650 15px ${FONT}`;
      c.fillText(`${count} different position${count === 1 ? "" : "s"}`, left + 4, top + 8);
      c.textAlign = "center"; c.font = `12px ${FONT}`;
      for (const t of TWELVE) {
        const x = left + ((t % columns) + 0.5) * cell, y = top + 24 + Math.floor(t / columns) * high, radius = Math.min(cell / 2 - 8, (high - 24) / 2), fresh = t < count;
        if (t === turns) { c.beginPath(); c.roundRect(x - cell / 2 + 2, y - 2, cell - 4, high - 2, 8); c.fillStyle = COLOUR.card; c.fill(); c.strokeStyle = COLOUR.accent; c.lineWidth = 1.5; c.stroke(); }
        c.globalAlpha = fresh ? 1 : 0.45;
        disc(x, y + 3 + radius, radius); c.strokeStyle = COLOUR.line; c.lineWidth = 1; c.stroke();
        shape(move(home, t), x, y + 3 + radius, radius);
        c.strokeStyle = c.fillStyle = fresh ? COLOUR.accent : COLOUR.soft; c.lineWidth = 1.5;
        if (fresh) { c.globalAlpha = 0.25; c.fill(); c.globalAlpha = 1; } else c.setLineDash([3, 3]);
        c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
        c.fillStyle = fresh ? COLOUR.ink : COLOUR.soft;
        c.fillText(fresh ? (t ? `+${t}` : "start") : `= ${t % count ? `+${t % count}` : "start"}`, x, y + high - 12);
      }
      const y = top + 24 + (12 / columns) * high + 16, even = goal.length > 1 ? evenness(goal) : 0, wide = w - left - 8;
      c.textAlign = "left"; c.fillStyle = COLOUR.ink; c.font = `13px ${FONT}`; c.fillText("Bunched", left + 4, y);
      c.textAlign = "right"; c.fillText("As even as can be", w - 4, y);
      c.lineWidth = 8; c.lineCap = "round";
      for (const [to, colour] of [[1, COLOUR.line], [even, COLOUR.accent]] as const) { c.beginPath(); c.moveTo(left + 8, y + 18); c.lineTo(left + 8 + (wide - 8) * to, y + 18); c.strokeStyle = colour; if (to) c.stroke(); }
    });
    // Tall on a phone, where the small pictures go underneath.
    const fit = () => { const w = box.clientWidth; s.canvas.style.aspectRatio = w && w < NARROW ? `${w} / ${w + 226}` : String(1 / 0.66); };
    new ResizeObserver(fit).observe(box);
    fit();

    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const show = (glide: boolean) => {
      setShape.set(identify(home)?.i ?? -1);
      setNotes(goal);
      tell(describe(goal, turns));
      if (!glide || still.matches) { shown = goal; s.stop(); s.redraw(); return; }
      s.run((seconds) => {
        const near = shown.every((x, i) => Math.abs(goal[i] - x) < 0.004), part = 1 - Math.exp(-8 * seconds);
        shown = near ? goal : shown.map((x, i) => x + (goal[i] - x) * part);
        return !near;
      });
    };
    const begin = (notes: number[]) => { [home, goal, shown, turns] = [notes, notes, notes, 0]; show(false); };
    const turn = (by: number) => { goal = move(goal, by); turns = mod(turns + by, 12); show(true); };
    const press = (pc: number) => begin(toggled(upwards(goal), pc));

    const shapes = row(box), notes = row(box), actions = row(box);
    const setShape = choice(shapes, "Shape", PRESETS.map(([label]) => label), 3, (i) => begin(PRESETS[i][2]));
    const setNotes = noteButtons(notes, press);
    button(actions, "Turn back", () => turn(-1));
    button(actions, "Turn one semitone", () => turn(1));
    button(actions, "Spread them evenly", () => { if (!goal.length) return; const from = upwards(goal); [shown, goal, turns] = [from, spread(from), 0]; home = goal; show(true); });
    button(actions, "Hear it", () => hear(goal));
    const tell = readout(box);
    drag(s.canvas, (x, y, first) => {
      if (!first) return;
      const { cx, cy, r, left, top, columns, cell, high } = layout(s.canvas.clientWidth, s.canvas.clientHeight);
      const pc = TWELVE.find((n) => Math.hypot(x - cx - r * Math.sin((n * TAU) / 12), y - cy + r * Math.cos((n * TAU) / 12)) < 26);
      if (pc !== undefined) return press(pc);
      const t = Math.floor((x - left) / cell) + columns * Math.floor((y - top - 24) / high);
      if (x > left && y > top + 24 && t < 12) return turn(t - turns);
      return false;
    });
    show(false);
    return { redraw: s.redraw, stop: () => { shown = goal; s.stop(); s.redraw(); }, chord: (root, minor) => begin(upwards([root, root + (minor ? 3 : 4), root + 7])) };
  },
};
