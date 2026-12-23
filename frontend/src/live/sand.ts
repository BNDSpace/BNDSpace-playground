import { SAND } from "./shader.ts";

const PIXELS = 1024;
const SCALE = PIXELS / SAND;
const FADE_SECONDS = 20;
const FADE_STEP = 0.12;

/** Marks drawn in the sand, kept in a canvas that the scene uses as a texture. */
export function createSand() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PIXELS;
  const pen = canvas.getContext("2d")!;
  const brush = createBrush();
  let last: [number, number] | null = null;
  let left = 0; // seconds until everything has faded
  let waiting = 0;
  let changed = false;

  return {
    canvas,
    /** Continues the stroke to a point on the sand. */
    mark(x: number, z: number, wide: boolean) {
      const to: [number, number] = [x * SCALE + PIXELS / 2, z * SCALE + PIXELS / 2];
      const from = last;
      last = to;
      if (!from) return;
      const radius = (wide ? 0.2 : 0.12) * SCALE;
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      // A jump across the sand is not a stroke, and would be slow to draw.
      if (length > PIXELS) return;
      const dots = Math.max(1, Math.ceil(length / 2.5));
      pen.globalCompositeOperation = "source-over";
      for (let i = 1; i <= dots; i++) {
        const px = from[0] + ((to[0] - from[0]) * i) / dots;
        const pz = from[1] + ((to[1] - from[1]) * i) / dots;
        pen.drawImage(brush, px - radius, pz - radius, radius * 2, radius * 2);
      }
      left = FADE_SECONDS;
      changed = true;
    },
    /** Ends the stroke. */
    lift() {
      last = null;
    },
    /** Fades the marks. Returns whether the canvas changed since the last call. */
    step(seconds: number) {
      if (left > 0) {
        left -= seconds;
        waiting += seconds;
        if (left <= 0) {
          pen.clearRect(0, 0, PIXELS, PIXELS);
          waiting = 0;
          changed = true;
        } else if (waiting >= FADE_STEP) {
          pen.globalCompositeOperation = "destination-out";
          pen.fillStyle = `rgba(0,0,0,${1 - Math.exp(-waiting * 0.2)})`;
          pen.fillRect(0, 0, PIXELS, PIXELS);
          waiting = 0;
          changed = true;
        }
      }
      const result = changed;
      changed = false;
      return result;
    },
  };
}

/** A soft round dab, drawn once and stamped along each stroke. */
function createBrush() {
  const brush = document.createElement("canvas");
  brush.width = brush.height = 32;
  const pen = brush.getContext("2d")!;
  const soft = pen.createRadialGradient(16, 16, 0, 16, 16, 16);
  soft.addColorStop(0, "rgba(255,255,255,.75)");
  soft.addColorStop(0.6, "rgba(255,255,255,.5)");
  soft.addColorStop(1, "rgba(255,255,255,0)");
  pen.fillStyle = soft;
  pen.fillRect(0, 0, 32, 32);
  return brush;
}
