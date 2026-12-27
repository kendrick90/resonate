import assert from "node:assert/strict";
import { test } from "node:test";
import { NOTES, QUALITIES, chordTones } from "../src/analysis.ts";
import { PATTERNS, keyPatch } from "../src/space/patterns.ts";
import { pluck } from "../src/space/pluck.ts";
import { standForAll, facing } from "../src/space/sight.ts";
import { EDGES, GUESS, MAIN, SECOND, TILES, fullName, lights, neighbours, tileCorners, tileName, tileNotes, tileOf, tilesAround, tilesInside, wrap } from "../src/space/tonnetz.ts";

const names = (tiles: number[], flats = false) => tiles.map((t) => tileName(t, flats));
const chord = (root: string, quality: (typeof QUALITIES)[number]) => NOTES.indexOf(root) * QUALITIES.length + QUALITIES.indexOf(quality);
const pattern = (id: string) => PATTERNS.find((p) => p.id === id)!;

test("every tile has three neighbours, each keeping two notes and moving one by a semitone or two", () => {
  for (let t = 0; t < TILES; t++) {
    const near = neighbours(t);
    assert.equal(near.length, 3);
    for (const n of near) {
      assert.deepEqual([...n.kept, n.to].sort(), tileNotes(n.tile).sort());
      assert.equal((n.from + n.by + 12) % 12, n.to);
      assert.ok(Math.abs(n.by) === 1 || Math.abs(n.by) === 2);
      assert.notEqual(n.tile & 1, t & 1);
      assert.ok(neighbours(n.tile).some((back) => back.tile === t));
      // On the torus itself they share an edge: the two kept notes sit at the same corners.
      const at = (tile: number) => tileCorners(tile).map((c) => c.map((x) => (Math.round((wrap(x) * 180) / Math.PI) + 360) % 360).join());
      assert.equal(at(t).filter((c) => at(n.tile).includes(c)).length, 2);
    }
  }
  assert.deepEqual(neighbours(0).map((n) => [tileName(n.tile), n.by]).sort(), [["A minor", 2], ["C minor", -1], ["E minor", -1]]);
});

test("six tiles meet at every ball, each touching the next", () => {
  for (let pc = 0; pc < 12; pc++) {
    const round = tilesAround(pc);
    assert.equal(new Set(round).size, 6);
    round.forEach((t, i) => {
      assert.ok(tileNotes(t).includes(pc));
      assert.ok(neighbours(t).some((n) => n.tile === round[(i + 1) % 6] && n.kept.includes(pc)));
    });
  }
  assert.deepEqual(names(tilesAround(0), true), ["C major", "A minor", "F major", "F minor", "Ab major", "C minor"]);
});

test("the main chord, the chord inside it and the extra note are told apart", () => {
  const seen = (c: number) => lights(tileOf(c), chordTones(c));
  const maj7 = seen(chord("C", "maj7"));
  assert.deepEqual([maj7.kinds[0], maj7.kinds[9], maj7.kinds.filter((k) => k).length], [MAIN, SECOND, 2]);
  assert.deepEqual([0, 4, 7, 11].map((n) => maj7.notes[n]), [MAIN, MAIN, MAIN, SECOND]);
  assert.equal(maj7.links.filter((k) => k === MAIN).length, 3);
  assert.equal(maj7.links.filter((k) => k === SECOND).length, 2);
  assert.deepEqual(names(tilesInside(chordTones(chord("A", "min7")), tileOf(chord("A", "min7")))), ["C major"]);
  for (let r = 0; r < 12; r++) assert.deepEqual(tilesInside(chordTones(chord(NOTES[r], "7")), r * 2), []);
  assert.equal(seen(chord("G", "7")).notes[5], SECOND);
  const sus = seen(chord("D", "sus4"));
  assert.ok(sus.standIn && sus.notes[6] === GUESS && sus.notes[7] === SECOND);
  assert.ok(!maj7.standIn);
  assert.ok(lights(-1, []).kinds.every((k) => k === GUESS));
});

test("a bare letter is never used for a chord", () => {
  for (let t = 0; t < TILES; t++) assert.match(tileName(t), / (major|minor)$/);
  assert.deepEqual(["D", "Dm", "Bb", "F#m", "Dm7", "G7", "Cmaj7", "D/F#", ""].map(fullName), ["D major", "D minor", "Bb major", "F# minor", "Dm7", "G7", "Cmaj7", "D/F#", ""]);
});

