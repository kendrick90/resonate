// Puts a piece on a page: its drawing, its words, and the rule that only one piece sounds at a time.

import { el, hush, type Mounted, type Piece } from "./kit.ts";

const mounted = new Map<HTMLElement, Mounted>(), seen = new Set<Mounted>();
let active: Mounted | undefined, song: { root: number; minor: boolean } | undefined;

/** Adds a piece at the end of `parent`. `lead` says how it belongs to what stands above it. `touched` runs whenever someone uses it. */
export function lay(p: Piece, parent: HTMLElement, { lead = "", bold = "Laid flat.", touched = () => {} } = {}) {
  const box = el("div", { className: "play" }), line = (start: string, rest: string) => el("p", {}, el("b", { textContent: start }), " " + rest);
  const heading = el("h3", { textContent: p.title, id: `${p.id}-title` });
  const links = p.links.flatMap(([textContent, href], i) => [i ? ", " : " ", el("a", { textContent, href, ...(href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {}) })]);
  const root = el("article", { id: p.id }, box, el("div", { className: "words" }, heading, ...(lead ? [line(bold, lead)] : []), el("p", { textContent: p.see }), line("Try this.", p.tryThis), line("What it explains.", p.why), line("Where it stops.", p.limits), el("p", { className: "who" }, p.who, ...links, ".")));
  root.setAttribute("aria-labelledby", heading.id);
  parent.append(root);
  const m = p.mount(box);
  mounted.set(root, m);
  m.redraw();
  const use = () => { touched(); if (active !== m) quieten(); active = m; };
  root.addEventListener("pointerdown", use, true);
  root.addEventListener("keydown", use, true);
  watcher.observe(root);
}
/** Stops whatever piece is moving or sounding. */
export function quieten() { active?.stop?.(); hush(); active = undefined; }
/** The page's own song reached this chord, or ended. Pieces on screen show it without making a sound. */
export function follow(root?: number, minor = false) {
  song = root === undefined ? undefined : { root, minor };
  if (song) for (const m of seen) m.chord?.(song.root, song.minor);
}
export const redraw = () => mounted.forEach((m) => m.redraw());

const watcher = new IntersectionObserver((changes) => {
  for (const { target, isIntersecting } of changes) {
    const m = mounted.get(target as HTMLElement)!;
    if (isIntersecting) { seen.add(m); if (song) m.chord?.(song.root, song.minor); } else { seen.delete(m); m.stop?.(); }
  }
});
document.addEventListener("visibilitychange", () => { if (document.hidden) mounted.forEach((m) => m.stop?.()); });
/** For automated tests. */
export const pieces = mounted;
