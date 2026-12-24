import assert from "node:assert/strict";
import { test } from "node:test";
import { frameCamera, isPortrait, project, titleSize, unproject, type View } from "./camera.ts";
import { createOrbits, type Vec3 } from "./orbits.ts";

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

test("a flight ends with the whole planet in the middle, half as big as the screen", () => {
  for (const view of views) {
    const portrait = isPortrait(view);
    const { radius, size } = createOrbits(3, portrait);
    for (const r of radius) {
      for (let angle = 0; angle < 6; angle += 0.5) {
        const target: Vec3 = [Math.cos(angle) * r, size, Math.sin(angle) * r];
        const wide = (t: number) => {
          const camera = frameCamera(view, { target, size, t });
          return { ...project(camera, view, target), camera };
        };
        const end = wide(1);
        assert.ok(Math.abs(end.x - view.width / 2) < 2 && Math.abs(end.y - view.height / 2) < 2);
        const share = (end.scale * size * 2) / Math.min(view.width, view.height);
        assert.ok(Math.abs(share - 0.5) < 0.01, `${view.width}x${view.height}: ${share}`);
        // It only ever comes closer, and never dips below the planet's top.
        for (let t = 0.1; t <= 1; t += 0.1) {
          assert.ok(wide(t).scale > wide(t - 0.1).scale);
          assert.ok(wide(t).camera.pos[1] > size * 2);
        }
      }
    }
  }
});
