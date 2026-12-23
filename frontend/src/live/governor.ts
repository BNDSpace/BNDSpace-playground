// Watches frame times. Lowers the resolution when drawing is slow, and gives up
// when it is still slow at the lowest one.

const SCALES = [1, 0.82, 0.67, 0.55];
const SLOW_MS = 22;
const HOPELESS_MS = 40; // at the lowest resolution
const GAP_MS = 1000;
const PATIENCE_MS = 700;
const MIN_FRAMES = 5;

export type Verdict = "ok" | "lower" | "stop";

export function createGovernor() {
  let level = 0;
  let slowMs = 0;
  let slowFrames = 0;
  let gap = false;

  return {
    get scale() {
      return SCALES[level]!;
    },
    /** No slow frames are being counted. */
    get calm() {
      return slowMs === 0;
    },
    /** Takes the time since the previous frame. */
    frame(ms: number): Verdict {
      // One long gap is the browser being busy elsewhere. Two in a row are us.
      const single = ms > GAP_MS && !gap;
      gap = ms > GAP_MS;
      if (single) return "ok";

      const lowest = level === SCALES.length - 1;
      if (ms > (lowest ? HOPELESS_MS : SLOW_MS)) {
        slowMs += ms;
        slowFrames++;
      } else {
        slowMs = Math.max(0, slowMs - ms);
        if (slowMs === 0) slowFrames = 0;
      }
      if (slowMs < PATIENCE_MS || slowFrames < MIN_FRAMES) return "ok";
      slowMs = slowFrames = 0;
      if (lowest) return "stop";
      // ponytail: a phone that caps itself at 30 frames to save power also ends up
      // at the lowest resolution. That suits the power saving.
      level++;
      return "lower";
    },
  };
}
