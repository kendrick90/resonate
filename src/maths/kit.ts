// What every piece on the page shares: its words, a sharp canvas, controls and one sound at a time.
// Nothing here touches the page or the sound card until a function is called, so tests can import the maths.

export interface Piece {
  id: string;
  title: string;
  /** What the drawing shows and how to read it. One or two plain sentences. */
  see: string;
  /** What it explains about music. */
  why: string;
  /** One thing worth doing first. */
  tryThis: string;
  /** Where the idea stops being true, and what critics say. */
  limits: string;
  who: string;
  links: [name: string, url: string][];
  /** Builds the drawing and its controls inside `box`. */
  mount(box: HTMLElement): Mounted;
}
export interface Mounted {
  /** Draw again, for example after the light or dark theme changes. */
  redraw(): void;
  /** Scrolled out of sight, or another piece has started: stop moving and stop sounding. */
  stop?(): void;
  /** Show this major or minor chord without a sound, to follow a song played by the page. */
  chord?(root: number, minor: boolean): void;
}

export const TAU = Math.PI * 2;
export const mod = (x: number, n: number) => ((x % n) + n) % n;
export const NOTE = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
/** The site's colour for a note: neighbours round the circle of fifths are neighbours in colour. */
export const hue = (pc: number) => mod(pc * 7, 12) * 30;
export const MIDDLE_C = 440 * 2 ** (-9 / 12);

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const e: HTMLElementTagNameMap[K] = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
}

// ---- Colours -------------------------------------------------------------------------------------

/** The site's own colours as the current theme has them, ready for a canvas. */
export const COLOUR = { ink: "", soft: "", line: "", card: "", bg: "", accent: "", play: "", dark: false };
export function readColours() {
  const probe = document.body.appendChild(el("i"));
  for (const name of ["ink", "soft", "line", "card", "bg", "accent", "play"] as const) {
    probe.style.color = `var(--${name})`;
    COLOUR[name] = getComputedStyle(probe).color;
  }
  probe.remove();
  const pixel = el("canvas").getContext("2d", { willReadFrequently: true })!;
  pixel.fillStyle = COLOUR.card;
  pixel.fillRect(0, 0, 1, 1);
  COLOUR.dark = pixel.getImageData(0, 0, 1, 1).data[1] < 128;
}
/** A note's colour, readable against the page in either theme. */
export const noteColour = (pc: number, alpha = 1) => `hsl(${hue(pc)} ${COLOUR.dark ? 65 : 62}% ${COLOUR.dark ? 64 : 42}% / ${alpha})`;
export const FONT = '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';

// ---- Drawing -------------------------------------------------------------------------------------

export interface Sheet {
  canvas: HTMLCanvasElement;
  /** Draws on the next frame. Call it as often as you like. */
  redraw(): void;
  /** Runs `tick` with the seconds since the last frame until it returns false or stop() is called. */
  run(tick: (seconds: number) => boolean | void): void;
  stop(): void;
}
/**
 * A canvas as wide as its box and `ratio` times as tall as it is wide. `draw` works in CSS pixels: sharpness is taken care of.
 * `label` tells people who cannot see it what is drawn; whatever changes must also be said in text (see `readout`).
 */
