import assert from "node:assert/strict";
import { test } from "node:test";
import { fragmentSource } from "./shader.ts";
import type { Shape } from "./shapes.ts";

const count = (text: string, part: string) => text.split(part).length - 1;

test("no power of a possibly negative number, which some phones turn into black rings", () => {
  const source = fragmentSource(["bubble", "layers", "pebbles"]);
  const bases = [...source.matchAll(/pow\((.*)$/gm)].map((match) => match[1]!);
  assert.ok(bases.length > 0);
  for (const base of bases) assert.match(base, /^(max\(|clamp\(|hash\(|f, \.9)/);
});

test("the shader has room for exactly the planets in use, and only their shapes", () => {
  const cases: [Shape[], string[], string[]][] = [
    [["layers"], ["layers"], ["bubble", "pebbles"]],
    [["bubble", "layers", "pebbles"], ["bubble", "layers", "pebbles"], []],
    [
      ["bubble", "layers", "bubble", "layers", "bubble", "layers"],
      ["bubble", "layers"],
      ["pebbles"],
    ],
  ];
  for (const [shapes, used, unused] of cases) {
    const source = fragmentSource(shapes);
    assert.ok(source.startsWith("#version 300 es"));
    assert.ok(source.includes(`const int N = ${shapes.length};`));
    for (const shape of used) assert.equal(count(source, `vec2 shape_${shape}(`), 1, shape);
    for (const shape of unused) assert.ok(!source.includes(`shape_${shape}`), shape);
    shapes.forEach((shape, i) => {
      assert.ok(source.includes(`if (i == ${i}) return shape_${shape}(`), `planet ${i}`);
    });
  }
});
