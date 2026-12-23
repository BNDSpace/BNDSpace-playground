import assert from "node:assert/strict";
import { test } from "node:test";
import { frameCamera, isPortrait, project, titleSize, unproject, type View } from "./camera.ts";
import { createOrbits } from "./orbits.ts";

const views: View[] = [
  { width: 1440, height: 900, dock: 0 },
  { width: 1920, height: 1080, dock: 0 },
  { width: 1024, height: 640, dock: 0 },
  { width: 1024, height: 768, dock: 104 },
  { width: 768, height: 1024, dock: 104 },
  { width: 390, height: 844, dock: 146 },
  { width: 320, height: 568, dock: 146 },
  { width: 844, height: 390, dock: 92 },
  { width: 2560, height: 1080, dock: 0 },
];

for (const view of views) {
  const name = `${view.width}x${view.height}`;

  test(`${name}: a point on the sand survives the round trip`, () => {
    const camera = frameCamera(view, null);
    for (const [x, z] of [
      [0, 0],
      [3, 4],
      [-5, 2],
      [1, -6],
    ] as const) {
      const p = project(camera, view, [x, 0, z]);
      const back = unproject(camera, view, p.x, p.y)!;
      assert.ok(Math.hypot(back[0] - x, back[1] - z) < 0.001);
    }
  });

  test(`${name}: the title and every orbit are in view, above the buttons`, () => {
    const camera = frameCamera(view, null);
    const { radius, size } = titleSize(isPortrait(view));
    const check = (what: string, r: number, angle: number) => {
      const p = project(camera, view, [Math.sin(angle) * r, 0, Math.cos(angle) * r]);
      assert.ok(
        p.x >= 0 && p.x <= view.width && p.y >= 0 && p.y <= view.height - view.dock,
        `${what} at ${Math.round(p.x)},${Math.round(p.y)}`,
      );
    };
    // The title, measured from the font, spans 38 degrees each side, 41 in portrait.
    const half = ((isPortrait(view) ? 41 : 38.5) * Math.PI) / 180;
    for (let i = -10; i <= 10; i++) {
      check("title", radius - size / 2, (i / 10) * half);
      check("title", radius + size / 2, (i / 10) * half);
    }
    for (const r of createOrbits(3, isPortrait(view)).radius) {
      for (let i = 0; i < 36; i++) check(`orbit ${r}`, r, (i / 18) * Math.PI);
    }
  });
}

test("planets and their names stay on a phone's screen all the way round", () => {
  for (const [width, height] of [
    [390, 844],
    [360, 800],
    [412, 915],
  ] as const) {
    const view = { width, height, dock: 146 };
    const camera = frameCamera(view, null);
    for (const count of [3, 6]) {
      const orbits = createOrbits(count, true);
      for (const r of orbits.radius) {
        for (const x of [-r, r]) {
          const p = project(camera, view, [x, orbits.size, 0]);
          // 42 is half of "BNDSphere" in the label's size.
          const half = Math.max(42, orbits.size * p.scale);
          assert.ok(p.x - half >= 0 && p.x + half <= width, `${width}: ${p.x} +- ${half}`);
        }
      }
    }
  }
});

test("a window too short for the buttons still gives a usable camera", () => {
  const view = { width: 120, height: 160, dock: 160 };
  const p = project(frameCamera(view, null), view, [0, 0, 0]);
  assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && p.scale > 0);
});

test("nothing is unprojected above the horizon", () => {
  const view = { width: 1440, height: 900, dock: 0 };
  const camera = frameCamera(view, { target: [4, 1, 0], size: 1, t: 1 });
  assert.equal(unproject(camera, view, 720, -5000), null);
});

test("a finished flight fills the view with the planet", () => {
  for (const view of views) {
    const camera = frameCamera(view, { target: [-3, 1, 2], size: 1, t: 1 });
    const p = project(camera, view, [-3, 1, 2]);
    assert.ok(Math.abs(p.x - view.width / 2) < 2 && Math.abs(p.y - view.height / 2) < 2);
    assert.ok(p.scale > view.height / 2);
  }
});
