// What a chord is made of: the discrete Fourier transform of a set of notes, drawn as arrows on six dials.
// F_k is the sum of e^(-2 pi i k n / 12) over the notes n. Drawn with "up" as the real axis and clockwise as the minus sign,
// a note n on dial k simply points to hour k x n of a clock face.

import { button, choice, COLOUR, drag, FONT, hush, MIDDLE_C, mod, NOTE, noteColour, readout, row, sheet, slider, sound, TAU, type Piece } from "./kit.ts";
import { hear, identify, list, move, noteButtons, PRESETS, sameNotes, say, toggled, upwards } from "./polygons.ts";

export const DIALS = [1, 2, 3, 4, 5, 6];
/** Which hour a note points to on dial k: every semitone moves the hand on by k hours. */
export const hour = (note: number, k: number) => mod(note * k, 12);
/** The notes' arrows, each 1 long, added up on dial k. `hours` is where the total points, clockwise from 12. */
export function sum(notes: number[], k: number) {
  const x = notes.reduce((s, n) => s + Math.sin((TAU * hour(n, k)) / 12), 0), y = notes.reduce((s, n) => s + Math.cos((TAU * hour(n, k)) / 12), 0);
  return { x, y, size: Math.hypot(x, y), hours: mod((Math.atan2(x, y) * 12) / TAU, 12) };
}
const near = (h: number) => mod(h + 5, 12) - 5;
/** The order that lays the arrows out as one smooth bend instead of a tangle. The total is the same in any order. */
export function smooth(notes: number[], k: number) {
  const t = sum(notes, k), from = t.size > 1e-9 ? t.hours : 0;
  const off = (n: number) => mod(from - hour(n, k) + 6 + 1e-9, 12);
  return [...notes].sort((a, b) => off(a) - off(b));
}
const record: number[][] = [];
/** The longest total that any chord with this many notes reaches on dial k, found by trying them all. */
export function longest(count: number, k: number) {
  if (!record.length) for (let m = 0; m < 4096; m++) {
    const notes = NOTE.map((_, i) => i).filter((i) => (m >> i) & 1), best = (record[notes.length] ??= [0, 0, 0, 0, 0, 0, 0]);
    for (const j of DIALS) best[j] = Math.max(best[j], sum(notes, j).size);
  }
  return record[count][k];
}
/** Semitones from one chord to another of the same shape, or undefined. */
export const shiftBetween = (a: number[], b: number[]) => NOTE.map((_, d) => d).find((d) => sameNotes(move(a, d)) === sameNotes(b));

/** What each dial does, and a set of notes it answers to strongly. */
export const MEANING: Record<number, { name: string; sorts: string; seeks: number[] }> = {
  1: { name: "Neighbours", sorts: "puts the notes in order of pitch round the clock, so a long total means notes bunched close together", seeks: [0, 1, 2] },
  2: { name: "Tritones", sorts: "puts notes 6 semitones apart in the same place", seeks: [0, 6] },
  3: { name: "Major thirds", sorts: "puts notes 4 semitones apart in the same place, so each place holds one augmented chord", seeks: [0, 4, 8] },
  4: { name: "Minor thirds", sorts: "puts notes 3 semitones apart in the same place, so each place holds one diminished 7th", seeks: [0, 3, 6, 9] },
  5: { name: "Fifths", sorts: "puts the notes in the order of the circle of fifths, so the notes of one key sit side by side", seeks: [0, 2, 4, 5, 7, 9, 11] },
  6: { name: "Whole tones", sorts: "puts notes 2 semitones apart in the same place, so the 12 notes fall into two whole-tone halves", seeks: [0, 2, 4, 6, 8, 10] },
};
export const nameOf = (notes: number[]) => { const known = identify(notes); return known ? `${NOTE[known.roots[0]]} ${known.name}` : say(notes).join(" "); };

