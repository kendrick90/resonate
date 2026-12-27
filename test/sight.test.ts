import assert from "node:assert/strict";
import { test } from "node:test";
import { facing, standFor } from "../src/space/sight.ts";
import { TILES } from "../src/space/tonnetz.ts";

test("every chord can be brought into sight, and a visible one never moves the view", () => {
  for (const start of [{ ring: -0.35, tilt: 0.78 }, { ring: 2, tilt: -0.6 }]) for (let t = 0; t < TILES; t++) {
    const stand = standFor(t, start);
    assert.ok(facing(t, stand) >= 0.3, `tile ${t}`);
    assert.equal(standFor(t, stand), stand);
  }
});
