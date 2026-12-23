import assert from "node:assert/strict";
import { test } from "node:test";
import { createOrbits, type Vec3 } from "./orbits.ts";

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** The largest world reaches this far from its centre: the bubble with its moon. */
const REACH = 1.56;
const SUN: Vec3 = [0, 1.25, 0];
const SUN_RADIUS = 0.92;

for (const portrait of [false, true]) {
  for (let count = 1; count <= 6; count++) {
    test(`${count} planets keep clear, ${portrait ? "portrait" : "landscape"}`, () => {
      const orbits = createOrbits(count, portrait);
      assert.equal(orbits.radius.length, count);
      // The groove's outer lip stays inside the title's inner edge.
      assert.ok(Math.max(...orbits.radius) + 0.3 < 6.7);
      for (let second = 0; second < 2000; second++) {
        orbits.step(1, false);
        const all = orbits.positions();
        all.forEach((p, i) => {
          assert.ok(distance(p, SUN) > SUN_RADIUS + 1.1 * orbits.size, `${i} touches the sun`);
          for (const other of all.slice(i + 1)) {
            assert.ok(distance(p, other) > 2 * REACH * orbits.size, "planets touch");
          }
        });
      }
    });
  }
}

test("planets move, and pausing holds them", () => {
  const orbits = createOrbits(3, false);
  const before = orbits.positions();
  orbits.step(1, true);
  assert.deepEqual(orbits.positions(), before);
  orbits.step(1, false);
  assert.ok(distance(orbits.positions()[0]!, before[0]!) > 0.01);
});

test("planets keep their places when a phone is turned", () => {
  const orbits = createOrbits(3, false);
  orbits.step(10, false);
  const [x, , z] = orbits.positions()[0]!;
  const [px, , pz] = createOrbits(3, true, orbits.turned).positions()[0]!;
  assert.ok(Math.abs(Math.atan2(z, x) - Math.atan2(pz, px)) < 1e-9);
});

test("a hop rises, lands within two seconds, and works while paused", () => {
  const orbits = createOrbits(3, false);
  const rest = orbits.positions()[1]![1];
  orbits.hop(1);
  let top = 0;
  for (let i = 0; i < 120; i++) {
    orbits.step(1 / 60, true);
    top = Math.max(top, orbits.positions()[1]![1] - rest);
    assert.equal(orbits.positions()[0]![1], rest);
  }
  assert.ok(top > 0.4 && top < 0.7, `rose ${top}`);
  assert.equal(orbits.positions()[1]![1], rest);
});
