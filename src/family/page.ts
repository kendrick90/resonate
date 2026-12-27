// Builds the gallery and runs the shared chord player.

import { longName, mod } from "./geometry.ts";
import { FAMILIES, FIGURES, type Figure, type Step } from "./figures.ts";
import { level, play, setSound, voicing } from "./sound.ts";
import { Stage, readColours } from "./stage.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

const step = (k: number, minor = false): Step => ({ k, minor });
const C = step(0), Dm = step(2, true), F = step(-1), G = step(1), Am = step(3, true);
const PROGRESSIONS: { name: string; chords: Step[] }[] = [
  { name: "Pop: C Am F G", chords: [C, Am, F, G] },
  { name: "Round the fifths: C Am Dm G", chords: [C, Am, Dm, G] },
  { name: "By thirds: C E Ab", chords: [C, step(4), step(-4)] },
];
const PACE = 1500;
const stepName = (c: Step) => longName({ root: mod(c.k * 7, 12), kind: c.minor ? "min" : "maj" });
const short = (c: Step) => stepName(c).replace(" major", "maj").replace(" minor", "m");

readColours();
const recolour = () => { readColours(); exhibits.forEach((x) => x.redraw()); };
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", recolour);

/** One figure on the page: its drawing, its words and where the marker is. */
class Exhibit {
  readonly root: HTMLElement;
  visible = false;
  private figure: Figure;
  private stage: Stage;
  private mode = 0;
  private state: unknown;
  private name = el("b");
  private say = el("span");
  private moves = el("div", { className: "moves" });
  private modeButtons: HTMLButtonElement[] = [];

  constructor(figure: Figure) {
    this.figure = figure;
    this.state = figure.start;
    const canvas = el("canvas", { tabIndex: 0 });
    canvas.setAttribute("role", "application");
    const flat = figure.model(0).flat;
    canvas.setAttribute("aria-label", `${figure.title}, drawn. ${flat ? "Plus and minus zoom" : "Arrow keys turn it, plus and minus zoom, 0 resets the view"}. The buttons that follow move the chord.`);
    this.stage = new Stage(canvas);
    const wrap = el("div", { className: "stage" }, canvas);
    if (figure.modes) {
      this.modeButtons = figure.modes.map((label, i) => el("button", { textContent: label, onclick: () => this.setMode(i) }));
      const group = el("div", { className: "modes" }, ...this.modeButtons);
      group.setAttribute("role", "group");
      group.setAttribute("aria-label", "View");
      wrap.prepend(group);
    }
    const line = (lead: string, rest: string) => el("p", {}, el("b", { textContent: lead }), " " + rest);
    const links = figure.links.flatMap(([name, href], i) => [i ? ", " : " ", el("a", { href, textContent: name, ...(href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {}) })]);
    const heading = el("h3", { textContent: figure.title, id: `${figure.id}-title` });
    this.root = el("article", { id: figure.id }, wrap, el("div", { className: "words" },
      heading,
      line("A point is", figure.point), line("A step is", figure.step), line("Why this shape?", figure.shape),
      el("p", { className: "now-here" }, this.name, this.say),
      this.moves, line("Try this.", figure.tryThis),
      el("p", { className: "who" }, figure.who, ...links, ".")));
    this.root.setAttribute("aria-labelledby", heading.id);
    this.stage.onpick = (id) => { const to = figure.pick(id, this.state, this.mode); if (to !== undefined) this.go(to); };
    this.stage.show(figure.model(0));
    this.settle(this.figure.tryThis && "Tap a dot, or use the buttons below, to move from here.");
  }

  setVisible(on: boolean) { this.visible = on; this.stage.setVisible(on); }
  redraw() { this.stage.wake(); }
  get title() { return this.figure.title; }
  get still() { return this.stage.still; }

  private setMode(mode: number) {
    this.mode = mode;
    this.stage.show(this.figure.model(mode));
    // An augmented chord, say, may exist in one view only.
    if (!this.figure.model(mode).dots.some((d) => this.figure.place(this.state, mode).lit.includes(d.id))) this.state = this.figure.start;
    this.settle(this.say.textContent!);
  }

