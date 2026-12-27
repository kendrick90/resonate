// Lays out the pieces. Each one lives in its own file.

import { readColours, el, hush, level, type Mounted, type Piece } from "./kit.ts";
import { canons } from "./canons.ts";
import { carpenter } from "./carpenter.ts";
import { dials } from "./dials.ts";
import { fokker } from "./fokker.ts";
import { honeycomb } from "./honeycomb.ts";
import { keyboards } from "./keyboards.ts";
import { neck } from "./neck.ts";
import { necklaces } from "./necklaces.ts";
import { nets } from "./nets.ts";
import { pluck } from "./pluck.ts";
import { polygons } from "./polygons.ts";
import { roughness } from "./roughness.ts";
import { skips } from "./skips.ts";
import { stacking } from "./stacking.ts";

const SECTIONS: { title: string; intro: string; pieces: Piece[] }[] = [
  { title: "Flat maps", intro: "Nothing hides behind anything on a flat map. These tile the whole page, starting with one you already hold in your hands.", pieces: [neck, honeycomb, skips, nets, keyboards] },
  { title: "Why these notes?", intro: "Where clashes come from, why twelve notes is a good place to stop, and how the frets get their places.", pieces: [roughness, pluck, stacking, fokker, carpenter] },
  { title: "Patterns in a circle", intro: "Notes and beats both go round and come back, so the same maths describes scales, chords and rhythms.", pieces: [polygons, dials, necklaces, canons] },
];
const $ = (id: string) => document.getElementById(id)!;
readColours();

const mounted = new Map<HTMLElement, Mounted>();
let active: Mounted | undefined;
for (const { title, intro, pieces } of SECTIONS) {
  const list = el("ul"), section = el("section", {}, el("h2", { textContent: title }), el("p", { textContent: intro }));
  $("contents").append(el("div", {}, el("h3", { textContent: title }), list));
  $("gallery").append(section);
  for (const p of pieces) place(p, section, list);
}
function place(p: Piece, section: HTMLElement, list: HTMLElement) {
  const box = el("div", { className: "play" }), line = (lead: string, rest: string) => el("p", {}, el("b", { textContent: lead }), " " + rest);
  const heading = el("h3", { textContent: p.title, id: `${p.id}-title` });
  const links = p.links.flatMap(([textContent, href], i) => [i ? ", " : " ", el("a", { textContent, href, target: "_blank", rel: "noopener" })]);
  const root = el("article", { id: p.id }, box, el("div", { className: "words" }, heading, el("p", { textContent: p.see }), line("Try this.", p.tryThis), line("What it explains.", p.why), line("Where it stops.", p.limits), el("p", { className: "who" }, p.who, ...links, ".")));
  root.setAttribute("aria-labelledby", heading.id);
  section.append(root);
  list.append(el("li", {}, el("a", { href: `#${p.id}`, textContent: p.title })));
  const m = p.mount(box);
  mounted.set(root, m);
  m.redraw();
  // Starting one piece stops the others, so two never sound at once.
  root.addEventListener("pointerdown", () => others(m), true);
  root.addEventListener("keydown", () => others(m), true);
}
function others(m: Mounted) {
  if (active !== m) { active?.stop?.(); hush(); }
  active = m;
}
const watcher = new IntersectionObserver((seen) => { for (const s of seen) if (!s.isIntersecting) mounted.get(s.target as HTMLElement)!.stop?.(); });
for (const root of mounted.keys()) watcher.observe(root);
document.addEventListener("visibilitychange", () => { if (document.hidden) mounted.forEach((m) => m.stop?.()); });
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { readColours(); mounted.forEach((m) => m.redraw()); });
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
// For automated tests.
Object.assign(window, { maths: { mounted, level } });
