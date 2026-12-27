// Strähle's ruler drawing of 1743, which places guitar frets almost exactly, next to the exact places and an older rule.

import { cents, type Pair } from "../family/geometry.ts";
import { COLOUR, FONT, NOTE, TAU, button, drag, hush, mod, noteColour, readout, row, sheet, slider, sound, type Piece } from "./kit.ts";

/** What the drawing works out to: x runs from 0 to 1 along the base, y is the string left over, with the octave as 1. Close to 2 to the power x. */
export const formula = (x: number) => (24 + 10 * x) / (24 - 7 * x);

// The points of the drawing, with the base lying flat. `nut` and `far` are the two ends of the base.
const nut: Pair = [12, 0], far: Pair = [0, 0], peak: Pair = [6, Math.sqrt(24 ** 2 - 6 ** 2)];
const toward = (a: Pair, b: Pair, t: number): Pair => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
const half = toward(far, peak, 7 / 24), bridge = toward(nut, half, 2);
export const POINTS = { nut, far, peak, half, bridge };
/** Marks on the base, counted from the nut's end, so that mark n makes fret n. */
export const mark = (n: number) => toward(nut, far, n / 12);
/** How far along the line from a to b the line from c to d crosses it. */
export function crossing(a: Pair, b: Pair, c: Pair, d: Pair) {
  const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  return ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / (rx * sy - ry * sx);
}
/** The part of the string that still sounds with a finger at fret n, by each rule. The whole string is 1. */
export const LEFT = {
  exact: (n: number) => 2 ** (-n / 12),
  ruler: (n: number) => 1 - crossing(nut, bridge, peak, mark(n)),
  /** Each fret takes one eighteenth off what is left. */
  old: (n: number) => (17 / 18) ** n,
};
export type Rule = keyof typeof LEFT;
/** How far fret n sounds above (or below) where it should be. */
export const off = (rule: Rule, n: number) => cents(1 / LEFT[rule](n)) - 100 * n;

const FRETS = Array.from({ length: 12 }, (_, i) => i + 1), DOTS = [3, 5, 7, 9, 12];
const OPEN = 110;
const STEPS = [
  "Rule a line and mark 12 equal parts on it.",
  "Find the point that is 24 parts away from both ends.",
  "On the side away from the nut, mark the spot 7 parts up.",
  "Rule from the nut through that spot, and the same length again. This is the string: the spot is its middle, fret 12, and the end is the bridge.",
  "Rule from the top point to each mark on the base. Where these lines cross the string, put the frets.",
];
const amount = (x: number) => (Math.abs(x) < 0.05 ? "exactly right" : `${Math.abs(x).toFixed(1)} cents too ${x < 0 ? "low" : "high"}`);
export const describe = (step: number, n: number) => (step < 5 ? `Step ${step} of 5. ${STEPS[step - 1]}` : `Fret ${n}, ${NOTE[mod(9 + n, 12)]} on the A string. The ruler drawing: ${amount(off("ruler", n))}. The old 18 to 17 rule: ${amount(off("old", n))}. (One fret is 100 cents.)`);