  /** Someone moved the chord in this figure by hand. */
  private go(to: unknown) {
    stop();
    this.travel(to);
    const place = this.figure.place(to, this.mode);
    play(place.exact ?? voicing(place.tones));
    $("spoken").textContent = `${place.name}. ${this.say.textContent}`;
  }

  /** The shared player reached this chord. Returns what it sounds like here. */
  chord(c: Step, travel = true): number[] | null {
    const to = this.figure.chord(c, this.state, this.mode);
    if (typeof to === "string" && !this.isId(to)) {
      this.name.textContent = stepName(c);
      this.say.textContent = to;
      this.stage.light({ lit: [], paths: [] });
      return null;
    }
    this.travel(to, travel);
    const place = this.figure.place(to, this.mode);
    return place.exact ?? voicing(place.tones);
  }
  /** Some figures use a dot's name as their state; anything longer is a sentence about why the chord is missing. */
  private isId(s: string) { return !s.includes(" "); }

  private travel(to: unknown, animate = true) {
    const { figure, mode } = this, from = this.state, way = figure.way(from, to, mode);
    this.state = to;
    this.settle(way.say, animate, from, way.path);
  }

  private settle(say: string, animate = false, from: unknown = this.state, path?: import("./stage.ts").Path) {
    const { figure, mode, state } = this, place = figure.place(state, mode), at = new Map(figure.model(mode).dots.map((d) => [d.id, d.at]));
    let paths: import("./stage.ts").Path[] = [];
    if (place.join) {
      // Notes in both chords stay; each of the others slides from a note that leaves.
      const was = figure.place(from, mode), before = [...(was.join ?? [])], after = place.join;
      const leaving = before.filter((id) => !after.includes(id));
      paths = after.map((id) => { const start = before.includes(id) ? id : leaving.shift() ?? before[0] ?? id; return [at.get(start) ?? at.get(id)!, at.get(id)!]; });
    } else paths = [path?.length ? path : [at.get(place.lit[0])!]];
    this.stage.light({ lit: place.lit, paths, skin: place.skin }, animate);
    this.name.textContent = place.name;
    this.say.textContent = say;
    this.modeButtons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === mode)));
    this.offer();
  }

  /** The moves from here, as real buttons. Existing buttons are reused so keyboard focus stays put. */
  private offer() {
    const moves = this.figure.moves(this.state, this.mode), box = this.moves;
    if (!box.firstChild) box.append(el("p", { textContent: "Move from here:" }));
    while (box.children.length - 1 > moves.length) box.lastChild!.remove();
    moves.forEach(({ label, to }, i) => {
      const button = (box.children[i + 1] ?? box.appendChild(el("button"))) as HTMLButtonElement;
      button.textContent = label;
      button.onclick = () => this.go(to);
    });
  }
}

const exhibits = FIGURES.map((f) => new Exhibit(f));
const byId = new Map(FIGURES.map((f, i) => [f.id, exhibits[i]]));
for (const family of FAMILIES) {
  $("contents").append(el("div", {}, el("h3", { textContent: family.title }), el("ul", {}, ...family.figures.map((f) => el("li", {}, el("a", { href: `#${f.id}`, textContent: f.title }))))));
  $("gallery").append(el("section", { className: "family" }, el("h2", { textContent: family.title }), el("p", { textContent: family.intro }), ...family.figures.map((f) => byId.get(f.id)!.root)));
}
// Only figures on or near the screen are drawn at all.
const watcher = new IntersectionObserver((seen) => {
  for (const s of seen) {
    const x = exhibits.find((e) => e.root === s.target.closest("article"))!;
    x.setVisible(s.isIntersecting);
    if (s.isIntersecting && at >= 0) x.chord(song.chords[at], false);
  }
}, { rootMargin: "120px" });
exhibits.forEach((x) => watcher.observe(x.root.querySelector(".stage")!));
document.addEventListener("visibilitychange", () => { if (!document.hidden) exhibits.forEach((x) => x.visible && x.setVisible(true)); });

