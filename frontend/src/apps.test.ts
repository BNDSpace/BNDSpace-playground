import assert from "node:assert/strict";
import { test } from "node:test";
import apps from "../../internal/apps/apps.json" with { type: "json" };

const shapes = ["bubble", "layers", "pebbles"];

test("every app has a shape that exists", () => {
  for (const app of apps) assert.ok(shapes.includes(app.shape), `${app.id}: ${app.shape}`);
});
