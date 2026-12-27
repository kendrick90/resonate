// Roughness: how much the overtones of notes sounding together rub against each other (Sethares 1993, equations 1 to 6).
// Pitches are in cents above middle C: 100 cents is one fret, 1200 an octave.

import { button, choice, COLOUR, drag, el, FONT, MIDDLE_C, mod, NOTE, noteColour, readout, row, sheet, slider, sound, type Partials, type Piece } from "./kit.ts";

/** The end of the axis: just over an octave. */
export const TO = 1350;
export const hertz = (cents: number) => MIDDLE_C * 2 ** (cents / 1200);
/** Seven overtones, each 0.88 times as strong as the last. `octave` is how far apart overtones 1, 2 and 4 are: 2 on a real string. */
export const overtones = (count = 7, octave = 2): Partials => Array.from({ length: count }, (_, i) => [octave ** Math.log2(i + 1), 0.88 ** i]);
export const VOICES: { name: string; partials: Partials }[] = [
  { name: "guitar-like", partials: overtones() },
  { name: "pure tone", partials: overtones(1) },
  { name: "stretched", partials: overtones(7, 2.1) },
];

/** How much two plain tones rub. Nothing when they are equal, most when they are close, nothing again when far apart. */
export function rub(f1: number, f2: number, v1: number, v2: number) {
  const x = (0.24 / (0.021 * Math.min(f1, f2) + 19)) * Math.abs(f1 - f2);
  return x > 5 ? 0 : v1 * v2 * (Math.exp(-3.5 * x) - Math.exp(-5.75 * x));
}
/** Every overtone of one note against every overtone of another. */
export function between(a: number, b: number, partials: Partials) {
  let sum = 0;
  for (const [m, v] of partials) for (const [n, w] of partials) sum += rub(a * m, b * n, v, w);
  return sum;
}
/** All pairs of overtones, including those inside a single note. */
export const total = (pitches: number[], partials: Partials) =>
  pitches.reduce((sum, a, i) => sum + between(a, a, partials) / 2 + pitches.slice(i + 1).reduce((s, b) => s + between(a, b, partials), 0), 0);
export const roughAt = (cents: number[], partials: Partials) => total([0, ...cents].map(hertz), partials);

/** The low points of the two-note curve, in cents, to a thousandth. */
export function valleys(partials: Partials) {
  const at = (c: number) => roughAt([c], partials), found: number[] = [];
  const curve = Array.from({ length: TO + 1 }, (_, c) => at(c));
  for (let c = 1; c < TO; c++) if (curve[c] < curve[c - 1] && curve[c] <= curve[c + 1]) {
    let [low, high] = [c - 1, c + 1];
    while (high - low > 0.001) {
      const p = low + (high - low) / 3, q = high - (high - low) / 3;
      if (at(p) < at(q)) high = q; else low = p;
    }
    found.push((low + high) / 2);
  }
  return found;
}
/** The simplest ratio within a cent, such as 3:2, or else the plain number. */
export function ratioName(cents: number) {
  const r = 2 ** (cents / 1200);
  for (let m = 1; m < 8; m++) if (Math.abs(1200 * Math.log2(Math.round(r * m) / m / r)) < 1) return `${Math.round(r * m)}:${m}`;
  return r.toFixed(2);
}
/** Is this chord a low point, whichever way you nudge its two upper notes? */
export function inValley([a, b]: number[], partials: Partials) {
  const here = roughAt([a, b], partials);
  return Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8).every((t) => roughAt([a + 3 * Math.cos(t), b + 3 * Math.sin(t)], partials) > here + 0.001);
}
/** Roughness of C with every pair of upper notes: a square of `size` by `size`, the middle note across and the top note up. */
export function heights(partials: Partials, size: number) {
  const pitch = Array.from({ length: size }, (_, i) => hertz((i * TO) / (size - 1))), own = pitch.map((f) => between(f, f, partials) / 2 + between(MIDDLE_C, f, partials));
  const map = new Float32Array(size * size), low = between(MIDDLE_C, MIDDLE_C, partials) / 2;
  for (let a = 0; a < size; a++) for (let b = a; b < size; b++) map[b * size + a] = map[a * size + b] = low + own[a] + own[b] + between(pitch[a], pitch[b], partials);
  return map;
}

