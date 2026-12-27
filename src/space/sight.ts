// Where to stand to see a chord. The torus is a solid object: tiles never move on it, only the viewpoint does.

import { tileCentre, type Angles } from "./tonnetz.ts";

export const RING = 1, TUBE = 0.46;
/** How far the torus is turned on its stand, and how high the viewer is above it (negative: below), in radians. */
export interface Stand { ring: number; tilt: number }
export const MAX_TILT = 1.35;

const FAR = 6.2;
/** How squarely a tile must face the viewer: to be left alone, and when moving to it. */
const ENOUGH = 0.3, GOOD = 0.5;

type V3 = [number, number, number];
const point = ([ring, tube]: Angles, h: number): V3 => {
  const s = RING + (TUBE + h) * Math.cos(tube);
  return [s * Math.sin(ring), (TUBE + h) * Math.sin(tube), s * Math.cos(ring)];
};

/** Is there open space between a point and the viewer, or is the torus in the way? */
export function clear(p: V3, eye: V3) {
  const d = eye.map((x, i) => x - p[i]);
  const far = Math.hypot(...d);
  for (let s = 0.08; s < 2.6; s += 0.08) {
    const [x, y, z] = p.map((v, i) => v + (d[i] / far) * s);
    if (Math.hypot(Math.hypot(x, z) - RING, y) < TUBE + 0.01) return false;
  }
  return true;
}

/** 1 when a tile faces the viewer squarely, 0 when it is edge-on, turned away or hidden. */
export function facing(tile: number, { ring, tilt }: Stand) {
  const [r, t] = tileCentre(tile);
  const p = point([r + ring, t], 0.1), base = point([r + ring, t], 0);
  const eye: V3 = [0, FAR * Math.sin(tilt), FAR * Math.cos(tilt)];
  const d = eye.map((x, i) => x - p[i]);
  const square = d.reduce((a, x, i) => a + x * (p[i] - base[i]), 0) / Math.hypot(...d) / 0.1;
  return square > 0 && clear(p, eye) ? square : 0;
}

/** The nearest place to stand with the tile in plain sight; where the viewer already is, if that will do. */
export function standFor(tile: number, now: Stand): Stand {
  if (facing(tile, now) >= ENOUGH) return now;
  let best = now, least = Infinity;
  for (let i = -30; i < 30; i++) {
    for (let j = -8; j <= 8; j++) {
      const ring = (i * Math.PI) / 30, tilt = (j / 8) * 1.2;
      // Tipping the view is more unsettling than walking round, and looking from above is more natural than from below.
      const cost = Math.abs(ring) + 1.5 * Math.abs(tilt - now.tilt) + 0.4 * Math.max(0, -tilt);
      if (cost < least && facing(tile, { ring: now.ring + ring, tilt }) >= GOOD) { least = cost; best = { ring: now.ring + ring, tilt }; }
    }
  }
  return best;
}

/** The same for several tiles at once: the place that shows most of them, as near as possible. */
export function standForAll(tiles: readonly number[], now: Stand): Stand {
  if (tiles.length === 1) return standFor(tiles[0], now);
  if (tiles.every((t) => facing(t, now) >= ENOUGH)) return now;
  let best = now, most = -Infinity;
  for (let i = -15; i < 15; i++) {
    // From well above or below, never level with it: edge-on, the ring no longer looks like one.
    for (const tilt of [-0.75, -0.55, 0.45, 0.6, 0.75, 0.9, 1.05]) {
      const stand = { ring: now.ring + (i * Math.PI) / 15, tilt };
      const score = tiles.reduce((a, t) => a + Math.min(GOOD, facing(t, stand)), 0) - 0.03 * Math.abs(i / 5) - 0.05 * Math.abs(tilt - now.tilt) - (tilt < 0 ? 0.3 : 0);
      if (score > most) { most = score; best = stand; }
    }
  }
  return best;
}
