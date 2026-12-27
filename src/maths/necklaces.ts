// Rhythm necklaces: some hits spread as evenly as they will go over a ring of slots.

import { COLOUR, FONT, MIDDLE_C, NOTE, PLAIN, TAU, audio, button, choice, drag, mod, noteColour, readout, row, sheet, slider, type Mounted, type Piece } from "./kit.ts";

// ---- The maths -------------------------------------------------------------------------------------

/** One entry per slot: true where a hit sounds. */
export type Pattern = boolean[];
/** `hits` spread over `slots` as evenly as they will go, by one line of arithmetic. */
export const even = (hits: number, slots: number): Pattern => Array.from({ length: slots }, (_, i) => (i * hits) % slots < hits);
/** The same ring, read from `by` slots further on. */
export const turned = <T>(ring: T[], by: number) => ring.map((_, i) => ring[mod(i + by, ring.length)]);
export const read = (text: string): Pattern => [...text.replaceAll(" ", "")].map((c) => c === "x");
export const write = (p: Pattern) => p.map((on) => (on ? "x" : ".")).join("");
export const hits = (p: Pattern) => p.flatMap((on, i) => (on ? [i] : []));
/** Slots from each hit to the next, the last one going round to the first. */
export const gaps = (p: Pattern) => hits(p).map((h, i, all) => (all[i + 1] ?? all[0] + p.length) - h);
/** How far to turn `ring` to read `wanted`, or -1 if no turn does it. */
export const turnTo = (ring: Pattern, wanted: Pattern) => ring.findIndex((_, by) => write(turned(ring, by)) === write(wanted));
/** Bjorklund's algorithm: start with single hits and single rests, and keep pairing off groups until at most one is left over. */
export function bjorklund(count: number, slots: number): Pattern {
  let groups = Array.from({ length: count }, () => "x"), rest = Array.from({ length: slots - count }, () => ".");
  while (rest.length > 1) {
    const pairs = Math.min(groups.length, rest.length), left = groups.length > pairs ? groups.slice(pairs) : rest.slice(pairs);
    groups = groups.slice(0, pairs).map((g, i) => g + rest[i]);
    rest = left;
  }
  return read([...groups, ...rest].join(""));
}

export interface Known { button: string; pattern: string; say: string; notes?: boolean }
/** Rhythms with a name, each written as the sources give it (Toussaint 2005). */
export const KNOWN: Known[] = [
  { button: "Tresillo", pattern: "x..x..x.", say: "In Cuba this is the tresillo." },
  { button: "Cinquillo", pattern: "x.xx.xx.", say: "In Cuba this is the cinquillo." },
  { button: "Take Five", pattern: "x..x.", say: "Dave Brubeck's Take Five counts its five this way." },
  { button: "Bossa nova", pattern: "x..x..x...x..x..", say: "This is the usual bossa nova pattern from Brazil." },
  { button: "West African bell", pattern: "x.xx.x.xx.x.", say: "This is a common West African bell pattern, and the same necklace as the major scale." },
  { button: "Major scale", pattern: "x.x.xx.x.x.x", say: "One slot per fret, this is the C major scale.", notes: true },
  { button: "Son clave", pattern: "x..x..x...x.x...", say: "This is the son clave, and it is off the even path: its gaps come in three sizes, so no turn of 5 in 16 gives it. A great rhythm need not be the most even one." },
];

// ---- Playing in a loop -------------------------------------------------------------------------------

export interface Looper {
  start(): void;
  stop(): void;
  readonly playing: boolean;
  /** Where the ear is: steps since the start, with a fraction, or -1 when silent. */
  heard(): number;
}
/**
 * Plays step after step until stopped. Steps are booked a little ahead on the sound card's own clock,
 * so a busy page cannot make the rhythm stumble. `play` puts its sounds into `bus`, which `stop` closes.
 */
