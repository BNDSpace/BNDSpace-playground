import assert from "node:assert/strict";
import { test } from "node:test";
import { liveAllowed } from "./support.ts";

test("the live scene needs WebGL2 and no wish for less motion or data", () => {
  const good = { webgl2: true, reducedMotion: false, saveData: false };
  assert.equal(liveAllowed(good), true);
  assert.equal(liveAllowed({ ...good, webgl2: false }), false);
  assert.equal(liveAllowed({ ...good, reducedMotion: true }), false);
  assert.equal(liveAllowed({ ...good, saveData: true }), false);
});
