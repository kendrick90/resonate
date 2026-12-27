// Every step turns major into minor or back and keeps exactly one note. The map comes from a single triangle with mirrors for sides.

import { longName, named, shortName, type Pair } from "../family/geometry.ts";
import { byDistance, inTurn, line, list, shape, tag, voice, type Glow } from "./honeycomb.ts";
import { COLOUR, NOTE, button, choice, drag, mod, noteColour, readout, row, sheet, sound, type Piece } from "./kit.ts";

export interface Chord { root: number; minor: boolean }
const full = (x: Chord) => named(x.root, x.minor ? "min" : "maj");
export const nameOf = (x: Chord) => shortName(full(x));
export const notesOf = (x: Chord) => full(x).notes;
export const shared = (x: Chord, y: Chord) => notesOf(x).filter((n) => notesOf(y).includes(n));

/** The three steps: how far the root moves from a major chord, and from a minor one. Major always turns to minor and back. */
export const STEPS = { R: [5, 7], T: [1, -1], F: [7, 5] };
export type Step = keyof typeof STEPS;
export const ALL: Step[] = ["R", "T", "F"];
export const go = ({ root, minor }: Chord, s: Step): Chord => ({ root: mod(root + STEPS[s][+minor], 12), minor: !minor });
/** Every chord that can be reached from this one. */
export function reachable(from: Chord) {
  const found = new Map([[nameOf(from), from]]);
  for (const x of found.values()) for (const s of ALL) { const y = go(x, s); if (!found.has(nameOf(y))) found.set(nameOf(y), y); }
  return [...found.values()];
}

// ---- The tiling ----------------------------------------------------------------------------------------

export interface Spot { at: Pair; chord: Chord; next: Record<Step, string> }
const reflect = ([x, y]: Pair, [ax, ay]: Pair, [bx, by]: Pair): Pair => {
  const [dx, dy] = [bx - ax, by - ay], t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
  return [2 * (ax + t * dx) - x, 2 * (ay + t * dy) - y];
};
const keyOf = ([x, y]: Pair) => `${Math.round(x * 50)},${Math.round(y * 50)}`;
/**
 * A triangle with corners of 30, 60 and 90 degrees whose sides are mirrors, one for each kind of step. A chord sits at the
 * middle of its inner circle, so it is equally far from every mirror; its reflections are its neighbours. One step is 1 long.
 */
export function tiling(start: Chord, reach: number) {
  const across = 2 / (Math.sqrt(3) - 1), rf: Pair = [0, 0], tf: Pair = [(across * Math.sqrt(3)) / 2, 0], rt: Pair = [tf[0], across / 2];
  const centre: Pair = [tf[0] - 0.5, 0.5], side: Record<Step, [number, number]> = { R: [0, 2], T: [1, 2], F: [0, 1] };
  const spots = new Map<string, Spot>(), queue = [{ at: centre, chord: start, corners: [rf, tf, rt] }];
  spots.set(keyOf(centre), { at: centre, chord: start, next: {} as Spot["next"] });
  for (const { at, chord, corners } of queue) for (const s of ALL) {
    const [a, b] = side[s].map((i) => corners[i]), to = reflect(at, a, b), key = keyOf(to);
    spots.get(keyOf(at))!.next[s] = key;
    if (spots.has(key) || Math.hypot(...to) > reach) continue;
    spots.set(key, { at: to, chord: go(chord, s), next: {} as Spot["next"] });
    queue.push({ at: to, chord: go(chord, s), corners: corners.map((p) => reflect(p, a, b)) });
  }
  return spots;
}
/** The tile next to a spot, walked round by taking two kinds of step in turn. Empty if it runs off the piece that was worked out. */
export function round(spots: Map<string, Spot>, from: Spot, steps: [Step, Step]) {
  const out = [from];
  for (let i = 0; ; i++) {
    const next = spots.get(out[i].next[steps[i % 2]]);
    if (!next) return [];
    if (next === from) return out;
    out.push(next);
  }
}
export const TILES: { name: string; steps: [Step, Step] }[] = [{ name: "square", steps: ["T", "F"] }, { name: "hexagon", steps: ["R", "T"] }, { name: "12-sided tile", steps: ["R", "F"] }];

