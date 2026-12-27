// Stacking pure fifths round one octave: which counts of notes leave only two sizes of gap, and the fractions that predict them.

import { COLOUR, FONT, MIDDLE_C, NOTE, TAU, button, choice, drag, el, hush, mod, noteColour, readout, row, sheet, slider, sound, type Piece } from "./kit.ts";

/** A pure fifth (3 vibrations against 2) as a part of an octave. */
export const FIFTH = Math.log2(3 / 2);
export interface Stacked { i: number; at: number; gap: number }
/** The first n notes of the stack in rising order: which one it is, its place in the octave (0 to 1) and the gap above it in cents. */
export function stacked(n: number): Stacked[] {
  const notes = Array.from({ length: n }, (_, i) => ({ i, at: mod(i * FIFTH, 1) })).sort((a, b) => a.at - b.at);
  return notes.map((p, j) => ({ ...p, gap: 1200 * ((notes[j + 1]?.at ?? 1) - p.at) }));
}
export interface Size { cents: number; count: number }
/** The different gap sizes, smallest first. */
export function sizes(n: number) {
  const out: Size[] = [];
  for (const { gap } of stacked(n)) {
    const known = out.find((s) => Math.abs(s.cents - gap) < 1e-6);
    if (known) known.count++;
    else out.push({ cents: gap, count: 1 });
  }
  return out.sort((a, b) => a.cents - b.cents);
}

export interface Fraction { top: number; bottom: number; /** Cents above (or below) a pure fifth. */ off: number; parents: [number, number] }
const fraction = (top: number, bottom: number, parents: [number, number]): Fraction => ({ top, bottom, off: 1200 * (top / bottom - FIFTH), parents });
/** Closing in on the fifth: add tops and bottoms of the two nearest fractions, then keep the side that holds the fifth. */
export function closeIn(steps: number) {
  const out = [fraction(0, 1, [-1, -1]), fraction(1, 1, [-1, -1])];
  let low = 0, high = 1;
  while (out.length < steps + 2) {
    const next = fraction(out[low].top + out[high].top, out[low].bottom + out[high].bottom, [low, high]);
    out.push(next);
    if (next.off < 0) low = out.length - 1; else high = out.length - 1;
  }
  return out;
}

const PATH = closeIn(9);
const COUNTS = ["", "One gap size", "Two gap sizes", "Three gap sizes"];
const KNOWN: Record<number, string> = { 5: ", the C major pentatonic scale", 7: ", the notes of G major starting from C", 12: ", all twelve note names" };
export const names = (n: number) => stacked(n).map(({ i }) => NOTE[mod(i * 7, 12)]).join(" ");

export function describe(n: number) {
  if (n === 1) return "1 note: C. Add a fifth to begin.";
  const s = sizes(n), list = s.map((x) => x.cents.toFixed(1)), f = PATH.slice(2).find((x) => x.bottom === n);
  const notes = n > 12 ? `${n} notes, more than have names of their own` : `${n} notes: ${names(n)}${KNOWN[n] ?? ""}`;
  const gaps = `${COUNTS[s.length]}: ${list.slice(0, -1).join(", ")} and ${list.at(-1)} cents (one fret is 100)`;
  const tail = f ? ` On the tree this is ${f.top}/${f.bottom}: with ${n} equal steps, a fifth is about ${f.top} of them.` : s.length === 3 ? " The biggest is the other two added together." : "";
  return `${notes}. ${gaps}.${n === 12 ? " A 13th note would miss C by 23.5 cents." : ""}${tail}`;
}

