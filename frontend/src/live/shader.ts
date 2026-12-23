import { SHAPES, type Shape } from "./shapes.ts";

/** Side length of the square of sand that the title and drawing textures cover. */
export const SAND = 20;

export const vertexSource = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0, 1); }`;

export function fragmentSource(shapes: Shape[]): string {
  const functions = [...new Set(shapes)]
    .map((shape) => `vec2 shape_${shape}(vec3 p, float t, float hot) {${SHAPES[shape]}\n}`)
    .join("\n");
  const choices = shapes
    .map((shape, i) => `  if (i == ${i}) return shape_${shape}(p, time, hot[${i}]);`)
    .join("\n");

  return `#version 300 es
precision highp float;
out vec4 colour;

const int N = ${shapes.length};
uniform sampler2D title, drawing;
uniform vec2 resolution;
uniform vec3 camPos, camRight, camUp, camForward;
uniform float fov, shiftY, time, day, size;
uniform vec3 planets[N];
uniform float orbits[N], hot[N];

const vec3 SUN = vec3(0, 1.25, 0);
const float SUN_RADIUS = .92;
const float REACH = 1.62; // a sphere this big holds any shape and its moon

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float box(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b + r;
  return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r;
}

// Planets

${functions}

vec2 world(int i, vec3 p) {
${choices}
  return vec2(1e3, 0);
}

vec3 paint(float m) {
  if (m < 14.) {
    float i = mod(m - 7., 7.);
    return i < 1. ? vec3(.93, .9, .82) : i < 2. ? vec3(0, .24, .62) : i < 3. ? vec3(1, .55, .06)
      : i < 4. ? vec3(.02, .36, .78) : i < 5. ? vec3(.93, .9, .82) : i < 6. ? vec3(.9, .13, .1) : vec3(0, .24, .62);
  }
  if (m < 20.5) return vec3(.95, .17, .12);
  if (m < 21.5) return vec3(1, .9, .74);
  if (m < 22.5) return vec3(1, .6, .08);
  if (m < 30.5) return vec3(.16, .55, .45);
  return m < 31.5 ? vec3(.45, .8, .62) : m < 32.5 ? vec3(1, .72, .35) : vec3(.62, .5, .95);
}

// Sand

bool outside(vec2 u) { return any(lessThan(u, vec2(0))) || any(greaterThan(u, vec2(1))); }
float letters(vec2 p, float blur) {
  vec2 u = p / ${SAND}. + .5;
  return outside(u) ? 0. : textureLod(title, u, blur).a;
}
float drawn(vec2 p) {
  vec2 u = p / ${SAND}. + .5;
  return outside(u) ? 0. : smoothstep(.05, 1., textureLod(drawing, u, 0.).a);
}
float ground(vec2 p) {
  float r = length(p), mark = drawn(p);
  float h = .10 * noise(p * .55) + .03 * noise(p * 2.1);
  float rake = 0., groove = 0.;
  for (int i = 0; i < N; i++) {
    float x = r - orbits[i], g = exp(-x * x / .022);
    float lip = abs(x) - .27; // squared by hand: pow of a negative number is undefined
    groove += -.13 * g + .055 * exp(-lip * lip / .009);
    rake += smoothstep(.95, .42, abs(x)) * (1. - g);
  }
  rake = clamp(rake + smoothstep(8.2, 8.8, r) * smoothstep(11.5, 9.5, r) * .8, 0., 1.);
  float wave = sin((r + .05 * noise(p * 1.3)) * 44.);
  h += groove + rake * .021 * wave * (1. - smoothstep(0., .3, letters(p, 2.2))) * (1. - mark);
  h += .30 * sqrt(smoothstep(.22, 1., letters(p, 3.1))) + .05 * smoothstep(.3, .9, letters(p, 2.2));
  return h - .14 * mark;
}

// Light