export function describe(notes: number[], k: number, before?: number[]) {
  const lead = `On dial ${k} each semitone up moves the hand ${k} hour${k > 1 ? "s" : ""} on. That ${MEANING[k].sorts}.`;
  if (!notes.length) return `${lead} No notes yet: switch some on.`;
  const { size } = sum(notes, k), best = longest(notes.length, k), out = [lead];
  const hours = [...new Set(notes.map((n) => hour(n, k)))].map((h) => { const here = notes.filter((n) => hour(n, k) === h); return `${list(say(here))} point${here.length > 1 ? "" : "s"} to ${h || 12} o'clock`; });
  const few = notes.length <= 4, name = nameOf(notes);
  if (few) out.push(`${name}: ${list(hours)}.`);
  const added = few ? "Added up" : `The ${notes.length} arrows of ${name} added up`;
  if (size < 1e-9) out.push(`${added}: 0. They cancel out completely, so there is nothing of this pattern.`);
  else {
    const verdict = size > notes.length - 1e-9 ? "All arrows agree, so it cannot be longer." : size < best - 1e-9 ? `The most any ${notes.length} notes can reach here is ${best.toFixed(2)}.`
      : k === 5 && notes.length === 7 ? "Of all sets of 7 notes, only the 12 major scales get this far." : `No ${notes.length} notes get further here.`;
    out.push(`${added}: ${size.toFixed(2)}. ${verdict}`);
  }
  if (before?.length && sameNotes(before) !== sameNotes(notes)) {
    const by = shiftBetween(before, notes), alike = before.length === notes.length && DIALS.every((j) => Math.abs(sum(before, j).size - sum(notes, j).size) < 1e-9), was = sum(before, k).size;
    const twelfths = by === undefined ? 0 : near(k * by), turned = twelfths ? `turned by ${Math.abs(twelfths)} twelfth${Math.abs(twelfths) === 1 ? "" : "s"}, ${twelfths > 0 ? "clockwise" : "anticlockwise"}` : "did not turn";
    out.push(`Compared with ${nameOf(before)} (dashed): ${alike ? `all six lengths are the same${by === undefined ? ", only directions changed" : size > 1e-9 ? `, and this dial ${turned}` : ""}` : `it was ${was.toFixed(2)} here`}.`);
  }
  return out.join(" ");
}