/** Chords over C, tuned to exact ratios. dx and dy say where the label goes. */
export const CHORDS = [
  { name: "Cmaj", long: "C major", ratio: "4:5:6", at: [5 / 4, 3 / 2], dx: 0, dy: 17 },
  { name: "Cm", long: "C minor", ratio: "10:12:15", at: [6 / 5, 3 / 2], dx: -9, dy: 0 },
  { name: "Fmaj", long: "F major with C lowest", ratio: "3:4:5", at: [4 / 3, 5 / 3], dx: 9, dy: -4 },
  { name: "Fm", long: "F minor with C lowest", ratio: "15:20:24", at: [4 / 3, 8 / 5], dx: 9, dy: 4 },
  { name: "Am", long: "A minor with C lowest", ratio: "12:15:20", at: [5 / 4, 5 / 3], dx: -9, dy: -4 },
  { name: "Abmaj", long: "Ab major with C lowest", ratio: "5:6:8", at: [6 / 5, 8 / 5], dx: -9, dy: 4 },
  { name: "C F G", long: "C, F and G", ratio: "6:8:9", at: [4 / 3, 3 / 2], dx: 9, dy: 0 },
].map((c) => ({ ...c, at: c.at.map((r) => 1200 * Math.log2(r)) }));

const RUB = (alpha: number) => `hsl(16 90% 55% / ${alpha})`;
const near = (cents: number) => NOTE[mod(Math.round(cents / 100), 12)];
const fret = (cents: number) => `fret ${(cents / 100).toFixed(2)}`;
/** "fret 4 (E) less 14 cents" */
function place(cents: number) {
  const off = Math.round(cents - 100 * Math.round(cents / 100));
  return `fret ${Math.round(cents / 100)} (${near(cents)})${off ? ` ${off > 0 ? "plus" : "less"} ${Math.abs(off)} cent${Math.abs(off) === 1 ? "" : "s"}` : ""}`;
}

/** Deep green valleys to pale peaks: it gets lighter all the way up, so it also reads without colour. */
const LAND = [[13, 66, 72], [27, 112, 112], [78, 160, 130], [168, 196, 134], [235, 214, 160], [255, 247, 230]];
/** The height map as a picture, lit from the top left, with a contour line at every 0.1. */
function paint(map: Float32Array, size: number) {
  const W = 600, canvas = el("canvas", { width: W, height: W }), c = canvas.getContext("2d")!, image = c.createImageData(W, W);
  let low = Infinity, high = 0;
  for (const v of map) { low = Math.min(low, v); high = Math.max(high, v); }
  const light = new Float32Array(size * size), clamp = (i: number) => Math.max(0, Math.min(size - 1, i));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const slope = map[y * size + clamp(x + 1)] - map[y * size + clamp(x - 1)] - map[clamp(y + 1) * size + x] + map[clamp(y - 1) * size + x];
    light[y * size + x] = 1 + 0.3 * Math.tanh(slope * 8);
  }
  for (let py = 0, k = 0; py < W; py++) {
    const y = ((W - 1 - py) / (W - 1)) * (size - 1.001), y0 = Math.floor(y), v = y - y0;
    for (let px = 0; px < W; px++, k += 4) {
      const x = (px / (W - 1)) * (size - 1.001), i = y0 * size + Math.floor(x), u = x - Math.floor(x);
      const mix = (m: Float32Array) => (m[i] * (1 - u) + m[i + 1] * u) * (1 - v) + (m[i + size] * (1 - u) + m[i + size + 1] * u) * v;
      const h = mix(map), t = ((h - low) / (high - low)) ** 0.8 * (LAND.length - 1.001), s = Math.floor(t);
      const steep = (Math.abs(map[i + 1] - map[i]) + Math.abs(map[i + size] - map[i])) * (size / W) + 1e-4;
      const line = Math.max(0, 1 - Math.abs(h * 10 - Math.round(h * 10)) / 10 / steep), shine = mix(light) * (1 - 0.28 * line);
      for (let j = 0; j < 3; j++) image.data[k + j] = (LAND[s][j] * (1 - t + s) + LAND[s + 1][j] * (t - s)) * shine;
      image.data[k + 3] = 255;
    }
  }
  c.putImageData(image, 0, 0);
  return canvas;
}

