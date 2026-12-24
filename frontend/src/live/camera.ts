import type { Vec3 } from "./orbits.ts";

/** The page in CSS pixels. `dock` is the height at the bottom covered by buttons. */
export interface View {
  width: number;
  height: number;
  dock: number;
}

export interface Camera {
  pos: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  /** Half the view's height, one unit away from the camera. */
  fov: number;
  /** How far the picture is raised, in half view heights. */
  shiftY: number;
}

export interface Flight {
  target: Vec3;
  size: number;
  t: number; // 0 to 1
}

const FOV = 0.42;

/** Matches the stylesheet's 4/5. */
export const isPortrait = (view: { width: number; height: number }) =>
  view.width / view.height < 0.8;

export const titleSize = (portrait: boolean) =>
  portrait ? { radius: 7.6, size: 1.95 } : { radius: 7.45, size: 1.8 };

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** `lean` moves the camera slightly with the pointer, -1 to 1 each way. */
export function frameCamera(view: View, flight: Flight | null, lean = { x: 0, y: 0 }): Camera {
  // Frame the scene for the space above the buttons, then raise it into place.
  const clear = Math.max(view.height - view.dock, view.height * 0.3);
  const aspect = view.width / clear;
  const t = flight?.t ?? 0;
  let pos: Vec3;
  let look: Vec3;
  if (isPortrait(view)) {
    const far = Math.max(0.96, 0.56 / aspect);
    pos = [0, 27 * far, 13.5 * far];
    look = [0, 0, 0.7];
  } else {
    const far = Math.max(1, 1.5 / aspect);
    pos = [lean.x * 0.5, 10.9 * far, 13.3 * far + lean.y * 0.3];
    look = [0, 0, 1.85];
  }
  if (flight) {
    // Straight towards the planet, stopping where it is half as big as the screen.
    const stop = (2 * flight.size * view.height) / FOV / Math.min(view.width, view.height);
    const back = unit(sub(pos, flight.target));
    pos = mix(pos, mix(flight.target, add(flight.target, back), stop), t);
    look = mix(look, flight.target, Math.min(1, t * 1.6));
  }
  const forward = unit(sub(look, pos));
  const right = unit(cross(forward, [0, 1, 0]));
  const docked = FOV * (view.height / clear);
  return {
    pos,
    right,
    up: cross(right, forward),
    forward,
    fov: docked + (FOV - docked) * t,
    shiftY: (1 - clear / view.height) * (1 - t),
  };
}

/** Where a point appears, and how many pixels one unit covers there. */
export function project(camera: Camera, view: View, point: Vec3) {
  const d = sub(point, camera.pos);
  const half = view.height / 2;
  const scale = half / dot(d, camera.forward) / camera.fov;
  return {
    x: view.width / 2 + dot(d, camera.right) * scale,
    y: half - dot(d, camera.up) * scale - camera.shiftY * half,
    scale,
  };
}

/** The point on the sand under a pixel, or null when that shows no sand. */
export function unproject(
  camera: Camera,
  view: View,
  x: number,
  y: number,
): [number, number] | null {
  const half = view.height / 2;
  const across = ((x - view.width / 2) / half) * camera.fov;
  const along = ((half - y) / half - camera.shiftY) * camera.fov;
  const { pos, forward, right, up } = camera;
  const ray = (i: 0 | 1 | 2) => forward[i] + across * right[i] + along * up[i];
  if (ray(1) >= 0) return null;
  const t = -pos[1] / ray(1);
  return [pos[0] + ray(0) * t, pos[2] + ray(2) * t];
}