export function looper(seconds: () => number, play: (step: number, when: number, bus: AudioNode) => void): Looper {
  const AHEAD = 0.2;
  let timer = 0, bus: GainNode | undefined, clock: AudioContext, step = 0, next = 0, booked: { step: number; when: number; long: number }[] = [];
  const book = () => {
    if (next < clock.currentTime) next = clock.currentTime + 0.03; // held up for longer than we had booked: carry on from here
    while (next < clock.currentTime + AHEAD) {
      const long = seconds();
      play(step, next, bus!);
      booked.push({ step: step++, when: next, long });
      next += long;
    }
  };
  return {
    get playing() { return !!bus; },
    start() {
      if (bus) return;
      const { context, out, now } = audio();
      [clock, step, next, booked] = [context, 0, now + 0.08, []];
      bus = new GainNode(context, { gain: 1 });
      bus.connect(out);
      book();
      timer = window.setInterval(book, 40);
    },
    stop() {
      if (!bus) return;
      clearInterval(timer);
      const old = bus;
      bus = undefined;
      old.gain.setTargetAtTime(0, clock.currentTime, 0.015);
      setTimeout(() => old.disconnect(), 150);
    },
    heard() {
      if (!bus) return -1;
      const now = clock.currentTime - (clock.outputLatency || 0);
      while (booked[1]?.when <= now) booked.shift();
      const b = booked[0];
      return b && b.when <= now ? b.step + Math.min(0.999, (now - b.when) / b.long) : -1;
    },
  };
}
let wave: PeriodicWave | undefined;
/** One plucked note (or with a short `seconds`, a knock) at an exact time on the sound card's clock. */
export function pluck(bus: AudioNode, pitch: number, when: number, seconds: number, loud = 0.45) {
  const context = bus.context, g = new GainNode(context, { gain: 0 });
  wave ??= new PeriodicWave(context, { real: [0, ...PLAIN.map(() => 0)], imag: [0, ...PLAIN.map(([, level]) => level)] });
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(loud, when + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, when + seconds);
  const o = new OscillatorNode(context, { frequency: pitch, periodicWave: wave });
  o.connect(g).connect(bus);
  o.start(when);
  o.stop(when + seconds + 0.02);
}

// ---- Drawing helpers ------------------------------------------------------------------------------------

/** A strumming arrow, pointing the way the hand goes. */
function arrow(c: CanvasRenderingContext2D, x: number, y: number, size: number, down: boolean, colour: string, bold: boolean) {
  const s = down ? 1 : -1, head = size * 0.3;
  c.strokeStyle = colour;
  c.lineWidth = bold ? 3 : 1.5;
  c.lineCap = c.lineJoin = "round";
  c.beginPath();
  c.moveTo(x, y - (s * size) / 2); c.lineTo(x, y + (s * size) / 2);
  c.moveTo(x - head, y + s * (size / 2 - head)); c.lineTo(x, y + (s * size) / 2); c.lineTo(x + head, y + s * (size / 2 - head));
  c.stroke();
}

// ---- The piece -------------------------------------------------------------------------------------------