/** Where a ray enters and leaves a sphere. */
vec2 sphere(vec3 from, vec3 dir, vec3 centre, float r) {
  vec3 q = from - centre;
  float b = dot(q, dir), h = b * b - dot(q, q) + r * r;
  return h < 0. ? vec2(1e9, -1) : vec2(-b - sqrt(h), -b + sqrt(h));
}
float shadow(vec3 p) {
  vec3 dir = SUN - p;
  float far = length(dir), s = 1.;
  dir /= far;
  for (int i = 0; i < N; i++) {
    vec2 b = sphere(p, dir, planets[i], REACH * size);
    if (b.y < 0. || b.x > far) continue;
    float t = max(b.x, .03);
    for (int n = 0; n < 20; n++) {
      float d = world(i, (p + dir * t - planets[i]) / size).x * size;
      s = min(s, .5 + .5 * d / (.055 * t + .004));
      if (s < 0.) break;
      t += clamp(d, .03, .4);
      if (t > b.y || t > far - SUN_RADIUS) break;
    }
  }
  s = clamp(s, 0., 1.);
  return s * s * (3. - 2. * s);
}
vec3 sunlight(vec3 p) {
  float d = length(SUN - p);
  return mix(vec3(1, .50, .17) * 9. / (1. + .42 * d * d), vec3(1, .70, .40) * 5.4 / (1. + .022 * d * d), day);
}

vec3 drawSun(vec3 p, vec3 dir) {
  vec3 n = (p - SUN) / SUN_RADIUS;
  float f = clamp(dot(n, -dir), 0., 1.);
  vec2 g = vec2(dot(n, camRight), dot(n, camUp)) * (1.6 + .9 * (1. - f));
  g += .35 * vec2(noise(g * 2. + time * .10), noise(g * 2. + 9. - time * .08));
  float v = noise(g * 2.2 + time * .1) * .6 + noise(g * 6. - time * .14) * .3;
  return mix(vec3(1.3, .20, .02), vec3(2.3, 1.05, .16), pow(f, .9) * (.35 + 1.05 * v) * (1. - .22 * day));
}

vec3 drawPlanet(int i, float material, vec3 p, vec3 dir, vec3 ambient) {
  vec3 q = (p - planets[i]) / size;
  vec2 e = vec2(.0025, 0);
  vec3 n = normalize(vec3(
    world(i, q + e.xyy).x - world(i, q - e.xyy).x,
    world(i, q + e.yxy).x - world(i, q - e.yxy).x,
    world(i, q + e.yyx).x - world(i, q - e.yyx).x));
  vec3 base = paint(material), toSun = normalize(SUN - p), key = normalize(vec3(-.45, .8, .55));
  float open = clamp(world(i, q + n * .14).x / .14, .25, 1.);
  float lit = shadow(p + n * .03);
  vec3 c = base * (sunlight(p) * max(dot(n, toSun) * .85 + .15, 0.) * lit
    + vec3(.62, .60, .72) * max(dot(n, key) * .75 + .25, 0.) * open * 1.15
    + ambient * (.6 + .4 * n.y) * open
    + vec3(.30, .12, .12) * max(-n.y, 0.) * .7);
  c += vec3(1, .8, .6) * pow(max(dot(reflect(dir, n), key), 0.), 38.) * .28 * open;
  c += vec3(1, .5, .25) * pow(clamp(1. - dot(n, -dir), 0., 1.), 3.) * .28 * lit * smoothstep(-.4, .6, dot(n, toSun));
  return c + base * hot[i] * .18;
}