// ---- The shared player ---------------------------------------------------------------------------

let song = PROGRESSIONS[0];
let at = -1;
let timer = 0;

/** What you hear belongs to the figure nearest the middle of the screen. */
function centre() {
  const middle = innerHeight / 2;
  const far = (x: Exhibit) => { const b = x.root.getBoundingClientRect(); return b.top > middle ? b.top - middle : b.bottom < middle ? middle - b.bottom : 0; };
  return exhibits.reduce((a, b) => (far(b) < far(a) ? b : a));
}
function sound(i: number) {
  at = i;
  const c = song.chords[i], heard = centre();
  let pitches: number[] | null = null;
  for (const x of exhibits) if (x.visible) { const p = x.chord(c); if (x === heard) pitches = p; }
  const root = c.k * 7;
  play(pitches ?? voicing([root, root + 7, root + (c.minor ? 3 : 4)]), PACE / 1000);
  $("hearing").textContent = pitches ? `As heard in: ${heard.title}` : "";
  chips();
}
function chips() { [...$("chords").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === at))); }
function stop() { clearInterval(timer); timer = 0; at = -1; $("play").textContent = "Play the chords"; $("hearing").textContent = ""; chips(); }
function choose(i: number) {
  stop();
  song = PROGRESSIONS[i];
  $("chords").replaceChildren(...song.chords.map((c, j) => el("button", { textContent: short(c), ariaLabel: stepName(c), onclick: () => { stop(); sound(j); } })));
  chips();
  table();
}
$("play").onclick = () => {
  if (timer) return stop();
  sound(0);
  timer = window.setInterval(() => sound((at + 1) % song.chords.length), PACE);
  $("play").textContent = "Stop";
};
$("sound").onclick = () => { const on = $("sound").getAttribute("aria-pressed") !== "true"; $("sound").setAttribute("aria-pressed", String(on)); $("sound").textContent = on ? "Sound" : "Sound off"; setSound(on); };
$("progression").append(...PROGRESSIONS.map((p, i) => el("option", { value: String(i), textContent: p.name })));
$("progression").onchange = (e) => choose(+(e.target as HTMLSelectElement).value);

// ---- Comparing the distances ----------------------------------------------------------------------

function table() {
  const pairs = song.chords.map((c, i) => [c, song.chords[(i + 1) % song.chords.length]] as const);
  const rows = FIGURES.filter((f) => f.unit).map((f) => {
    let state: unknown = f.start;
    const counts = pairs.map(([a, b]) => {
      const p = f.chord(a, state, 0), q = f.chord(b, typeof p === "string" && p.includes(" ") ? f.start : p, 0);
      state = q;
      if ([p, q].some((x) => typeof x === "string" && x.includes(" "))) return null;
      return f.way(p, q, 0).count!;
    });
    const real = counts.filter((n) => n !== null), least = Math.min(...real), all = real.every((n) => n === least);
    return el("tr", {}, el("th", { scope: "row" }, el("a", { href: `#${f.id}`, textContent: f.title })), ...counts.map((n) => el("td", { textContent: n === null ? "not there" : String(n), className: n === least && !all ? "least" : "" })), el("td", { textContent: f.unit! }));
  });
  const head = el("tr", {}, el("th", { scope: "col", textContent: "Figure" }), ...pairs.map(([a, b]) => el("th", { scope: "col", textContent: `${short(a)} → ${short(b)}` })), el("th", { scope: "col", textContent: "Counted in" }));
  document.querySelector("#compare table")!.replaceChildren(el("thead", {}, head), el("tbody", {}, ...rows));
}
choose(0);

// The gallery is built by this script, so a link straight to a figure has to be followed again.
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
// For automated tests.
Object.assign(window, { gallery: { exhibits, level, recolour } });
