import assert from "node:assert/strict";
import { test } from "node:test";
import { createGovernor } from "./governor.ts";

/** Feeds equal frames and returns the scales passed through and frames until "stop". */
function run(ms: number, frames: number) {
  const governor = createGovernor();
  const scales = [governor.scale];
  for (let i = 1; i <= frames; i++) {
    const verdict = governor.frame(ms);
    if (verdict === "lower") scales.push(governor.scale);
    if (verdict === "stop") return { scales, stoppedAfter: i };
  }
  return { scales, stoppedAfter: null };
}

test("a fast device keeps full resolution", () => {
  assert.deepEqual(run(16, 600), { scales: [1], stoppedAfter: null });
});

test("a somewhat slow device settles on the lowest resolution", () => {
  assert.deepEqual(run(30, 2000), { scales: [1, 0.82, 0.67, 0.55], stoppedAfter: null });
});

test("a device too slow at the lowest resolution stops", () => {
  const { scales, stoppedAfter } = run(50, 2000);
  assert.deepEqual(scales, [1, 0.82, 0.67, 0.55]);
  assert.ok(stoppedAfter);
});

test("an extremely slow device stops within ten seconds", () => {
  for (const ms of [400, 1500]) {
    const { stoppedAfter } = run(ms, 200);
    assert.ok(stoppedAfter && stoppedAfter <= 25, `${ms} ms: ${stoppedAfter}`);
  }
  assert.ok(run(400, 200).stoppedAfter! * 400 <= 10_000);
});

test("is calm only while drawing is fast enough", () => {
  const governor = createGovernor();
  assert.equal(governor.calm, true);
  governor.frame(50);
  assert.equal(governor.calm, false);
  for (let i = 0; i < 10; i++) governor.frame(16);
  assert.equal(governor.calm, true);
});

test("single hiccups and long gaps change nothing", () => {
  const governor = createGovernor();
  for (let i = 0; i < 600; i++) {
    assert.equal(governor.frame(i % 100 === 50 ? 3000 : i % 20 === 10 ? 60 : 16), "ok");
  }
  assert.equal(governor.scale, 1);
});