test("walking in thirds and fifths closes up as the page says it does", () => {
  // Laps round the ring and round the tube, from the angles the picture is drawn with.
  const laps = (id: string) => {
    let ring = 0, tube = 0;
    const heard = pattern(id).steps.map((s) => s.notes.indexOf(1)), path = heard.slice(0, heard.indexOf(0, 1) + 1);
    for (let i = 1; i < path.length; i++) {
      const edge = EDGES.find((e) => e.from === path[i - 1] && e.to === path[i])!;
      ring += edge.by[0]; tube += edge.by[1];
    }
    return [path.length - 1, new Set(path).size, Math.round(ring / 2 / Math.PI), Math.abs(Math.round(tube / 2 / Math.PI))];
  };
  assert.deepEqual(laps("fifths"), [12, 12, 3, 1]);
  assert.deepEqual(laps("major-thirds"), [3, 3, 0, 1]);
  assert.deepEqual(laps("minor-thirds"), [4, 4, 1, 1]);
});

test("the chords of a key are one connected strip holding exactly its scale", () => {
  for (let key = 0; key < 12; key++) {
    const strip = keyPatch(key);
    for (let i = 1; i < strip.length; i++) assert.ok(neighbours(strip[i - 1]).some((n) => n.tile === strip[i]));
    assert.deepEqual([...new Set(strip.flatMap(tileNotes))].sort((a, b) => a - b), [0, 2, 4, 5, 7, 9, 11].map((n) => (n + key) % 12).sort((a, b) => a - b));
  }
  assert.deepEqual(names(keyPatch(0)).sort(), ["A minor", "C major", "D minor", "E minor", "F major", "G major"]);
});

test("patterns sound exactly what they light up, and say what they show", () => {
  assert.equal(new Set(PATTERNS.map((p) => p.id)).size, PATTERNS.length);
  for (const { id, steps, flats } of PATTERNS) for (const s of steps) {
    const sounding = new Set(s.pitches.map((p) => p % 12));
    const bright = new Set(s.notes.flatMap((v, pc) => (v === 1 ? [pc] : [])));
    // A finished patch shows more than one strum can play; everything else matches note for note.
    if (s.main >= 0 || !s.kinds.some((k) => k)) assert.deepEqual([...sounding].sort(), [...bright].sort(), `${id}: ${s.name}`);
    else for (const pc of sounding) assert.ok(bright.has(pc));
    if (s.main >= 0) {
      assert.equal(s.kinds[s.main], MAIN);
      assert.ok(tileNotes(s.main).every((n) => bright.has(n)));
      if (/ (major|minor)$/.test(s.name)) assert.equal(s.name, tileName(s.main, flats));
    }
    assert.ok(s.say.length < 170, `${id}: ${s.say}`);
    assert.ok(s.pitches.every((p) => p >= 40 && p <= 76));
  }
});

test("sentences about 7ths and neighbours come out right", () => {
  const said = (id: string) => pattern(id).steps.map((s) => s.say).join(" ");
  assert.match(said("sevenths"), /Add B for Cmaj7\. Now E, G and B are all sounding, and that is E minor\./);
  assert.match(said("sevenths"), /Add G for Am7\. Now C, E and G are all sounding, and that is C major\./);
  assert.match(said("sevenths"), /Add F for G7\. No second/);
  assert.match(said("neighbours"), /Keep C and G, move E one semitone down to Eb \(blue\): C minor\./);
  assert.match(said("neighbours"), /Keep C and E, move G two semitones up to A \(blue\): A minor\./);
  assert.match(said("neighbours"), /Keep E and G, move C one semitone down to B \(blue\): E minor\./);
  assert.match(said("jazz"), /G7, on the 5th note\. Its root G is a fifth below D\..*Cmaj7, on the 1st note\. Its root C is a fifth below G\./);
  // Only the note the sentence names may move, by as many semitones as it says.
  const sound = pattern("neighbours").steps.map((s) => s.pitches);
  for (const i of [1, 3, 5]) assert.equal(sound[i].filter((p) => !sound[0].includes(p)).length, 1);
});

test("a group of chords can be seen together", () => {
  for (const { keep, id } of PATTERNS) if (keep) {
    const stand = standForAll(keep, { ring: 1, tilt: 0.5 });
    assert.ok(keep.filter((t) => facing(t, stand) > 0).length >= Math.min(keep.length, 4), id);
  }
});

test("a plucked string sounds the note it is asked for", () => {
  const rate = 44100;
  for (const midi of [40, 55, 72]) {
    const x = pluck(midi, rate).slice(rate * 0.2, rate * 0.4), hz = 440 * 2 ** ((midi - 69) / 12);
    const like = (cents: number) => {
      const lag = rate / (hz * 2 ** (cents / 1200)), whole = Math.floor(lag), part = lag - whole;
      let sum = 0;
      for (let i = whole + 1; i < x.length; i++) sum += x[i] * (x[i - whole] * (1 - part) + x[i - whole - 1] * part);
      return sum;
    };
    const cents = Array.from({ length: 41 }, (_, i) => i * 5 - 100), best = cents.reduce((a, c) => (like(c) > like(a) ? c : a));
    assert.ok(Math.abs(best) <= 10, `${midi}: ${best} cents`);
    assert.ok(x.every((v) => Math.abs(v) <= 1));
  }
});