vec3 drawSand(vec2 x, float distance, float dither, vec3 ambient) {
  float e = .014 + .0009 * distance, h = ground(x);
  vec3 n = normalize(vec3(
    ground(x - vec2(e, 0)) - ground(x + vec2(e, 0)), 2. * e,
    ground(x - vec2(0, e)) - ground(x + vec2(0, e))));
  vec3 p = vec3(x.x, h, x.y), toSun = normalize(SUN - vec3(x.x, 0, x.y));
  float open = 1.;
  for (int i = 1; i < 7; i++) {
    float s = (float(i) - .5 * dither) * .09;
    open = min(open, 1. - smoothstep(0., .05, ground(x + toSun.xz * s) - h - s * toSun.y / max(length(toSun.xz), .2)));
  }
  open = mix(1., open, .8);
  float grain = noise(x * 90.) * .5 + noise(x * 40.) * .5;
  float letter = smoothstep(.25, .8, letters(x, 1.));
  vec3 base = mix(vec3(.66, .62, .66), vec3(.92, .71, .50), day) * (.86 + .24 * grain);
  base = mix(base, mix(vec3(1, .66, .16), vec3(.01, .13, .62), day), letter);
  float lit = shadow(p), under = 0.;
  for (int i = 0; i < N; i++) {
    vec2 q = x - planets[i].xz;
    under += exp(-dot(q, q) / (size * size) * 1.7) * exp(-max(planets[i].y - size, 0.) * 1.5);
  }
  vec3 c = base * (sunlight(vec3(x.x, 0, x.y)) * max(dot(n, toSun), 0.) * open * lit * 1.12
    + ambient * (.65 + .6 * n.y + .35 * n.z) * (1. - .55 * min(under, 1.)));
  c += letter * mix(vec3(1, .56, .10), vec3(.02, .13, .55), day)
    * (.12 + .80 * max(dot(n, normalize(vec3(-.35, .75, -.35))), 0.)) * (.55 + .45 * lit);

  // Glitter in the sand reads as stars.
  vec2 cell = x * 8.5, id = floor(cell);
  float g = hash(id + 7.), far = smoothstep(3.5, 11., length(x));
  vec2 off = fract(cell) - .5 - (vec2(hash(id), hash(id + 3.)) - .5) * .7;
  float twinkle = .55 + .45 * sin(time * (.6 + g * 2.) + g * 90.);
  float star = exp(-dot(off, off) * mix(260., 60., pow(hash(id + 11.), 6.)));
  return c + vec3(1, .93, .86) * step(1. - .008 - .04 * far, g) * star
    * (1. - .75 * day) * (.2 + 1.5 * far) * twinkle * (1. - letter);
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2. - resolution) / resolution.y;
  uv.y -= shiftY;
  vec3 dir = normalize(camForward + fov * (uv.x * camRight + uv.y * camUp));
  float dither = hash(gl_FragCoord.xy * .37 + .1);
  vec3 ambient = mix(vec3(.022, .052, .20), vec3(.37, .44, .92), day);

  float t = 1e8, material = -1.;
  int hit = -1;
  for (int i = 0; i < N; i++) {
    vec2 b = sphere(camPos, dir, planets[i], REACH * size);
    if (b.y < 0. || b.x > t) continue;
    float s = max(b.x, .01);
    for (int n = 0; n < 70; n++) {
      vec2 d = world(i, (camPos + dir * s - planets[i]) / size);
      d.x *= size;
      if (d.x < .0006 * s + .0006) {
        if (s < t) { t = s; material = d.y; hit = i; }
        break;
      }
      s += d.x;
      if (s > b.y) break;
    }
  }

  vec2 sun = sphere(camPos, dir, SUN, SUN_RADIUS);
  bool isSun = sun.y > 0. && sun.x < t;
  float sand = dir.y < 0. ? -camPos.y / dir.y : 1e7;
  vec3 c = ambient;
  if (isSun && sun.x < sand) {
    t = sun.x;
    c = drawSun(camPos + dir * t, dir);
  } else if (hit >= 0 && t < sand) {
    c = drawPlanet(hit, material, camPos + dir * t, dir, ambient);
  } else if (sand < 1e6) {
    t = sand;
    c = drawSand((camPos + dir * t).xz, t, dither, ambient);
  }

  // The sun's glow, then vignette, tone curve and a little noise against banding.
  float along = max(dot(SUN - camPos, dir), 0.);
  float past = length(camPos + dir * along - SUN) - SUN_RADIUS;
  if (along < t + 1.5 && !isSun) c += vec3(1, .42, .13) * (.55 * exp(-past * 2.6) + .13 * exp(-past * .75)) * (1. - .6 * day);
  c *= 1. - .24 * (1. - .7 * day) * dot(uv * .6, uv * .6);
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  c = pow(clamp(c, 0., 1.), vec3(1. / 2.2));
  colour = vec4(c + (hash(gl_FragCoord.xy) - .5) / 110., 1);
}`;
}