export function sheet(box: HTMLElement, label: string, ratio: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void): Sheet {
  const canvas = document.createElement("canvas");
  canvas.className = "sheet";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  canvas.style.aspectRatio = String(1 / ratio);
  box.append(canvas);
  const c = canvas.getContext("2d")!;
  let queued = 0, ticking: ((s: number) => boolean | void) | undefined, last = 0;
  const frame = (now: number) => {
    queued = 0;
    const w = canvas.clientWidth, h = canvas.clientHeight, sharp = Math.min(devicePixelRatio || 1, 2);
    if (ticking) {
      if (ticking(Math.min(0.1, (now - last) / 1000)) === false) ticking = undefined;
      last = now;
    }
    if (w && h) {
      if (canvas.width !== Math.round(w * sharp) || canvas.height !== Math.round(h * sharp)) [canvas.width, canvas.height] = [Math.round(w * sharp), Math.round(h * sharp)];
      c.setTransform(sharp, 0, 0, sharp, 0, 0);
      c.clearRect(0, 0, w, h);
      c.font = `14px ${FONT}`;
      draw(c, w, h);
    }
    if (ticking) redraw();
  };
  const redraw = () => { queued ||= requestAnimationFrame(frame); };
  new ResizeObserver(redraw).observe(canvas);
  return { canvas, redraw, run(tick) { last = performance.now(); ticking = tick; redraw(); }, stop() { ticking = undefined; } };
}
/** Tells `move` where the pointer is, in CSS pixels, from press to release. `move` returns false for "nothing there": the page can then scroll. */
export function drag(canvas: HTMLCanvasElement, move: (x: number, y: number, first: boolean) => boolean | void) {
  let held = false;
  const at = (e: PointerEvent, first: boolean) => { const b = canvas.getBoundingClientRect(); return move(e.clientX - b.left, e.clientY - b.top, first); };
  canvas.style.touchAction = "pan-y";
  canvas.style.cursor = "pointer";
  canvas.addEventListener("pointerdown", (e) => { if (at(e, true) !== false) { held = true; canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener("pointermove", (e) => { if (held) at(e, false); });
  for (const type of ["pointerup", "pointercancel"] as const) canvas.addEventListener(type, () => { held = false; });
}

// ---- Controls ------------------------------------------------------------------------------------

export const row = (box: HTMLElement) => box.appendChild(el("div", { className: "controls" }));
/** A labelled slider. `say` turns the number into words. Returns a way to set it from elsewhere (which does not call `change`). */
export function slider(box: HTMLElement, name: string, range: { min: number; max: number; step?: number; value: number }, say: (v: number) => string, change: (v: number) => void) {
  const input = el("input", { type: "range", min: String(range.min), max: String(range.max), step: String(range.step ?? 1), value: String(range.value) });
  const out = el("output");
  const show = (v: number) => { input.value = String(v); out.textContent = say(v); input.setAttribute("aria-valuetext", say(v)); };
  input.oninput = () => { show(+input.value); change(+input.value); };
  show(range.value);
  box.append(el("label", { className: "slider" }, el("span", { textContent: name }), input, out));
  return { input, set: show };
}
/** One choice out of several. Returns a way to set it from elsewhere (which does not call `pick`; -1 for none). */
export function choice(box: HTMLElement, name: string, options: string[], start: number, pick: (i: number) => void) {
  const group = el("div", { className: "choice" });
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", name);
  const set = (i: number) => [...group.children].forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
  group.append(...options.map((textContent, i) => el("button", { textContent, onclick: () => { set(i); pick(i); } })));
  set(start);
  box.append(el("span", { className: "choice-name", textContent: name }), group);
  return { set };
}
export const button = (box: HTMLElement, textContent: string, onclick: () => void) => box.appendChild(el("button", { textContent, onclick }));
/** The line under the drawing that says in words what it shows now. Read aloud politely by screen readers. */
export function readout(box: HTMLElement) {
  const p = box.appendChild(el("p", { className: "readout" }));
  p.setAttribute("aria-live", "polite");
  return (text: string) => { if (p.textContent !== text) p.textContent = text; };
}

// ---- Sound ---------------------------------------------------------------------------------------

/** Overtones as [times the pitch, loudness]. The first is normally [1, 1]. */
export type Partials = [times: number, level: number][];
/** A plain, slightly plucked colour for pieces that are not about the sound itself. */
export const PLAIN: Partials = [1, 2, 3, 4, 5, 6].map((n) => [n, 0.55 ** (n - 1)]);

let context: AudioContext | undefined, master: GainNode;
let room: GainNode | undefined; // everything sounding now; fading the room cannot disturb the notes' own fades, which would click
const quiet = () => new URLSearchParams(location.search).has("mute");
/** The shared sound card, made on the first click. Everything goes through `out`; ?mute in the address silences it for tests. */
export function audio() {
  if (!context) {
    context = new AudioContext();
    master = new GainNode(context, { gain: quiet() ? 0 : 0.5 });
    master.connect(new DynamicsCompressorNode(context, { threshold: -18 })).connect(context.destination);
  }
  void context.resume();
  return { context, out: master, now: context.currentTime };
}
export function hush(fade = 0.05) {
  if (!context || !room) return;
  const old = room;
  room = undefined;
  old.gain.setTargetAtTime(0, context.currentTime, fade);
  setTimeout(() => old.disconnect(), fade * 10000);
}
function inRoom() {
  const { context, out, now } = audio();
  if (!room) (room = new GainNode(context, { gain: 1 })).connect(out);
  return { context, out: room, now };
}
/** Sounds these pitches (in hertz) together, each built from exactly these overtones, after silencing whatever rang before. */
export function sound(pitches: number[], { partials = PLAIN, seconds = 1.8, at = 0, keep = false }: { partials?: Partials; seconds?: number; /** Seconds from now. */ at?: number; /** Let earlier sounds ring on. */ keep?: boolean } = {}) {
  if (!keep) hush();
  const { context, out, now } = inRoom();
  const start = now + 0.01 + at, total = partials.reduce((s, [, level]) => s + level, 0) * Math.sqrt(pitches.length);
  for (const pitch of pitches) {
    const g = new GainNode(context, { gain: 0 });
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(0.6 / total, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    g.connect(out);
    for (const [times, level] of partials) {
      if (pitch * times > context.sampleRate / 2.2) continue;
      const o = new OscillatorNode(context, { frequency: pitch * times });
      o.connect(new GainNode(context, { gain: level })).connect(g);
      o.start(start);
      o.stop(start + seconds + 0.05);
    }
  }
}
/** A short tick for rhythms: "high" for a played beat, "low" for the pulse. */
export function tick(kind: "high" | "low", at = 0) {
  const { context, out, now } = inRoom(), start = now + 0.005 + at, g = new GainNode(context, { gain: 0 });
  g.gain.setValueAtTime(kind === "high" ? 0.55 : 0.12, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + (kind === "high" ? 0.12 : 0.05));
  const o = new OscillatorNode(context, { type: "triangle", frequency: kind === "high" ? 880 : 440 });
  o.connect(g).connect(out);
  o.start(start);
  o.stop(start + 0.15);
}
/** For tests: how loud the output is set, 0 before anything was played. */
export const level = () => (context ? master.gain.value : 0);
