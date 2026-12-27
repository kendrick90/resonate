// A plucked string as a sum of its overtones. Lengths are parts of the string, measured from the bridge; `swing` counts cycles.

import { button, choice, COLOUR, drag, FONT, noteColour, NOTE, readout, row, sheet, slider, sound, TAU, type Partials, type Piece } from "./kit.ts";

/** How many overtones are drawn, as string and as bars, and played. */
export const COUNT = 16;
/** The open G string, in hertz. */
export const PITCH = 440 * 2 ** (-14 / 12);
const OVERTONES = Array.from({ length: COUNT }, (_, i) => i + 1);

/** How far overtone n swings when the string is pulled aside by 1 at p and let go. */
export const swingOf = (n: number, p: number) => (2 * Math.sin(n * Math.PI * p)) / (n * n * Math.PI ** 2 * p * (1 - p));
/** The string's sideways place at x. */
export const shape = (x: number, p: number, swing: number, count = COUNT) => {
  let y = 0;
  for (let n = 1; n <= count; n++) y += swingOf(n, p) * Math.sin(n * Math.PI * x) * Math.cos(TAU * n * swing);
  return y;
};
/** Overtone n's part of the whole energy: how far it swings times how fast, squared. All the parts add up to 1. */
export const share = (n: number, p: number) => (2 * Math.sin(n * Math.PI * p) ** 2) / (n * n * Math.PI ** 2 * p * (1 - p));
/**
 * What the bars show and the button plays. The ear does not get the string's swing (which falls as 1/n^2) but the push on the bridge,
 * which follows the slope of the string at its end: n times the swing. That is also exactly the square root of the energy share.
 */
export const level = (n: number, p: number) => (share(n, p) < 1e-9 ? 0 : Math.sqrt(share(n, p)));
export const partials = (p: number): Partials => OVERTONES.map((n) => [n, level(n, p)] as [number, number]).filter(([, v]) => v > 0);
export const missing = (p: number) => OVERTONES.filter((n) => !level(n, p));
/** The overtone with least to gain here: the first one that is missing, or else the one that moves least at p. */
export const weakest = (p: number) => missing(p)[0] ?? OVERTONES.slice(1, 9).reduce((a, b) => (Math.abs(Math.sin(b * Math.PI * p)) < Math.abs(Math.sin(a * Math.PI * p)) - 1e-9 ? b : a));
/** Pulls a hand-made position onto a simple fraction when it is within half a hundredth. */
export function snap(p: number) {
  for (let n = 2; n <= 7; n++) if (Math.abs(p - Math.round(p * n) / n) < 0.0045) return Math.round(p * n) / n;
  return p;
}

const PLACES: [string, number][] = [["Middle", 1 / 2], ["A third", 1 / 3], ["A fifth", 1 / 5], ["Near the bridge", 1 / 10]];
const list = (ns: number[]) => (ns.length < 2 ? ns.join("") : `${ns.slice(0, -1).join(", ")} and ${ns.at(-1)}`);
/** Overtone n of a G string, by its nearest note. */
const noteOf = (n: number) => Math.round(7 + 12 * Math.log2(n)) % 12;
const CYCLE = 4;

