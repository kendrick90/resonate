import assert from "node:assert/strict";
import { test } from "node:test";
import { LEFT, POINTS, crossing, describe, formula, mark, off } from "../src/maths/carpenter.ts";

const near = (a: number, b: number, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const all = Array.from({ length: 13 }, (_, n) => n);

test("the drawing has the lengths Strähle gave", () => {
  const { nut, far: end, peak, half, bridge } = POINTS;
  near(far(nut, end), 12);
  near(far(peak, nut), 24);
  near(far(peak, end), 24);
  near(far(end, half), 7);
  near(far(half, bridge), far(half, nut));
  // The half-way spot is on the ray to the far end, so that ray makes fret 12.
  near(crossing(nut, bridge, peak, end), 0.5);
});

test("drawing and formula agree at all 13 points, nut first, octave last", () => {
  for (const n of all) near(2 * LEFT.ruler(n), formula(1 - n / 12));
  near(formula(0), 1);
  near(formula(1), 2);
  near(formula(0.5), 58 / 41);
  near(LEFT.ruler(0), 1);
  near(LEFT.ruler(12), 0.5);
  near(far(mark(1), POINTS.nut), 1);
});

test("frets get closer together, and the errors are as the words say", () => {
  const gaps = all.slice(1).map((n) => LEFT.ruler(n - 1) - LEFT.ruler(n));
  gaps.slice(1).forEach((g, i) => assert.ok(g < gaps[i]));
  const errors = all.map((n) => Math.abs(off("ruler", n)));
  near(Math.max(...errors), 2.62, 0.005);
  assert.equal(errors.indexOf(Math.max(...errors)), 9);
  assert.ok(off("ruler", 9) < 0);
  near(off("ruler", 12), 0, 1e-9);
  near(off("old", 12), -12.5, 0.05);
  for (const n of all) near(off("exact", n), 0);
  assert.match(describe(5, 12), /A on the A string\. The ruler drawing: exactly right\. The old 18 to 17 rule: 12\.5 cents too low/);
});
