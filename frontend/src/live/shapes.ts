// Each shape is the body of `vec2 shape_NAME(vec3 p, float t, float hot)`.
// It fits a unit sphere, give or take a small moon, and returns the distance to
// the surface and a colour number for `paint` in shader.ts. `hot` goes to 1 while
// the planet is pointed at. Helpers from shader.ts are available.

export const SHAPES = {
  // A speech bubble with three dots and a moon.
  bubble: `
  vec3 b = p;
  b.yz = rot(asin(-camForward.y) * -.83) * b.yz;
  b.xz = rot(sin(t * .5) * .22) * b.xz;
  b.xy = rot(sin(t * .8) * .05 * (1. + hot * 2.)) * b.xy;
  float d = box(b, vec3(.98, .70, .42), .40);
  vec3 q = b - vec3(-.46, -.6, 0);
  q.xy = rot(-.5) * q.xy;
  float tail = length(vec3(q.x, max(abs(q.y + .12) - .26, 0.), q.z)) - .03 - .20 * smoothstep(-.5, .15, q.y);
  d = smin(d, tail, .16);
  float m = 20.;
  for (int n = -1; n < 2; n++) {
    vec3 e = b - vec3(float(n) * .44, 0, .40);
    e.y -= .11 * max(0., sin(t * 2.4 - float(n) * .9)) * (.25 + hot);
    float dots = length(e) - .135;
    if (dots < d) { d = dots; m = 21.; }
  }
  float a = t * .6;
  float moon = length(p - vec3(cos(a) * 1.38, .5 + .2 * sin(a), sin(a) * .95)) - .17;
  if (moon < d) { d = moon; m = 22.; }
  return vec2(d * .9, m);`,

  // A globe of coloured layers that slide over each other.
  layers: `
  p.xy = rot(.42) * p.xy;
  const float thick = .3;
  float id = clamp(floor(p.y / thick + .5), -3., 3.);
  vec3 q = p;
  q.xz -= vec2(sin(t * .9 + id * 1.1), cos(t * .7 + id * 1.7)) * .055 * (1. + hot * 1.6);
  float d = smax(length(q) - .98, abs(p.y - id * thick) - thick * .5 + .032, .09);
  float axis = length(p.xz) - .2;
  d = min(d, axis < .1 ? max(axis, abs(p.y) - .7) : axis);
  return vec2(d * .85, 10. + id);`,

  // Two rings of pebbles gathering around a core.
  pebbles: `
  p.xz = rot(t * .12) * p.xz;
  float d = length(p) - .5 + .05 * sin(p.x * 7. + 1.) * sin(p.y * 8.) * sin(p.z * 7.);
  float m = 30.;
  for (int n = 0; n < 2; n++) {
    float f = float(n);
    vec3 q = p;
    q.yz = rot(.35 + f * .9) * q.yz;
    q.xz = rot(t * (.25 - .42 * f)) * q.xz;
    float count = n == 0 ? 11. : 7.;
    float id = floor(atan(q.z, q.x) / 6.2832 * count + .5);
    q.xz = rot(id * 6.2832 / count) * q.xz;
    id = mod(id, count); // the angle wraps in the middle of a pebble
    float z = hash(vec2(id + count, f + 3.));
    float pebble = length(q - vec3(.86 + .12 * f + .05 * z, .1 * (z - .5), 0)) - (.075 + .1 * z);
    if (pebble < d) { d = pebble; m = 31. + floor(mod(id + count, 3.)); }
  }
  return vec2(d * .8, m);`,
};

export type Shape = keyof typeof SHAPES;