function mount(box: HTMLElement): Mounted {
  let count = 3, slots = 8, turn = 0, speed = 240, notes = false, own: Pattern | undefined; // `own` is a rhythm the rule does not give
  const pattern = () => turned(own ?? even(count, slots), turn);

  const loop = looper(() => 60 / speed, (step, when, bus) => {
    const p = pattern(), slot = step % p.length;
    if (notes) { if (p[slot]) pluck(bus, MIDDLE_C * 2 ** (slot / 12), when, 0.9); return; }
    if (p[slot]) pluck(bus, 880, when, 0.13);
    pluck(bus, slot ? 440 : 165, when, slot ? 0.05 : 0.16, slot ? 0.1 : 0.5); // a soft pulse, and a low knock on slot 1
  });

  const s = sheet(box, "A ring of slots with the hits joined up, and the same rhythm as a line of strumming arrows.", 0.74, (c, w, h) => {
    const p = pattern(), n = p.length, on = hits(p), heard = loop.heard(), at = heard < 0 ? -1 : Math.floor(heard) % n;
    const colour = (i: number, alpha = 1) => (notes ? noteColour(i, alpha) : COLOUR.accent);
    const rows = w < 520 && n > 12 ? 2 : 1, across = Math.ceil(n / rows), lineHigh = 66, ringHigh = h - rows * lineHigh - 8;
    const R = Math.min(w / 2, ringHigh / 2) - 38, x0 = w / 2, y0 = ringHigh / 2 + 4, bead = Math.min(15, (TAU * R) / n / 2.8);
    const place = (i: number, r = R) => [x0 + r * Math.sin((TAU * i) / n), y0 - r * Math.cos((TAU * i) / n)] as const;
    const ghost = COLOUR.soft.replace("rgb(", "rgba(").replace(")", ", 0.45)");
    c.textAlign = "center";
    c.textBaseline = "middle";

    // The ring, the shape the hits make, and the hand going round.
    c.lineWidth = 1.5;
    c.strokeStyle = COLOUR.line;
    c.beginPath(); c.arc(x0, y0, R, 0, TAU); c.stroke();
    c.beginPath();
    for (const i of on) c.lineTo(...place(i));
    c.closePath();
    c.globalAlpha = 0.1; c.fillStyle = COLOUR.accent; c.fill();
    c.globalAlpha = 0.7; c.strokeStyle = COLOUR.accent; c.lineWidth = 2; c.stroke();
    c.globalAlpha = 1;
    if (at >= 0) {
      c.strokeStyle = COLOUR.play;
      c.lineWidth = 3;
      c.beginPath(); c.moveTo(...place(at, R * 0.6)); c.lineTo(...place(at, R - bead - 4)); c.stroke();
      c.beginPath(); c.arc(...place(at), bead + 5, 0, TAU); c.stroke();
    }
    for (let i = 0; i < n; i++) {
      c.beginPath(); c.arc(...place(i), p[i] ? bead : bead * 0.55, 0, TAU);
      c.fillStyle = p[i] ? colour(i) : COLOUR.bg;
      c.fill();
      if (!p[i]) { c.strokeStyle = COLOUR.soft; c.lineWidth = 1.5; c.stroke(); }
      c.font = `${p[i] ? 650 : 400} 13px ${FONT}`;
      c.fillStyle = p[i] ? COLOUR.ink : COLOUR.soft;
      c.fillText(notes ? NOTE[i % 12] : String(i + 1), ...place(i, R + bead + 17));
    }
    c.fillStyle = COLOUR.ink;
    c.font = `650 ${Math.min(26, R / 4)}px ${FONT}`;
    c.fillText(`${on.length} in ${n}`, x0, y0 - 10);
    c.fillStyle = COLOUR.soft;
    c.font = `13px ${FONT}`;
    const g = gaps(p), lines = g.length > 7 ? [g.slice(0, 7).join("+") + "+", g.slice(7).join("+")] : [g.join(" + ")];
    lines.forEach((t, i) => c.fillText(t, x0, y0 + 14 + i * 17));

    // The strumming line. The hand never stops; on an odd number of slots it comes round the other way.
    const wide = Math.min(56, (w - 8) / across), left = (w - wide * across) / 2, flip = n % 2 && heard > 0 ? Math.floor(heard / n) % 2 : 0;
    for (let i = 0; i < n; i++) {
      const x = left + (i % across + 0.5) * wide, y = h - rows * lineHigh + Math.floor(i / across) * lineHigh;
      if (i === at) { c.globalAlpha = 0.35; c.fillStyle = COLOUR.play; c.beginPath(); c.roundRect(x - wide / 2 + 1, y, wide - 2, lineHigh - 6, 5); c.fill(); c.globalAlpha = 1; }
      arrow(c, x, y + 21, p[i] ? 28 : 18, (i + flip) % 2 === 0, p[i] ? colour(i) : ghost, p[i]);
      c.font = `${p[i] ? 650 : 400} 12px ${FONT}`;
      c.fillStyle = p[i] ? COLOUR.ink : COLOUR.soft;
      c.fillText(notes ? NOTE[i % 12] : String(i + 1), x, y + 49);
    }
  });
  new ResizeObserver(() => { s.canvas.style.aspectRatio = box.clientWidth < 520 ? "1 / 1.22" : "1 / 0.74"; }).observe(box);

  const say = readout(box);
  const presets = row(box), pick = choice(presets, "Rhythms", KNOWN.map((r) => r.button), 0, (i) => use(KNOWN[i]));
  const main = row(box);
  const play = button(main, "Play", () => { if (loop.playing) stop(); else { loop.start(); s.run(() => loop.playing); } show(); });
  button(main, "Turn one slot", () => { turn = mod(turn + 1, slots); show(); });
  const voice = choice(main, "Hear it as", ["Beats", "Notes"], 0, (i) => {
    notes = i === 1;
    if (notes && slots !== 12) { [count, slots, own] = [7, 12, undefined]; turn = turnTo(even(7, 12), read(KNOWN[5].pattern)); }
    show();
  });
  const sliders = row(box), free = () => { own = undefined; if (slots !== 12) notes = false; count = Math.min(count, slots); turn = mod(turn, slots); show(); };
  const hitSlider = slider(sliders, "Hits", { min: 1, max: slots, value: count }, String, (v) => { count = v; free(); });
  const slotSlider = slider(sliders, "Slots", { min: 2, max: 24, value: slots }, String, (v) => { slots = v; free(); });
  const turnSlider = slider(sliders, "Turn", { min: 0, max: slots - 1, value: turn }, (v) => (v ? `${v} slot${v > 1 ? "s" : ""}` : "none"), (v) => { turn = v; show(); });
  slider(sliders, "Speed", { min: 90, max: 600, step: 10, value: speed }, (v) => `${v} slots a minute`, (v) => { speed = v; });

  function use({ pattern: text, notes: asNotes = false }: Known) {
    const p = read(text);
    [slots, count, notes] = [p.length, hits(p).length, asNotes];
    const by = turnTo(even(count, slots), p);
    [own, turn] = by < 0 ? [p, 0] : [undefined, by];
    show();
  }
  function show() {
    const p = pattern(), on = hits(p), g = gaps(p), text = write(p), found = KNOWN.findIndex((r) => r.pattern === text && !!r.notes === notes);
    hitSlider.input.max = String(slots);
    turnSlider.input.max = String(slots - 1);
    hitSlider.set(count); slotSlider.set(slots); turnSlider.set(turn);
    pick.set(found);
    voice.set(notes ? 1 : 0);
    play.textContent = loop.playing ? "Stop" : "Play";
    const parts = [`${on.length} hit${on.length > 1 ? "s" : ""} over ${slots} slots (${[...text].join(" ")})`];
    if (notes) parts.push(`Notes: ${on.map((i) => NOTE[i]).join(" ")}`);
    else if (on.length <= 7) parts.push(`Strum ${on.map((i) => `${i % 2 ? "up" : "down"} on ${i + 1}`).join(", ")}${slots % 2 ? ", and swap down with up every other time round" : ""}`);
    if (found >= 0) parts.push(KNOWN[found].say.replace(/\.$/, ""));
    else if (own) parts.push("The son clave, started from another slot");
    else parts.push(new Set(g).size < 2 ? "Every gap is the same size" : "The gaps differ by one slot at most, which is as even as it gets");
    say(parts.join(". ") + ".");
    s.redraw();
  }
  function stop() { loop.stop(); s.stop(); play.textContent = "Play"; s.redraw(); }

  // Drag the ring to turn it.
  let grip = 0;
  drag(s.canvas, (x, y, first) => {
    const w = s.canvas.clientWidth, rows = w < 520 && slots > 12 ? 2 : 1, y0 = (s.canvas.clientHeight - rows * 66 - 8) / 2 + 4;
    if (first && Math.hypot(x - w / 2, y - y0) > y0) return false;
    const slot = Math.round((Math.atan2(x - w / 2, y0 - y) / TAU) * slots);
    if (first) grip = turn + slot;
    if (mod(grip - slot, slots) !== turn) { turn = mod(grip - slot, slots); show(); }
  });
  show();
  return { redraw: s.redraw, stop };
}