export const roughness: Piece = {
  id: "roughness",
  title: "Why some notes clash",
  see: "One note stays on C while the other slides up, and the curve shows how rough the pair sounds: hills are harsh, valleys are smooth. The strip on top shows the overtones, the quieter higher tones inside every note, and glows orange where two of them rub. A cent is a hundredth of a fret.",
  tryThis: "Press 3:2, then slide a little to either side and listen for the wobble. Choose “pure tone”, a sound with no overtones, and every valley disappears. “Three notes” turns the curve into a landscape: tap a dark valley, then a pale peak.",
  why: "In a simple ratio, some overtones land exactly on each other instead of rubbing side by side. Frets sit near those valleys but not exactly in them, except at the octave: fret 7 misses by 2 cents, fret 4 by 14. Stretch the overtones and the valleys move too, so what sounds smooth depends on the sound itself.",
  limits: "This is roughness, not beauty: on frets it scores C major 0.82, C minor 0.84 and C, F, G 0.82, so it hardly tells them apart. McDermott and others (2010) found that people's taste in chords followed a liking for overtones that fit a single note, not a dislike of wobbling. Marjieh and others (2024) found several causes at work together.",
  who: "Reinier Plomp and Willem Levelt measured how plain tones rub (1965). William Sethares turned it into this formula (1993).",
  links: [
    ["Sethares", "https://sethares.engr.wisc.edu/paperspdf/consonance.pdf"],
    ["McDermott and others", "https://mcdermottlab.mit.edu/papers/McDermott_Lehr_Oxenham_2010_consonance_individual_differences.pdf"],
    ["Marjieh and others", "https://cms.mus.cam.ac.uk/publications/marjieh-timbral/"],
  ],
  mount(box) {
    let voice = 0, upper = 1200 * Math.log2(3 / 2), pair = CHORDS[0].at, three = false, timer = 0, last = 0;
    const partials = () => VOICES[voice].partials, found = VOICES.map((v) => valleys(v.partials));
    const curves = VOICES.map((v, i) => [...Array.from({ length: TO / 2 + 1 }, (_, k) => k * 2), ...found[i]].sort((a, b) => a - b).map((c) => [c, roughAt([c], v.partials)]));
    const maps: HTMLCanvasElement[] = [];

    choice(row(box), "Show", ["two notes", "three notes"], 0, (i) => { three = i === 1; update(false); });

    // ---- Two notes: overtones on top, the curve below.
    const two = sheet(box, "Curve of roughness as a second note slides up from C, with a valley at each simple interval", 0.76, (c, w, h) => {
      two.canvas.style.aspectRatio = w < 500 ? "0.88" : "1.32";
      const left = 14, right = w - 14, X = (cents: number) => left + ((right - left) * cents) / TO, dot = (x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
      const top = h * 0.36, deep = w < 500 ? 0 : 14, floor = h - 92 - deep, Y = (v: number) => floor - ((floor - top) * v) / 0.7;

      // Overtones: C upwards from the middle line, the other note downwards.
      const mid = h * 0.17, tall = mid - 24, name = 34, F = (f: number) => name + ((right - name - 6) * Math.log2(f / MIDDLE_C)) / Math.log2(17.5), both = [MIDDLE_C, hertz(upper)];
      for (const [m, v] of partials()) for (const [n, u] of partials()) {
        const a = F(both[0] * m), b = F(both[1] * n), much = Math.min(1, rub(both[0] * m, both[1] * n, v, u) / 0.1);
        if (much < 0.12) continue;
        c.fillStyle = RUB(0.75 * much);
        c.beginPath();
        c.roundRect(Math.min(a, b) - 4, mid - tall * 0.55, Math.abs(a - b) + 8, tall * 1.1, 5);
        c.fill();
      }
      c.fillStyle = COLOUR.line;
      c.fillRect(name - 6, mid - 0.5, right - name + 6, 1);
      both.forEach((f, i) => {
        c.fillStyle = noteColour(i ? Math.round(upper / 100) : 0);
        for (const [m, v] of partials()) c.fillRect(F(f * m) - 1.5, i ? mid + 1 : mid - 1 - tall * v, 3, tall * v);
        c.font = `600 15px ${FONT}`;
        c.fillText(i ? near(upper) : "C", 4, i ? mid + 20 : mid - 9);
      });
      c.fillStyle = COLOUR.soft;
      c.font = `12.5px ${FONT}`;
      c.fillText("Overtones of both notes. Orange: they rub.", 4, 13);

      // Frets.
      c.textAlign = "center";
      for (let k = 0; k <= 13; k++) {
        c.fillStyle = COLOUR.line;
        c.fillRect(X(k * 100) - 0.5, top - 4, 1, floor - top + 46 + deep);
        c.fillStyle = noteColour(k);
        c.font = `600 13px ${FONT}`;
        c.fillText(NOTE[k % 12], X(k * 100), floor + 56 + deep);
        c.fillStyle = COLOUR.soft;
        c.font = `12px ${FONT}`;
        c.fillText(String(k), X(k * 100), floor + 71 + deep);
      }
      c.fillText("frets above C", w / 2, floor + 87 + deep);

      // The curve.
      c.beginPath();
      for (const [cents, v] of curves[voice]) c.lineTo(X(cents), Y(v));
      c.strokeStyle = COLOUR.accent;
      c.lineWidth = 2.5;
      c.lineJoin = "round";
      c.stroke();
      c.lineTo(X(TO), floor);
      c.lineTo(X(0), floor);
      const fill = c.createLinearGradient(0, top, 0, floor);
      fill.addColorStop(0, RUB(0.45));
      fill.addColorStop(1, RUB(0.04));
      c.fillStyle = fill;
      c.fill();
      c.textAlign = "center";
      c.fillStyle = COLOUR.bg;
      c.fillRect(X(1000) - 31, top - 3, 62, 15);
      c.fillStyle = COLOUR.soft;
      c.font = `12.5px ${FONT}`;
      c.fillText("rougher ↑", X(1000), top + 8);

      // Valleys: a line from each low point down to its ratio, in the first row with room.
      c.textAlign = "center";
      c.font = `600 12.5px ${FONT}`;
      const ends = [0, 0, 0];
      for (const v of found[voice]) {
        const text = ratioName(v), half = c.measureText(text).width / 2, line = Math.max(0, ends.findIndex((e) => X(v) - half > e + 5)), y = floor + 14 + line * 14;
        ends[line] = X(v) + half;
        c.strokeStyle = COLOUR.ink;
        c.globalAlpha = 0.55;
        c.lineWidth = 1;
        c.setLineDash([2, 3]);
        c.beginPath();
        c.moveTo(X(v), Y(roughAt([v], partials())));
        c.lineTo(X(v), y - 10);
        c.stroke();
        c.setLineDash([]);
        c.globalAlpha = 1;
        c.fillStyle = COLOUR.bg;
        c.fillRect(X(v) - half - 2, y - 10, half * 2 + 4, 12);
        if (deep) c.fillRect(X(v) - 11, floor + 34, 22, 14);
        c.fillStyle = COLOUR.ink;
        c.fillText(text, X(v), y);
        dot(X(v), Y(roughAt([v], partials())), 3);
        if (!deep) continue;
        const off = Math.round(v - 100 * Math.round(v / 100));
        c.fillStyle = COLOUR.soft;
        c.font = `12px ${FONT}`;
        c.fillText(off > 0 ? `+${off}` : String(off).replace("-", "−"), X(v), floor + 45);
        c.font = `600 12.5px ${FONT}`;
      }
      if (deep && found[voice].length) {
        c.textAlign = "left";
        c.font = `12px ${FONT}`;
        c.fillStyle = COLOUR.bg;
        c.fillRect(left, floor + 35, c.measureText("cents off the fret").width + 6, 13);
        c.fillStyle = COLOUR.soft;
        c.fillText("cents off the fret", left, floor + 45);
      }
      // Where the upper note is now.
      const x = X(upper), y = Y(roughAt([upper], partials()));
      c.strokeStyle = COLOUR.play;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x, top - 4);
      c.lineTo(x, floor);
      c.stroke();
      c.fillStyle = COLOUR.ink;
      dot(x, y, 9.5);
      c.fillStyle = COLOUR.play;
      dot(x, y, 7.5);
      c.textAlign = "left";
    });
    drag(two.canvas, (x, y, first) => {
      if (first && y < two.canvas.clientHeight * 0.33) return false;
      setUpper(((x - 14) / (two.canvas.clientWidth - 28)) * TO);
    });

    // ---- Three notes: a landscape.
    const edge = { left: 30, right: 10, top: 8, bottom: 62 };
    const land = sheet(box, "Map of roughness for three notes: C, a middle note across and a top note up. Major and minor chords lie in valleys", 0.76, (c, w, h) => {
      land.canvas.style.aspectRatio = w < 500 ? "0.88" : "1.32";
      const W = w - edge.left - edge.right, H = h - edge.top - edge.bottom, X = (cents: number) => edge.left + (W * cents) / TO, Y = (cents: number) => edge.top + H - (H * cents) / TO;
      maps[voice] ??= paint(heights(partials(), 226), 226);
      c.drawImage(maps[voice], edge.left, edge.top, W, H);
      c.textAlign = "center";
      for (let k = 0; k <= 13; k++) {
        c.fillStyle = noteColour(k);
        c.font = `600 13px ${FONT}`;
        c.fillText(NOTE[k % 12], X(k * 100), edge.top + H + 16);
        c.fillText(NOTE[k % 12], 14, Y(k * 100) + (k ? 5 : 0));
        c.fillStyle = COLOUR.soft;
        c.fillRect(X(k * 100) - 0.5, edge.top + H, 1, 3);
        c.fillRect(edge.left - 3, Y(k * 100) - 0.5, 3, 1);
      }
      c.font = `12.5px ${FONT}`;
      c.fillText("across: middle note, up: top note", X(TO / 2), edge.top + H + 33);
      const bar = Math.min(160, W * 0.36), from = c.createLinearGradient(w / 2 - bar / 2, 0, w / 2 + bar / 2, 0);
      LAND.forEach((rgb, i) => from.addColorStop(i / (LAND.length - 1), `rgb(${rgb})`));
      c.fillStyle = from;
      c.fillRect(w / 2 - bar / 2, h - 16, bar, 10);
      c.fillStyle = COLOUR.soft;
      c.textAlign = "right";
      c.fillText("smoother", w / 2 - bar / 2 - 8, h - 7);
      c.textAlign = "left";
      c.fillText("rougher", w / 2 + bar / 2 + 8, h - 7);

      const spot = (x: number, y: number, r: number, colour: string) => { c.fillStyle = "#0b1d1c"; c.beginPath(); c.arc(x, y, r + 2, 0, 7); c.fill(); c.fillStyle = colour; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
      c.strokeStyle = COLOUR.play;
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(X(pair[0]), edge.top + H);
      c.lineTo(X(pair[0]), Y(pair[1]));
      c.lineTo(edge.left, Y(pair[1]));
      c.stroke();
      c.font = `650 13px ${FONT}`;
      c.lineJoin = "round";
      for (const { name, at, dx, dy } of CHORDS) {
        spot(X(at[0]), Y(at[1]), 3, "#fff");
        c.textAlign = dx < 0 ? "right" : dx ? "left" : "center";
        c.strokeStyle = "#0b1d1ccc";
        c.lineWidth = 3.5;
        c.strokeText(name, X(at[0]) + dx, Y(at[1]) + 5 + dy);
        c.fillStyle = "#fff";
        c.fillText(name, X(at[0]) + dx, Y(at[1]) + 5 + dy);
      }
      spot(X(pair[0]), Y(pair[1]), 6.5, COLOUR.play);
      c.textAlign = "left";
    });
    drag(land.canvas, (x, y, first) => {
      const W = land.canvas.clientWidth - edge.left - edge.right, H = land.canvas.clientHeight - edge.top - edge.bottom;
      if (first && (x < edge.left || y > edge.top + H)) return false;
      setPair([((x - edge.left) / W) * TO, ((edge.top + H - y) / H) * TO]);
    });

    // ---- Words and controls.
    const say = readout(box), line = (inside: HTMLElement) => { const e = row(inside); e.style.flexBasis = "100%"; return e; };
    const forTwo = box.appendChild(el("div", { className: "controls" })), forThree = box.appendChild(el("div", { className: "controls" }));
    const slide = slider(forTwo, "Upper", { min: 0, max: TO, value: upper }, fret, (v) => setUpper(v));
    button(forTwo, "Nearest fret", () => setUpper(100 * Math.round(upper / 100)));
    const snaps = line(forTwo);
    let snapTo = { set(_: number) {} };
    const slideA = slider(forThree, "Middle", { min: 0, max: TO, value: pair[0] }, fret, (v) => setPair([v, pair[1]]));
    const slideB = slider(forThree, "Top", { min: 0, max: TO, value: pair[1] }, fret, (v) => setPair([pair[0], v]));
    button(forThree, "Nearest frets", () => setPair(pair.map((v) => 100 * Math.round(v / 100))));
    const chordTo = choice(line(forThree), "Tuned exactly", CHORDS.map((k) => k.name), 0, (i) => setPair(CHORDS[i].at));
    const bottom = row(box);
    choice(bottom, "Sound", VOICES.map((v) => v.name), 0, (i) => { voice = i; snapButtons(); update(); });
    button(bottom, "Hear it", () => update());

    function snapButtons() {
      snaps.replaceChildren();
      const all = found[voice];
      if (all.length) snapTo = choice(snaps, "Valleys", all.map(ratioName), -1, (i) => setUpper(all[i]));
      else snapTo = { set() {} };
      // With stretched overtones the real octave is no longer a valley: worth hearing.
      if (!all.some((v) => Math.abs(v - 1200) < 1)) button(snaps, "True octave 2:1", () => setUpper(1200));
    }
    const inside = (v: number) => Math.max(0, Math.min(TO, v));
    function setUpper(v: number) { upper = inside(v); update(); }
    function setPair(v: number[]) { pair = v.map(inside); update(); }
    /** Plays at once, then at most five times a second while something is being dragged. */
    function hear() {
      clearTimeout(timer);
      const play = () => { last = performance.now(); sound([0, ...(three ? pair : [upper])].map(hertz), { partials: partials(), seconds: 2.4 }); };
      const wait = last + 200 - performance.now();
      if (wait > 0) timer = window.setTimeout(play, wait); else play();
    }
    function update(play = true) {
      two.canvas.hidden = forTwo.hidden = three;
      land.canvas.hidden = forThree.hidden = !three;
      slide.set(upper);
      slideA.set(pair[0]);
      slideB.set(pair[1]);
      const valley = found[voice].findIndex((v) => Math.abs(v - upper) < 0.6), chord = CHORDS.findIndex((k) => k.at.every((v, i) => Math.abs(v - pair[i]) < 0.6));
      snapTo.set(valley);
      chordTo.set(chord);
      if (three) {
        const v = roughAt(pair, partials()), frets = pair.map((x) => 100 * Math.round(x / 100)), onFrets = roughAt(frets, partials());
        const what = chord >= 0 ? `${CHORDS[chord].long}, tuned exactly ${CHORDS[chord].ratio}` : `C with ${pair.map(place).join(" and ")}`;
        say(`${what}. Roughness ${v.toFixed(2)}${inValley(pair, partials()) ? ", the bottom of a valley" : ""}. ${pair.every((x, i) => x === frets[i]) ? "Every note is on a fret." : `On the nearest frets: ${onFrets.toFixed(2)}.`}`);
      } else {
        const v = roughAt([upper], partials());
        const what = valley < 0 ? "" : voice ? ", a valley" : `, the ${ratioName(upper)} valley`;
        const extra = !found[voice].length ? " With no overtones there is one hill near the start and no valleys." : Math.abs(upper - 1200) < 0.6 && valley < 0 ? " The octave is no longer smooth, because these overtones do not double." : "";
        say(`C with ${place(upper)}. Roughness ${v.toFixed(2)}${what}.${extra}`);
      }
      two.redraw();
      land.redraw();
      if (play) hear();
    }
    snapButtons();
    update(false);
    return { redraw() { two.redraw(); land.redraw(); }, stop() { clearTimeout(timer); } };
  },
};