export const carpenter: Piece = {
  id: "carpenter",
  title: "The carpenter's frets",
  see: "The thick line is a guitar string lying on its side, with the nut on the left and the bridge on the right. Thirteen straight lines from one top point cut it at the frets. The chart below shows how far each fret sounds from its exact place.",
  why: "Frets crowd together because each one must shorten the string in the same proportion, not by the same amount. Rays spreading from one point turn equal marks into shrinking gaps in very nearly that way: no fret is more than 2.6 cents out.",
  tryThis: "Go back to step 1 and press Next to build the drawing. Then choose fret 12 and press \"All three\": the ruler matches the octave exactly, while the old rule is 12.5 cents low.",
  limits: "This places frets for an ideal string. Pressing a real string down also stretches it a little, and guitar makers allow for that. The drawing is very close but not exact: fret 9 is the worst, 2.6 cents low.",
  who: "Daniel Strähle, a Swedish craftsman, published it in 1743. The mathematician Jacob Faggot wrongly called it inaccurate, and J. M. Barbour found the slip in 1957. The older 18 to 17 rule was recommended by Vincenzo Galilei, Galileo's father, in 1581. Told by Ian Stewart:",
  links: [["Faggot's Fretful Fiasco", "https://www.gresham.ac.uk/sites/default/files/04oct95ianstewart_faggotsfretfulfiasco.pdf"]],
  mount(box) {
    let step = 5, fret = 7;
    const narrow = box.clientWidth < 500;
    const drawing = sheet(box, "A triangle of ruled lines that marks the frets on a string", narrow ? 0.98 : 0.68, (c, w, h) => {
      // Turned so that the string lies flat, nut on the left.
      const long = Math.hypot(bridge[0] - nut[0], bridge[1] - nut[1]), d = [(bridge[0] - nut[0]) / long, (bridge[1] - nut[1]) / long];
      const turn = ([x, y]: Pair): Pair => [(x - nut[0]) * d[0] + (y - nut[1]) * d[1], (x - nut[0]) * -d[1] + (y - nut[1]) * d[0]];
      const low = turn(far)[1], high = turn(peak)[1];
      const size = Math.min((w - 44) / long, (h - 66) / (low - high)), left = (w - long * size) / 2, line0 = 32 - high * size;
      const to = (p: Pair) => { const [x, y] = turn(p); return [left + x * size, line0 + y * size] as const; };
      const rule = (a: Pair, b: Pair, colour: string, width: number) => {
        c.beginPath();
        c.moveTo(...to(a));
        c.lineTo(...to(b));
        c.strokeStyle = colour;
        c.lineWidth = width;
        c.stroke();
      };
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineCap = "round";
      const write = (text: string, x: number, y: number, colour = COLOUR.ink, weight = 400) => {
        c.font = `${weight} 13px ${FONT}`;
        c.strokeStyle = COLOUR.bg;
        c.lineWidth = 5;
        c.lineJoin = "round";
        c.strokeText(text, x, y);
        c.fillStyle = colour;
        c.fillText(text, x, y);
      };
      const now = (s: number) => (step === s ? COLOUR.accent : COLOUR.soft);
      if (step >= 5) for (const n of [0, ...FRETS]) rule(peak, mark(n), COLOUR.line, 1);
      if (step >= 2) { rule(peak, nut, now(2), step === 2 ? 2.5 : 1.2); rule(peak, far, now(2), step === 2 ? 2.5 : 1.2); }
      if (step === 3) rule(far, half, COLOUR.accent, 5);
      rule(nut, far, now(1), step === 1 ? 3 : 1.5);
      if (step >= 5) rule(peak, mark(fret), noteColour(9 + fret), 2.5);
      const lit = (n: number) => step >= 5 && n === fret;
      // Base marks and their numbers, on the side away from the string.
      const b0 = to(nut), b1 = to(far), bl = Math.hypot(b1[0] - b0[0], b1[1] - b0[1]), out = [-(b1[1] - b0[1]) / bl, (b1[0] - b0[0]) / bl];
      for (const n of [0, ...FRETS]) {
        const [x, y] = to(mark(n));
        c.beginPath();
        c.arc(x, y, lit(n) ? 5 : 3, 0, TAU);
        c.fillStyle = lit(n) ? noteColour(9 + fret) : COLOUR.ink;
        c.fill();
        if (n && (!narrow || DOTS.includes(n))) write(String(n), x + out[0] * 15, y + out[1] * 15, lit(n) ? noteColour(9 + fret) : COLOUR.soft, lit(n) ? 700 : 400);
      }
      if (step >= 4) {
        rule(nut, bridge, COLOUR.ink, 4);
        const [x0, y0] = to(nut), [xm] = to(bridge), y = y0;
        const bar = (x: number, up: number, down: number, colour: string, width: number) => {
          c.beginPath();
          c.moveTo(x, y - up);
          c.lineTo(x, y + down);
          c.strokeStyle = colour;
          c.lineWidth = width;
          c.stroke();
        };
        bar(x0, 12, 12, COLOUR.ink, 5);
        bar(xm, 12, 12, COLOUR.ink, 5);
        write("nut", x0 + (narrow ? 2 : 0), y - 24);
        write("bridge", xm - 8, y - 24);
        if (step === 4) { const [x] = to(half); bar(x, 11, 11, COLOUR.accent, 3); write("fret 12, the middle", x + 66, y + 22); }
        if (step >= 5) {
          for (const n of FRETS) bar(x0 + (1 - LEFT.ruler(n)) * (xm - x0), lit(n) ? 14 : 10, lit(n) ? 14 : 10, lit(n) ? noteColour(9 + fret) : COLOUR.ink, lit(n) ? 4 : 2);
          for (const n of FRETS) if (lit(n) || (DOTS.includes(n) && Math.abs(n - fret) > 1)) write(String(n), x0 + (1 - LEFT.ruler(n)) * (xm - x0), y - 24, lit(n) ? noteColour(9 + fret) : COLOUR.ink, lit(n) ? 700 : 400);
        }
      }
      if (step === 1) write("12 equal parts", (b0[0] + b1[0]) / 2 - out[0] * 14 + 50, (b0[1] + b1[1]) / 2 - out[1] * 14);
      if (step >= 2) { const [x, y] = to(peak); c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fillStyle = now(2); c.fill(); write("top point", x, y - 16); }
      if (step === 2 || step === 3) for (const end of [nut, far]) write("24", ...to(toward(peak, end, 0.45)));
      if (step >= 3) {
        const [x, y] = to(half);
        c.beginPath();
        c.arc(x, y, 5, 0, TAU);
        c.fillStyle = COLOUR.accent;
        c.fill();
        if (step === 3) { const [mx, my] = to(toward(far, half, 0.5)); write("7", mx + 16, my, COLOUR.accent, 700); }
      }
    });

    const chart = sheet(box, "How many cents each fret is off, for the ruler drawing and for the old rule", narrow ? 0.52 : 0.27, (c, w, h) => {
      const left = 46, right = w - 16, top = 34, bottom = h - 24, X = (n: number) => left + 14 + ((n - 1) * (right - left - 28)) / 11, Y = (v: number) => top + ((4 - v) / 18) * (bottom - top);
      c.textBaseline = "middle";
      c.font = `13px ${FONT}`;
      c.fillStyle = noteColour(9 + fret, 0.18);
      c.fillRect(X(fret) - 11, top - 4, 22, bottom - top + 6);
      for (const [v, text] of [[0, "exact"], [-5, "−5"], [-10, "−10"]] as const) {
        c.strokeStyle = v ? COLOUR.line : COLOUR.ink;
        c.lineWidth = v ? 1 : 1.5;
        c.beginPath();
        c.moveTo(left, Y(v));
        c.lineTo(right, Y(v));
        c.stroke();
        c.textAlign = "right";
        c.fillStyle = v ? COLOUR.soft : COLOUR.ink;
        c.fillText(text, left - 6, Y(v));
      }
      c.textAlign = "center";
      for (const n of FRETS) { c.fillStyle = n === fret ? COLOUR.ink : COLOUR.soft; c.font = `${n === fret ? 700 : 400} 13px ${FONT}`; c.fillText(String(n), X(n), h - 10); }
      const shape = (rule: "ruler" | "old", x: number, y: number) => {
        c.beginPath();
        if (rule === "ruler") c.arc(x, y, 5, 0, TAU); else c.rect(x - 4.5, y - 4.5, 9, 9);
        c.fillStyle = rule === "ruler" ? COLOUR.accent : COLOUR.play;
        c.fill();
        c.strokeStyle = COLOUR.bg;
        c.lineWidth = 1;
        c.stroke();
      };
      for (const rule of ["old", "ruler"] as const) {
        c.beginPath();
        for (const n of FRETS) c.lineTo(X(n), Y(off(rule, n)));
        c.strokeStyle = rule === "ruler" ? COLOUR.accent : COLOUR.play;
        c.lineWidth = 2;
        c.stroke();
        for (const n of FRETS) shape(rule, X(n), Y(off(rule, n)));
      }
      c.font = `13px ${FONT}`;
      c.textAlign = "left";
      c.fillStyle = COLOUR.ink;
      shape("ruler", 12, 12);
      c.fillStyle = COLOUR.ink;
      c.fillText("ruler drawing", 22, 12.5);
      shape("old", 126, 12);
      c.fillStyle = COLOUR.ink;
      c.fillText("old 18 to 17 rule", 137, 12.5);
      c.textAlign = "right";
      c.fillStyle = COLOUR.soft;
      if (!narrow) c.fillText("cents off, fret by fret", w - 4, 12.5);
    });

    const first = row(box), second = row(box), say = readout(box);
    const steps = slider(first, "Step", { min: 1, max: 5, value: step }, (v) => `${v} of 5`, (v) => setStep(v));
    const next = button(first, "", () => setStep(step === 5 ? 1 : step + 1));
    const frets = slider(second, "Fret", { min: 1, max: 12, value: fret }, String, (v) => setFret(v));
    function update() {
      next.textContent = step === 5 ? "Back to step 1" : "Next";
      steps.set(step);
      frets.set(fret);
      say(describe(step, fret));
      drawing.redraw();
      chart.redraw();
    }
    function setStep(v: number) { step = v; update(); }
    function setFret(v: number) { fret = v; step = 5; update(); }
    const pitch = (rule: Rule) => OPEN / LEFT[rule](fret);
    const hear = (rules: Rule[]) => { hush(); rules.forEach((r, i) => sound([pitch(r)], { at: i * 0.9, seconds: i === rules.length - 1 ? 2 : 1, keep: true })); };
    button(second, "Exact", () => hear(["exact"]));
    button(second, "Ruler", () => hear(["ruler"]));
    button(second, "18 to 17", () => hear(["old"]));
    button(second, "All three", () => hear(["exact", "ruler", "old"]));
    drag(chart.canvas, (x, y, start) => {
      const w = chart.canvas.clientWidth, n = Math.round(((x - 60) / (w - 90)) * 11) + 1;
      if (start && (y < 26 || x < 40)) return false;
      setFret(Math.min(12, Math.max(1, n)));
    });
    update();
    return { redraw() { drawing.redraw(); chart.redraw(); }, stop: () => hush() };
  },
};