export const dials: Piece = {
  id: "dials",
  title: "Six dials: what a chord is made of",
  see: "Start with the big dial. Each note of the chord is an arrow pointing to its place on the rim, laid tip to tail, and the thick arrow is the total: long when the notes agree, short when they cancel out. The dials differ only in speed: one semitone up moves the hand 1 hour on dial 1, 2 hours on dial 2, and so on.",
  tryThis: "Press \"Add one at a time\". Then pick the minor chord: the total points elsewhere but is just as long, on every dial. Then open dial 5 and press \"Up a fifth\".",
  why: "Each dial asks one question; dial 5 asks how well the notes fit one key. Length says how much, direction says where. A minor chord is a major chord in a mirror, so all six lengths match. Keys a fifth apart share six of their seven notes, and dial 5 turns by only one twelfth between them.",
  limits: "Octave, loudness and order are left out. Jason Yust warns that dial 5 shows how scale-like the notes are, not how many fifths they hold: C D E has none, yet it beats C F F#, which has one.",
  who: "The idea was proposed by David Lewin and developed by Ian Quinn; Yust's 2015 paper explains it. Mathematicians call it a Fourier transform. The doughnut of keys on the shapes page is drawn from dials 5 and 3, using listeners' ratings in place of plain notes.",
  links: [["Yust 2015", "https://people.bu.edu/jyust/MCM2015.pdf"], ["Tymoczko and Yust", "https://people.bu.edu/jyust/vl-dftFINAL-Rev.pdf"], ["The doughnut of keys", "shapes.html#key-torus"]],
  mount(box) {
    let notes = PRESETS[0][2], before: number[] | undefined, k = 3;
    let spin = 0, by = 0, added = Infinity; // how much of a move is still to come, its semitones, and how many arrows are laid down
    const NARROW = 560;
    const layout = (w: number, h: number) => {
      const narrow = w < NARROW, size = narrow ? w : Math.min(h, w * 0.6), columns = narrow ? 3 : 2, left = narrow ? 0 : size + 10, top = narrow ? size + 14 : 0;
      return { size, columns, left, top, cell: (w - left) / columns, high: narrow ? 142 : h / 3 };
    };
    const s = sheet(box, "One large and six small dials on which the notes of a chord are arrows added tip to tail", 0.62, (c, w, h) => {
      const { size, columns, left, top, cell, high } = layout(w, h);
      const arrow = (x: number, y: number, tx: number, ty: number, colour: string, thick: number) => {
        const long = Math.hypot(tx - x, ty - y), head = Math.min(thick * 3.2, long * 0.6);
        if (long < 0.5) return;
        const [ux, uy] = [(tx - x) / long, (ty - y) / long];
        c.strokeStyle = c.fillStyle = colour; c.lineWidth = thick; c.lineCap = "butt";
        c.beginPath(); c.moveTo(x, y); c.lineTo(tx - ux * head * 0.8, ty - uy * head * 0.8); c.stroke();
        c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx - ux * head - uy * head * 0.5, ty - uy * head + ux * head * 0.5); c.lineTo(tx - ux * head + uy * head * 0.5, ty - uy * head - ux * head * 0.5); c.fill();
      };
      const dial = (dialNo: number, cx: number, cy: number, r: number, big: boolean) => {
        c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fillStyle = COLOUR.card; c.fill(); c.strokeStyle = COLOUR.line; c.lineWidth = 1.5; c.stroke();
        for (const there of new Set(NOTE.map((_, n) => hour(n, dialNo)))) {
          const [x, y] = [Math.sin((there * TAU) / 12), -Math.cos((there * TAU) / 12)];
          c.beginPath(); c.moveTo(cx + x * r, cy + y * r); c.lineTo(cx + x * r * 0.94, cy + y * r * 0.94); c.strokeStyle = COLOUR.soft; c.stroke();
        }
        const later = near(dialNo * by) * spin;
        const step = (h: number, long: number): [number, number] => [Math.sin(((h - later) * TAU) / 12) * long, -Math.cos(((h - later) * TAU) / 12) * long];
        if (before?.length) {
          const old = sum(before, dialNo), long = (old.size / before.length) * r;
          c.setLineDash(big ? [6, 5] : [3, 3]); c.strokeStyle = COLOUR.soft; c.lineWidth = big ? 2.5 : 1.5;
          c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.sin((old.hours * TAU) / 12) * long, cy - Math.cos((old.hours * TAU) / 12) * long); c.stroke(); c.setLineDash([]);
        }
        let [x, y] = [cx, cy];
        const unit = r / Math.max(1, notes.length), names: [string, number, number, number][] = [];
        // Arrows that all lie on one line would hide each other, so they step a little to their right.
        const aside = notes.every((n) => (hour(n, dialNo) - hour(notes[0], dialNo)) % 6 === 0) ? (big ? 9 : 5) : 0;
        smooth(notes, dialNo).forEach((n, i) => {
          const part = Math.max(0, Math.min(1, added - i)), [dx, dy] = step(hour(n, dialNo), unit), [rx, ry] = [-dy / unit, dx / unit];
          if (!part) return;
          arrow(x + rx * aside, y + ry * aside, x + dx * part + rx * aside, y + dy * part + ry * aside, noteColour(n), big ? 4 : 2);
          // The chain bends round the left of its arrows, so the right-hand side is free for names.
          if (big && unit > 32) names.push([NOTE[mod(n, 12)], n, x + (dx * part) / 2 + rx * (aside + 14), y + (dy * part) / 2 + ry * (aside + 14)]);
          [x, y] = [x + dx * part, y + dy * part];
        });
        // The total waits until every arrow is down, so it never hides one that is still growing.
        if (added >= notes.length) arrow(cx, cy, x, y, COLOUR.ink, big ? 7 : 3.5);
        c.beginPath(); c.arc(cx, cy, big ? 6 : 3, 0, TAU); c.fillStyle = COLOUR.ink; c.fill();
        return names;
      };

      c.textAlign = "center"; c.textBaseline = "middle";
      const cx = size / 2, r = size / 2 - 42, names = dial(k, cx, cx, r, true);
      c.font = `650 14px ${FONT}`;
      for (const [name, n, x, y] of names) { c.strokeStyle = COLOUR.card; c.lineWidth = 5; c.strokeText(name, x, y); c.fillStyle = noteColour(n); c.fillText(name, x, y); }
      // The notes round the rim, where they point on this dial.
      const on = new Set(notes.map((n) => mod(n, 12)));
      for (let h = 0; h < 12; h++) {
        const here = NOTE.map((_, n) => n).filter((n) => hour(n, k) === h);
        if (!here.length) continue;
        const wide = h % 6 === 0 ? here.length : here.length > 3 ? 2 : 1, lines = Math.ceil(here.length / wide), [ux, uy] = [Math.sin((h * TAU) / 12), -Math.cos((h * TAU) / 12)];
        const out = r + 5 + Math.abs(ux) * wide * 14 + Math.abs(uy) * lines * 11;
        here.forEach((n, i) => {
          const x = cx + ux * out + ((i % wide) - (wide - 1) / 2) * 29, y = cx + uy * out + (Math.floor(i / wide) - (lines - 1) / 2) * 23, lit = on.has(n);
          if (lit) { c.beginPath(); c.roundRect(x - 13, y - 10, 26, 20, 7); c.fillStyle = noteColour(n); c.fill(); }
          c.font = `${lit ? 650 : 400} 13px ${FONT}`; c.fillStyle = lit ? COLOUR.bg : COLOUR.soft; c.fillText(NOTE[n], x, y + 0.5);
        });
      }
      c.textAlign = "left"; c.fillStyle = COLOUR.ink; c.font = `650 16px ${FONT}`; c.fillText(`Dial ${k}`, 2, 12);

      c.textAlign = "center";
      for (const j of DIALS) {
        const x = left + (((j - 1) % columns) + 0.5) * cell, y = top + Math.floor((j - 1) / columns) * high, r = Math.min(cell / 2 - 12, (high - 52) / 2);
        if (j === k) { c.beginPath(); c.roundRect(x - cell / 2 + 3, y + 2, cell - 6, high - 5, 10); c.strokeStyle = COLOUR.accent; c.lineWidth = 1.5; c.stroke(); }
        dial(j, x, y + 10 + r, r, false);
        c.fillStyle = COLOUR.ink; c.font = `${j === k ? 650 : 400} 13px ${FONT}`; c.fillText(`${j} ${MEANING[j].name}`, x, y + 2 * r + 24);
        c.fillStyle = COLOUR.soft; c.font = `12px ${FONT}`; c.fillText(`length ${sum(notes, j).size.toFixed(2)}`, x, y + 2 * r + 40);
      }
    });
    // Tall on a phone, where the small dials go underneath.
    const fit = () => { const w = box.clientWidth; s.canvas.style.aspectRatio = w && w < NARROW ? `${w} / ${w + 300}` : String(1 / 0.62); };
    new ResizeObserver(fit).observe(box);
    fit();

    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const show = () => {
      setDial.set(k - 1);
      setChord.set(identify(notes)?.i ?? -1);
      if (notes.length) root.set(mod(notes[0], 12));
      setNotes(notes);
      tell(describe(notes, k, before));
      s.redraw();
    };
    const settle = () => { if (added < Infinity) hush(); [spin, added] = [0, Infinity]; s.stop(); };
    const become = (next: number[]) => { settle(); if (sameNotes(next) !== sameNotes(notes)) before = notes; notes = next; show(); };
    const shift = (semitones: number) => {
      become(upwards(move(notes, semitones)));
      if (still.matches || !semitones) return;
      [by, spin] = [semitones, 1];
      s.run((seconds) => { spin = Math.max(0, spin - seconds * 1.6); return spin > 0; });
    };
    const look = (next: number) => { settle(); k = next; show(); };

    const which = row(box), chords = row(box), roots = row(box), toggles = row(box), actions = row(box);
    const setDial = choice(which, "Big dial", DIALS.map(String), 2, (i) => look(i + 1));
    button(which, "Show what this dial looks for", () => become(MEANING[k].seeks));
    const setChord = choice(chords, "Chord or scale", PRESETS.map(([label]) => label), 0, (i) => become(upwards(move(PRESETS[i][2], notes[0] ?? 0))));
    const root = slider(roots, "Starting note", { min: 0, max: 11, value: 0 }, (v) => NOTE[v], (v) => { if (notes.length) shift(near(v - mod(notes[0], 12))); });
    const setNotes = noteButtons(toggles, (pc) => become(toggled(notes, pc)));
    button(actions, "Add one at a time", () => {
      settle();
      if (!notes.length) return;
      const each = 0.9, order = smooth(notes, k), up = upwards(notes);
      order.forEach((n, i) => sound([MIDDLE_C * 2 ** (up.find((u) => mod(u - n, 12) === 0)! / 12)], { at: i * each, seconds: 1.6, keep: i > 0 }));
      added = 0;
      // Each arrow grows in the first half of its turn, then waits.
      let time = 0;
      s.run((seconds) => { time += seconds / each; added = Math.floor(time) + Math.min(1, (time % 1) * (still.matches ? 1e9 : 2)); if (time < notes.length) return; added = Infinity; return false; });
    });
    button(actions, "Up a fifth", () => shift(7));
    button(actions, "Down a fifth", () => shift(-7));
    button(actions, "Hear it", () => { settle(); s.redraw(); hear(notes); });
    const tell = readout(box);
    drag(s.canvas, (x, y, first) => {
      if (!first) return;
      const { columns, left, top, cell, high } = layout(s.canvas.clientWidth, s.canvas.clientHeight);
      if (x < left || y < top) return false;
      const j = 1 + Math.floor((x - left) / cell) + columns * Math.floor((y - top) / high);
      if (j > 6) return false;
      look(j);
    });
    show();
    return { redraw: s.redraw, stop: () => { settle(); s.redraw(); }, chord: (root, minor) => become(upwards([root, root + (minor ? 3 : 4), root + 7])) };
  },
};
