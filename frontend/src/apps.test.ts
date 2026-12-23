import assert from "node:assert/strict";
import { test } from "node:test";
import { SHAPES } from "./live/shapes.ts";
import apps from "../../internal/apps/apps.json" with { type: "json" };

const shapes = Object.keys(SHAPES);

test("every app has a shape that exists", () => {
  for (const app of apps) assert.ok(shapes.includes(app.shape), `${app.id}: ${app.shape}`);
});