export const pluck: Piece = {
  id: "pluck",
  title: "Where you pluck changes the sound",
  see: "A guitar string from bridge to nut, swinging about 800 times slower than an open G and much wider than a real one. Each bar is one overtone, one of the tones that together make the note.",
  tryThis: "Drag the orange dot and let go: in the middle every even bar disappears, and near the bridge the bars even out and the sound turns thin and bright. Then set “Moment” to half a cycle, and the string is upside down and mirrored.",
  why: "Every overtone has points on the string that never move, and if you pluck on one, that overtone cannot start: a third of the way along removes 3, 6 and 9, a fifth removes 5 and 10. The lowest tone holds 81% of the energy when you pluck the middle, but only 22% a tenth of the way from the bridge.",
  limits: "This is an ideal string, drawn and heard from its first 16 overtones. A real finger has width, which dulls the high overtones, stiffness sharpens them slightly, and the guitar's body reshapes everything. The bars and the sound follow how hard each overtone pushes on the bridge, not how far it swings, because that push is what drives the body.",
  who: "The formula is worked through by Daniel Russell of Penn State, and the limits by Sound on Sound magazine.",
  links: [["Plucked string", "https://www.acs.psu.edu/drussell/Demos/Pluck-Fourier/Pluck-Fourier.html"], ["Synthesizing plucked strings", "https://www.soundonsound.com/techniques/synthesizing-plucked-strings"]],
  mount(box) {
    let p = 1 / 3, swing = 0.12, moving = false, held = false;
    // Moves by itself only while it is on screen, and not at all for people who asked for less motion.
    let wanted = !matchMedia("(prefers-reduced-motion: reduce)").matches;

    const left = 14, plan = (w: number, h: number) => ({ right: w - left, mid: h * 0.225, reach: h * 0.165, lane: h * 0.535, floor: h - 52, tall: h * 0.27 });
    const s = sheet(box, "A plucked string swinging between bridge and nut, above a bar for each of its overtones", 0.8, (c, w, h) => {
      s.canvas.style.aspectRatio = w < 500 ? "0.84" : "1.25";
      const { right, mid, reach, lane, floor, tall } = plan(w, h), X = (x: number) => left + (right - left) * x;
      const trace = (y: (x: number) => number, from = 0, to = 1) => { for (let i = 0; i <= 240; i++) { const x = from + ((to - from) * i) / 240; c.lineTo(X(x), y(x)); } };
      const words = (text: string, x: number, y: number, colour = COLOUR.soft, size = 12.5, weight = 400) => { c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = colour; c.fillText(text, x, y); };

      // The neck: frets where they really are, a twelfth of an octave apart.
      const low = mid + reach + 12;
      for (let k = 0; k <= 19; k++) {
        c.fillStyle = k === 12 ? COLOUR.soft : COLOUR.line;
        c.fillRect(X(2 ** (-k / 12)) - 0.5, mid - reach - 8, 1, low - mid + reach + 8);
      }
      c.fillStyle = COLOUR.ink;
      c.fillRect(left - 5, mid - 15, 5, 30);
      c.fillRect(right, mid - 15, 5, 30);
      words("bridge", left - 5, low + 13);
      c.textAlign = "center";
      words("middle: fret 12", X(0.5), low + 13);
      c.textAlign = "right";
      words("nut", right + 5, low + 13);
      c.textAlign = "left";

      // As far as the string ever goes: the pluck, and the same upside down and mirrored.
      c.beginPath();
      trace((x) => mid - reach * shape(x, p, 0));
      for (let i = 240; i >= 0; i--) c.lineTo(X(i / 240), mid - reach * shape(i / 240, p, 0.5));
      c.closePath();
      c.globalAlpha = 0.1;
      c.fillStyle = COLOUR.accent;
      c.fill();
      c.globalAlpha = 0.45;
      c.strokeStyle = COLOUR.accent;
      c.lineWidth = 1;
      c.setLineDash([4, 4]);
      c.stroke();
      c.setLineDash([]);
      c.globalAlpha = 1;
      c.beginPath();
      trace((x) => mid - reach * shape(x, p, swing));
      c.strokeStyle = COLOUR.ink;
      c.lineWidth = 3;
      c.lineJoin = "round";
      c.stroke();

      // One overtone alone, with the points that never move.
      const n = weakest(p), gone = !level(n, p), lift = h * 0.035;
      c.strokeStyle = COLOUR.play;
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(X(p), mid - reach);
      c.lineTo(X(p), lane + lift);
      c.stroke();
      c.strokeStyle = noteColour(noteOf(n));
      c.lineWidth = 2;
      for (const side of [1, -1]) { c.globalAlpha = side > 0 ? 1 : 0.4; c.beginPath(); trace((x) => lane - side * lift * Math.sin(n * Math.PI * x)); c.stroke(); }
      c.globalAlpha = 1;
      c.fillStyle = COLOUR.ink;
      for (let k = 0; k <= n; k++) { c.beginPath(); c.arc(X(k / n), lane, 3.2, 0, 7); c.fill(); }
      words(`Overtone ${n} alone: ${gone ? "still where you pluck, so it stays silent." : "hardly moves there, so it is weak."}`, left - 5, lane + lift + 17);

      // The pluck.
      c.fillStyle = COLOUR.ink;
      c.beginPath(); c.arc(X(p), mid - reach * shape(p, p, 0), 10, 0, 7); c.fill();
      c.fillStyle = COLOUR.play;
      c.beginPath(); c.arc(X(p), mid - reach * shape(p, p, 0), 8, 0, 7); c.fill();

      // The bars.
      const step = (right - left) / COUNT;
      c.textAlign = "center";
      for (const k of OVERTONES) {
        const x = left + step * (k - 0.5), v = level(k, p), wide = Math.min(26, step * 0.66);
        c.fillStyle = noteColour(noteOf(k));
        c.fillRect(x - wide / 2, floor - tall * v, wide, tall * v);
        if (!v) { c.beginPath(); c.arc(x, floor - 8, 3.5, 0, 7); c.strokeStyle = COLOUR.soft; c.lineWidth = 1.5; c.stroke(); }
        words(String(k), x, floor + 16, v ? COLOUR.ink : COLOUR.soft, 12.5, v ? 600 : 400);
        words(NOTE[noteOf(k)], x, floor + 31, noteColour(noteOf(k)), 12);
      }
      c.fillStyle = COLOUR.line;
      c.fillRect(left, floor, right - left, 1);
      words("overtone, and its nearest note (○ missing)", w / 2, h - 5);
      c.textAlign = "left";
    });
    drag(s.canvas, (x, y, first) => {
      const { right, mid, reach, lane } = plan(s.canvas.clientWidth, s.canvas.clientHeight);
      if (first && (y < mid - reach - 14 || y > lane)) return false;
      hold(Math.round(((x - left) / (right - left)) * 200) / 200);
    });
    for (const type of ["pointerup", "pointercancel"] as const) s.canvas.addEventListener(type, () => { if (held) letGo(); });

    const say = readout(box);
    const places = choice(row(box), "Pluck at", PLACES.map(([name]) => name), 1, (i) => { hold(PLACES[i][1]); letGo(); });
    const controls = row(box);
    const where = slider(controls, "From the bridge", { min: 0.05, max: 0.95, step: 0.01, value: p }, (v) => `${Math.round(v * 100)}%`, (v) => hold(v));
    where.input.addEventListener("change", letGo);
    const moment = slider(controls, "Moment", { min: 0, max: 1, step: 0.01, value: swing }, (v) => `${v.toFixed(2)} cycle`, (v) => { still(); swing = v; s.redraw(); });
    const last = row(box);
    button(last, "Hear it", play).className = "primary";
    const motion = button(last, "", () => { wanted = !moving; if (wanted) go(); else still(); });

    function play() { sound([PITCH], { partials: partials(p), seconds: 3 }); }
    /** The string is held aside at p, as the finger does before letting go. */
    function hold(to: number) {
      still();
      held = true;
      p = snap(Math.max(0.05, Math.min(0.95, to)));
      swing = 0;
      show();
    }
    function letGo() { held = false; if (wanted) go(); play(); }
    function go() {
      moving = true;
      motion.textContent = "Pause the string";
      s.run((seconds) => { swing = (swing + seconds / CYCLE) % 1; moment.set(swing); });
    }
    function still() { moving = false; s.stop(); motion.textContent = "Let it swing"; }
    function show() {
      where.set(p);
      moment.set(swing);
      places.set(PLACES.findIndex(([, at]) => Math.abs(at - p) < 1e-6));
      const none = missing(p), at = Math.abs(p - 0.5) < 1e-6 ? "in the middle, over fret 12" : `${Math.round(p * 100)}% of the way from the bridge to the nut`;
      say(`Plucked ${at}. ${none.length ? `Overtone${none.length > 1 ? "s" : ""} ${list(none)} ${none.length > 1 ? "are" : "is"} missing.` : `No overtone is missing up to ${COUNT}.`} The lowest tone holds ${Math.round(share(1, p) * 100)}% of the energy.`);
      s.redraw();
    }
    still();
    show();
    new IntersectionObserver(([seen]) => { if (seen.isIntersecting && wanted && !moving) go(); }).observe(s.canvas);
    return { redraw: s.redraw, stop: still };
  },
};