export const stacking: Piece = {
  id: "stacking",
  title: "Why 5, 7 and 12 notes",
  see: "The circle is one octave, and each new note (the newest has a ring) is a pure fifth above the last: 3 vibrations against 2, the sound of C to G. The bands show the gaps between neighbours. The tree closes in on that same fifth with fractions: add the tops and the bottoms of the two nearest, keep the side that holds the fifth, and every new bottom number is a count of notes with only two sizes of gap.",
  why: "Most counts leave three sizes of gap, but 5, 7 and 12 leave only two. Starting from C, five is the C major pentatonic scale (C D E G A) and seven has the notes of G major (C D E F# G A B). At twelve the gaps, 90 and 114 cents, are so alike that a guitar makes them all the same: 100 cents, one fret.",
  tryThis: "Press 7, then \"Add one fifth\". With 8 notes a third size of gap appears, and the biggest is exactly the other two added together. Keep adding until only two sizes are left.",
  limits: "This looks at octaves and fifths only and ignores how sweet the thirds sound, so it is one reason for 12, not the whole story. It also skips 19 and 31, which people do use: their fifths are 7.2 and 5.2 cents flat, but the major third of 31 is only 0.8 cents off.",
  who: "Erv Wilson described these scales in 1975, and Norman Carey and David Clampitt studied them in 1989. That there are never more than three gap sizes was proved by Vera Sós and others in 1957 to 1959.",
  links: [["Scales made from one interval", "https://en.wikipedia.org/wiki/Generated_collection"], ["Three-gap theorem", "https://en.wikipedia.org/wiki/Three-gap_theorem"]],
  mount(box) {
    let n = 7, playing = -1;
    const pair = box.appendChild(el("div"));
    pair.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr));gap:1rem";
    const [left, right] = [pair.appendChild(el("div")), pair.appendChild(el("div"))];

    const circle = sheet(left, "Notes stacked in fifths, placed round a circle that stands for one octave", 1, (c, w, h) => {
      const R = Math.min(w, h) / 2 - 34, notes = stacked(n), kinds = sizes(n);
      const look = [[COLOUR.play, 5], [COLOUR.soft, 9], [COLOUR.accent, 14]] as const;
      const band = (cents: number) => look[kinds.length === 1 ? 2 : kinds.length === 2 ? (cents > kinds[0].cents + 1e-6 ? 2 : 0) : kinds.findIndex((k) => Math.abs(k.cents - cents) < 1e-6)];
      const spot = (at: number, r: number) => [w / 2 + r * Math.sin(at * TAU), h / 2 - r * Math.cos(at * TAU)] as const;
      for (const { at, gap } of notes) {
        const turn = (x: number) => (x - 0.25) * TAU;
        c.beginPath();
        c.arc(w / 2, h / 2, R, turn(at), turn(at + gap / 1200));
        [c.strokeStyle, c.lineWidth] = band(gap);
        c.stroke();
      }
      c.textAlign = "center";
      c.textBaseline = "middle";
      const size = n <= 12 ? 8 : n <= 29 ? 6 : 4;
      notes.forEach(({ i, at }, j) => {
        const pc = mod(i * 7, 12), lit = j === mod(playing, n) && playing >= 0, [x, y] = spot(at, R);
        c.beginPath();
        c.arc(x, y, lit ? size + 5 : size, 0, TAU);
        c.fillStyle = noteColour(pc);
        c.fill();
        c.strokeStyle = COLOUR.bg;
        c.lineWidth = 2;
        c.stroke();
        if (i === n - 1) {
          c.beginPath();
          c.arc(x, y, size + 4, 0, TAU);
          c.strokeStyle = COLOUR.ink;
          c.stroke();
        }
        if (i < 12) {
          c.font = `600 14px ${FONT}`;
          c.fillStyle = noteColour(pc);
          c.fillText(NOTE[pc], ...spot(at, R + 23));
        }
      });
      c.fillStyle = COLOUR.ink;
      c.font = `650 20px ${FONT}`;
      const top = h / 2 - 12 * kinds.length;
      c.fillText(n === 1 ? "1 note" : `${n} notes`, w / 2, top - 8);
      c.font = `13px ${FONT}`;
      kinds.forEach(({ cents, count }, j) => {
        const y = top + 22 + j * 24, text = `${count} × ${cents.toFixed(1)} cents`, half = c.measureText(text).width / 2;
        c.fillStyle = COLOUR.ink;
        c.fillText(text, w / 2 + 15, y);
        const [colour, thick] = band(cents);
        c.fillStyle = colour;
        c.fillRect(w / 2 - half - 17, y - thick / 2, 24, thick);
      });
    });

    // Sideways: how far each fraction is from the fifth, squeezed so that the last tiny misses can still be seen.
    const squeeze = (off: number) => (Math.sign(off) * Math.log1p(Math.abs(off) * 20)) / Math.log1p(702 * 20);
    const place = (i: number, w: number, h: number) => [w / 2 + squeeze(PATH[i].off) * (w / 2 - 26), 46 + (Math.max(0, i - 1) * (h - 64)) / 9] as const;
    const tree = sheet(right, "Fractions closing in on the fifth: 1/2, 2/3, 3/5, 4/7, 7/12, 10/17, 17/29, 24/41, 31/53", 1, (c, w, h) => {
      c.textBaseline = "middle";
      c.font = `13px ${FONT}`;
      c.fillStyle = COLOUR.soft;
      c.textAlign = "left";
      c.fillText("too flat", 4, 12);
      c.textAlign = "right";
      c.fillText("too sharp", w - 4, 12);
      c.textAlign = "center";
      c.fillStyle = COLOUR.ink;
      c.fillText("pure fifth", w / 2, 12);
      const line = (from: readonly [number, number], to: readonly [number, number], colour: string, width: number) => {
        c.beginPath();
        c.moveTo(...from);
        c.lineTo(...to);
        c.strokeStyle = colour;
        c.lineWidth = width;
        c.stroke();
      };
      c.setLineDash([3, 5]);
      line([w / 2, 24], [w / 2, h], COLOUR.ink, 1);
      c.setLineDash([]);
      PATH.forEach((f, i) => f.parents.forEach((p) => { if (p >= 0) line(place(p, w, h), place(i, w, h), f.bottom === n ? COLOUR.accent : COLOUR.line, f.bottom === n ? 3 : 1.5); }));
      PATH.forEach((f, i) => {
        const [x, y] = place(i, w, h), on = f.bottom === n && i > 1, text = `${f.top}/${f.bottom}`, half = c.measureText(text).width / 2 + 7;
        c.beginPath();
        c.roundRect(x - half, y - 11, half * 2, 22, 11);
        c.fillStyle = on ? COLOUR.accent : COLOUR.card;
        c.fill();
        c.strokeStyle = on ? COLOUR.accent : COLOUR.line;
        c.lineWidth = 1.5;
        c.stroke();
        c.fillStyle = on ? COLOUR.bg : COLOUR.ink;
        c.fillText(text, x, y + 0.5);
      });
    });

    const JUMPS = [5, 7, 12], top = row(box), buttons = row(box), say = readout(box);
    const count = slider(top, "Notes", { min: 1, max: 53, value: n }, String, (v) => set(v));
    const jumps = choice(buttons, "Jump to", JUMPS.map(String), 1, (i) => set(JUMPS[i]));
    const stop = () => { playing = -1; hush(); circle.stop(); circle.redraw(); };
    function set(v: number) {
      stop();
      n = v;
      count.set(n);
      jumps.set(JUMPS.indexOf(n));
      say(describe(n));
      tree.redraw();
    }
    const pitch = (at: number) => MIDDLE_C * 2 ** at;
    button(buttons, "Play as a scale", () => {
      stop();
      const each = Math.min(0.32, 8 / n), ats = [...stacked(n).map((p) => p.at), 1];
      ats.forEach((at, i) => sound([pitch(at)], { at: i * each, seconds: Math.max(0.5, each * 2), keep: true }));
      let time = 0;
      circle.run((seconds) => {
        playing = Math.floor((time += seconds) / each);
        if (playing <= n) return true;
        playing = -1;
        return false;
      });
    });
    button(buttons, "Add one fifth", () => {
      if (n === 53) return;
      set(n + 1);
      const at = (i: number) => mod(i * FIFTH, 1), low = at(n - 2);
      // The new note is always heard a fifth above the last one, before it is folded back into the octave.
      sound([pitch(low)], { seconds: 1.6 });
      sound([pitch(low + FIFTH)], { at: 0.4, keep: true });
    });
    drag(tree.canvas, (x, y, first) => {
      if (!first) return;
      const w = tree.canvas.clientWidth, h = tree.canvas.clientHeight;
      const i = PATH.findIndex((_, i) => { const [px, py] = place(i, w, h); return i > 1 && Math.abs(px - x) < 26 && Math.abs(py - y) < 16; });
      if (i < 0) return false;
      set(PATH[i].bottom);
    });
    say(describe(n));
    return { redraw() { circle.redraw(); tree.redraw(); }, stop };
  },
};
