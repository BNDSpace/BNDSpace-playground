import { startLobby } from "./live/lobby.ts";
import { createRenderer } from "./live/renderer.ts";
import { liveAllowed } from "./live/support.ts";
import { toggle } from "./theme.ts";

// The page arrives complete, as a still picture with links. This draws the live
// scene over it when the device can, and goes back whenever it can't.

const root = document.documentElement;
const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const lessMotion = matchMedia("(prefers-reduced-motion: reduce)");
let stop: (() => void) | null = null;
let restarts = 1; // after losing the graphics connection

function show(mode: "live" | "still") {
  const focused = document.activeElement as HTMLElement | null;
  const live = mode === "live";
  root.dataset.mode = mode;
  find("#planets").hidden = find("#sun").hidden = !live;
  find("#theme").hidden = live;
  // Keep a keyboard user on the same app.
  const id = focused?.dataset.id;
  if (id) {
    document
      .querySelectorAll<HTMLElement>(`[data-id="${id}"]`)
      .forEach((twin) => twin.getClientRects().length > 0 && twin.focus());
  } else if (focused?.matches("#sun, #theme")) {
    find(live ? "#sun" : "#theme").focus();
  }
}

function showStill() {
  find("#scene").replaceChildren();
  stop?.();
  stop = null;
  show("still");
}

async function showLive() {
  const canvas = document.createElement("canvas");
  const shapes = [...document.querySelectorAll<HTMLElement>(".planet")].map(
    (planet) => planet.dataset.shape!,
  );
  const renderer = await createRenderer(canvas, shapes);
  if (!renderer) return;
  if (lessMotion.matches) return renderer.dispose();
  canvas.addEventListener("webglcontextlost", () => {
    if (find("#scene").firstChild !== canvas) return; // we ended it ourselves
    showStill();
    if (restarts-- <= 0) return;
    // In the background it would only be lost again.
    if (document.hidden) document.addEventListener("visibilitychange", tryLive, { once: true });
    else setTimeout(tryLive, 1000);
  });
  find("#scene").replaceChildren(canvas);
  show("live");
  stop = startLobby(renderer, showStill);
}

function tryLive() {
  if (lessMotion.matches) return;
  showLive().catch((error: unknown) => {
    console.warn("The live scene stopped.", error);
    showStill();
  });
}

find("#theme").addEventListener("click", toggle);
find("#theme").hidden = false;

lessMotion.addEventListener("change", () => lessMotion.matches && stop && showStill());

const device = {
  // Array.at arrived together with everything else the scene needs, in 2021 and 2022.
  webgl2: "WebGL2RenderingContext" in window && "at" in Array.prototype,
  reducedMotion: lessMotion.matches,
  saveData: (navigator as { connection?: { saveData?: boolean } }).connection?.saveData ?? false,
};
if (liveAllowed(device)) tryLive();