export const skips: Piece = {
  id: "skips",
  title: "Chords that share just one note",
  see: "Every corner is a chord. Each line joins a major chord to a minor one that has exactly one note in common with it, and wears that note's colour. The lines fall into squares, hexagons and 12-sided tiles.",
  tryThis: "Play the 12-sided loop and listen for the one note that stays put at every change. Then use the buttons to find your own way: each names the note you keep.",
  why: "Many maps join chords that share two notes, which makes gentle changes. Here two notes move and only one holds on, so the changes are bolder but still connected. Each chord has just three such neighbours, one for each of its notes, and every tile is a loop that brings you home.",
  limits: "This map is very new, and we have not found any published criticism of it yet. The steps also split the 24 chords into two separate maps of 12, so C major and G major, close friends in most songs, are not even on the same one.",
  who: "Jeffrey Boland and Lane Hughston drew this in a 2025 preprint, which means other experts may not have checked it yet. They credit Konstanze Rietsch (2024) with the matching tiling and Johannes Kepler (1619) with the pattern of shapes.",
  links: [["Boland and Hughston 2025", "https://arxiv.org/abs/2505.08752"], ["Rietsch 2024", "https://arxiv.org/abs/2401.15692"]],
  mount(box) {
    const maps = [0, 7].map((root) => [...tiling({ root, minor: false }, 9).values()]);
    const lookup = maps.map((spots) => new Map(spots.map((s) => [keyOf(s.at), s])));
    // Each tile once, found by walking round it from every one of its corners.
    const tiles = maps.map((spots, m) => new Map(spots.flatMap((s) => TILES.map((t) => round(lookup[m], s, t.steps))).filter((t) => t.length).map((t) => [t.map((s) => keyOf(s.at)).sort().join(" "), t])));
    let map = 0, chosen = maps[0][0], loop: Spot[] = [], stopTurn = () => {};
    let scale = 80, middleX = 0, middleY = 0;
    const small = innerWidth < 720;
    const xy = (s: Spot): Pair => [middleX + s.at[0] * scale, middleY - s.at[1] * scale];
    const onSheet = ([x, y]: Pair, edge: number) => x > edge && x < 2 * middleX - edge && y > edge && y < 2 * middleY - edge;
    const beside = () => ALL.map((s) => lookup[map].get(chosen.next[s])!);

    const board = sheet(box, "A pattern of squares, hexagons and 12-sided tiles with a chord at every corner", small ? 1.2 : 0.88, (c, w, h) => {
      scale = w / (small ? 6.75 : 9.2);
      [middleX, middleY] = [w / 2, h / 2];
      const near = beside(), names = near.map((s) => nameOf(s.chord)), own = nameOf(chosen.chord), seen = maps[map].filter((s) => onSheet(xy(s), -scale));
      const tint = COLOUR.dark ? [0.13, 0.06, 0] : [0.09, 0.045, 0], tone = (a: number) => (COLOUR.dark ? `rgb(255 255 255 / ${a})` : `rgb(0 0 0 / ${a})`);
      for (const t of tiles[map].values()) shape(c, t.map(xy), tone(tint[[4, 6, 12].indexOf(t.length)]));
      if (loop.length) shape(c, loop.map(xy), noteColour(loop[0].chord.root, 0.22));
      for (const s of seen) if (!s.chord.minor) for (const step of ALL) {
        const to = lookup[map].get(s.next[step]);
        if (to) line(c, xy(s), xy(to), noteColour(shared(s.chord, to.chord)[0], s === chosen || to === chosen ? 1 : 0.5), s === chosen || to === chosen ? 6 : 2.5);
      }
      for (const s of seen) if (onSheet(xy(s), 12) && onSheet([xy(s)[0], middleY], 25)) {
        const name = nameOf(s.chord), glow: Glow = s === chosen ? 3 : (loop.length ? loop : near).includes(s) ? 2 : name === own || names.includes(name) ? 1 : 0;
        tag(c, ...xy(s), name, s.chord.root, glow);
      }
    });
    drag(board.canvas, (x, y, first) => { if (!first) return; stop(); choose(byDistance(maps[map], xy, [x, y])); });

    const steps = row(box);
    const buttons = ALL.map((_, i) => button(steps, "", () => { stop(); choose(beside()[i]); }));
    const loops = row(box);
    for (const t of TILES) button(loops, `Play the ${t.name}`, () => {
      stop();
      // Of all the copies of this chord, start from the one whose tile fits the drawing best.
      const outside = (way: Spot[]) => way.filter((s) => !onSheet(xy(s), 26)).length || (way[0] === chosen ? -1 : 0);
      const way = loop = maps[map].filter((s) => nameOf(s.chord) === nameOf(chosen.chord)).map((s) => round(lookup[map], s, t.steps)).filter((w) => w.length).sort((v, w) => outside(v) - outside(w))[0];
      stopTurn = inTurn(way.length + 1, 0.8, (i) => {
        choose(way[i % way.length], false);
        says(`Round the ${t.name}: ${way.map((s) => nameOf(s.chord)).join(", ")}, and back to ${nameOf(way[0].chord)}. Now ${nameOf(chosen.chord)}${i ? `, keeping ${NOTE[shared(way[i - 1].chord, chosen.chord)[0]]}` : ""}.`);
      }, () => { loop = []; board.redraw(); });
    });
    const setMap = choice(row(box), "Map", ["The 12 chords with C major", "The 12 with G major"], 0, (i) => {
      stop();
      // Both maps are the same picture seven semitones apart, so stay at the same place on it.
      chosen = maps[i][maps[map].indexOf(chosen)];
      map = i;
      choose(chosen);
    });
    const says = readout(box);

    function choose(s: Spot, tell = true, aloud = true) {
      // Too near the edge to show all three neighbours: carry on from the copy nearest the middle. It is the same chord with the same neighbours.
      chosen = middleX && !loop.length && !onSheet(xy(s), scale) ? byDistance(maps[map].filter((t) => nameOf(t.chord) === nameOf(s.chord)), xy, [middleX, middleY]) : s;
      const keeps = beside().map((t) => ({ note: NOTE[shared(chosen.chord, t.chord)[0]], to: t.chord }));
      buttons.forEach((b, i) => { b.textContent = `Keep ${keeps[i].note}: ${nameOf(keeps[i].to)}`; });
      if (tell) says(`${longName(full(chosen.chord))} is ${list(notesOf(chosen.chord).map((n) => NOTE[n]))}. ${list(keeps.map((k) => `Keep ${k.note} and go to ${longName(full(k.to))}`)).replaceAll(", Keep", ", keep").replace("and Keep", "or keep")}.`);
      if (aloud) sound(voice(notesOf(chosen.chord), chosen.chord.root));
      board.redraw();
    }
    function stop() { stopTurn(); loop = []; board.redraw(); }
    choose(chosen, true, false);
    return {
      redraw: board.redraw, stop,
      chord(root, minor) {
        stop();
        const wanted = (s: Spot) => s.chord.root === root && s.chord.minor === minor, from = xy(chosen);
        setMap.set((map = maps.findIndex((spots) => spots.some(wanted))));
        choose(byDistance(maps[map].filter(wanted), xy, from), true, false);
      },
    };
  },
};