export const necklaces: Piece = {
  id: "necklaces",
  title: "Rhythm necklaces",
  see: "Time goes round the ring clockwise, one slot at a time: big beads are hits, small ones are rests. The arrows are one way to strum it: your hand keeps swinging down, up, down, up, and touches the strings only on the bold ones.",
  why: "Spread a few hits as evenly as they will go and out come rhythms people already play, and with one slot per fret, the major scale. The same recipe was worked out to time the pulses of a machine in nuclear physics.",
  tryThis: "Press Play, then Turn one slot a few times. The necklace stays the same, but the low knock that marks slot 1 now falls somewhere else, and the groove changes with it.",
  limits: "Many traditional rhythms match only after a turn, and some, like the son clave, never do. In a review of Toussaint's later book on rhythm, Mark Gotham points out that symmetry is easy to see on a ring but hard to hear in time, and that leaving out metre, the sense of strong and weak beats, is a problem.",
  who: "Godfried Toussaint, 2005, using an algorithm by Eric Bjorklund. Erik Demaine and others proved that the different recipes give the same necklaces. Rhythm names are as Toussaint reports them.",
  links: [["Toussaint's paper", "https://cgm.cs.mcgill.ca/~godfried/publications/banff.pdf"], ["the proof (preprint)", "https://arxiv.org/pdf/0705.4085"], ["Gotham's review", "https://mtosmt.org/issues/mto.13.19.2/mto.13.19.2.gotham.php"]],
  mount,
};
