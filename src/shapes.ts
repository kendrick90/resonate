import { QUALITIES, UNKNOWN, chordQuality, chordRoot } from "./analysis.ts";

/** Fret per string, low E first. -1 = don't play. */
export type Shape = number[];

const OPEN: Record<string, Shape> = {
  "0maj": [-1, 3, 2, 0, 1, 0], "0maj7": [-1, 3, 2, 0, 0, 0], "07": [-1, 3, 2, 3, 1, 0], "0sus2": [-1, 3, 0, 0, 1, 3],
  "2maj": [-1, -1, 0, 2, 3, 2], "2min": [-1, -1, 0, 2, 3, 1], "27": [-1, -1, 0, 2, 1, 2], "2min7": [-1, -1, 0, 2, 1, 1],
  "2maj7": [-1, -1, 0, 2, 2, 2], "2sus2": [-1, -1, 0, 2, 3, 0], "2sus4": [-1, -1, 0, 2, 3, 3],
  "5maj7": [-1, -1, 3, 2, 1, 0], "7maj": [3, 2, 0, 0, 0, 3], "77": [3, 2, 0, 0, 0, 1], "7maj7": [3, 2, 0, 0, 0, 2],
  "7maj6": [3, 2, 0, 0, 0, 0], "117": [-1, 2, 1, 2, 0, 2],
};
/** Shapes that slide up the neck, written with the root on an open string. */
const ON_E: Record<string, Shape> = {
  maj: [0, 2, 2, 1, 0, 0], min: [0, 2, 2, 0, 0, 0], "7": [0, 2, 0, 1, 0, 0], min7: [0, 2, 0, 0, 0, 0],
  maj7: [0, 2, 1, 1, 0, 0], sus4: [0, 2, 2, 2, 0, 0],
};
const ON_A: Record<string, Shape> = {
  maj: [-1, 0, 2, 2, 2, 0], min: [-1, 0, 2, 2, 1, 0], "7": [-1, 0, 2, 0, 2, 0], min7: [-1, 0, 2, 0, 1, 0],
  maj7: [-1, 0, 2, 1, 2, 0], sus2: [-1, 0, 2, 2, 0, 0], sus4: [-1, 0, 2, 2, 3, 0], maj6: [-1, 0, 2, 2, 2, 2],
  min6: [-1, 0, 2, 2, 1, 2], minmaj7: [-1, 0, 2, 1, 1, 0], dim: [-1, 0, 1, 2, 1, -1], dim7: [-1, 0, 1, 2, 1, 2],
  hdim7: [-1, 0, 1, 0, 1, -1], aug: [-1, 0, 3, 2, 2, 1],
};

export function shapeFor(chord: number): Shape | null {
  if (chord >= UNKNOWN) return null;
  const root = chordRoot(chord);
  const q = QUALITIES[chordQuality(chord)];
  if (OPEN[root + q]) return OPEN[root + q];
  const options: [number, Shape | undefined][] = [[(root + 8) % 12, ON_E[q]], [(root + 3) % 12, ON_A[q]]];
  const [fret, shape] = options.filter((o) => o[1]).sort((a, b) => a[0] - b[0])[0];
  return shape!.map((f) => (f < 0 ? -1 : f + fret));
}

export function diagram(shape: Shape | null, label = "") {
  if (!shape) return "";
  const used = shape.filter((f) => f > 0);
  const top = Math.max(...used, 0) <= 4 ? 1 : Math.min(...used);
  const x = (s: number) => 16 + s * 13;
  const y = (f: number) => 20 + f * 16;
  let g = "";
  for (let s = 0; s < 6; s++) g += `<path d="M${x(s)} ${y(0)}V${y(4)}"/>`;
  for (let f = 0; f <= 4; f++) g += `<path d="M${x(0)} ${y(f)}H${x(5)}"${f === 0 && top === 1 ? ' stroke-width="3"' : ""}/>`;
  const marks = shape.map((f, s) =>
    f > 0 ? `<circle cx="${x(s)}" cy="${y(f - top) + 8}" r="5"/>` : `<text x="${x(s)}" y="13" text-anchor="middle">${f < 0 ? "×" : "○"}</text>`).join("");
  const pos = top > 1 ? `<text x="9" y="${y(0) + 12}" text-anchor="end">${top}</text>` : "";
  return `<svg class="diagram" viewBox="-6 0 98 88" role="img" aria-label="Guitar shape ${label}"><g fill="none" stroke="currentColor" opacity=".55">${g}</g><g fill="currentColor">${marks}${pos}</g></svg>`;
}
