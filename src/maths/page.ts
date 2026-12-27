// Lays out the pieces that are about sound, instruments and rhythm. The flat chord maps sit beside their solid shapes, on shapes.html.

import { el, level, readColours, type Piece } from "./kit.ts";
import { lay, pieces as mounted, redraw } from "./place.ts";
import { canons } from "./canons.ts";
import { carpenter } from "./carpenter.ts";
import { keyboards } from "./keyboards.ts";
import { neck } from "./neck.ts";
import { necklaces } from "./necklaces.ts";
import { pluck } from "./pluck.ts";
import { roughness } from "./roughness.ts";
import { stacking } from "./stacking.ts";

const SECTIONS: { title: string; intro: string; pieces: Piece[] }[] = [
  { title: "Instruments", intro: "How the guitar and some unusual keyboards lay the notes out, where the frets go, and what plucking does.", pieces: [neck, keyboards, carpenter, pluck] },
  { title: "Why these notes?", intro: "Where clashes come from, and why twelve notes is a good place to stop.", pieces: [roughness, stacking] },
  { title: "Rhythm", intro: "Beats go round and come back, so a rhythm can be drawn as a shape too.", pieces: [necklaces, canons] },
];
const $ = (id: string) => document.getElementById(id)!;
readColours();
for (const { title, intro, pieces } of SECTIONS) {
  const section = el("section", {}, el("h2", { textContent: title }), el("p", { textContent: intro }));
  $("contents").append(el("div", {}, el("h3", { textContent: title }), el("ul", {}, ...pieces.map((p) => el("li", {}, el("a", { href: `#${p.id}`, textContent: p.title }))))));
  $("gallery").append(section);
  for (const p of pieces) lay(p, section);
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { readColours(); redraw(); });
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
// For automated tests.
Object.assign(window, { maths: { mounted, level } });
