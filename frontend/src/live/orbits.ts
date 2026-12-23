export type Vec3 = [number, number, number];

const SPEED = 0.02; // radians a second, the same for all, so planets never meet
const GRAVITY = 13;
const HOP = 3.7;

const RADII = [2.85, 4.45, 5.95];
// Closer in on phones, so that planets and names stay on the screen.
const PORTRAIT_RADII = [2.7, 3.9, 5.1];
const FIRST_ANGLE = 2.2;

export type Orbits = ReturnType<typeof createOrbits>;

/** Planets in order from the sun, spread evenly around it and already `turned` radians along. */
export function createOrbits(count: number, portrait: boolean, turned = 0) {
  const few = count <= RADII.length;
  const [inner, outer] = portrait ? [2.3, 5.1] : [2.4, 6];
  const radius = few
    ? (portrait ? PORTRAIT_RADII : RADII).slice(0, count)
    : Array.from({ length: count }, (_, i) => inner! + ((outer! - inner!) * i) / (count - 1));
  const size = few ? (portrait ? 1.24 : 1.06) : 0.76;
  const height = radius.map(() => 0);
  const speed = radius.map(() => 0);

  return {
    radius,
    size,
    get turned() {
      return turned;
    },
    step(dt: number, paused: boolean) {
      if (!paused) turned += SPEED * dt;
      for (let i = 0; i < count; i++) {
        if (height[i] === 0 && speed[i] === 0) continue;
        speed[i]! -= GRAVITY * dt;
        height[i]! += speed[i]! * dt;
        if (height[i]! <= 0) {
          height[i] = 0;
          speed[i] = speed[i]! < -1 ? -speed[i]! * 0.45 : 0;
        }
      }
    },
    hop(i: number) {
      if (height[i]! < 0.05) speed[i] = HOP;
    },
    /** Where the planets are, hopping included. */
    positions(): Vec3[] {
      return radius.map((r, i) => {
        const angle = FIRST_ANGLE - (i * 2 * Math.PI) / count - turned;
        return [Math.cos(angle) * r, size + height[i]!, Math.sin(angle) * r];
      });
    },
  };
}
