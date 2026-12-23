// Runs the live scene: moves the planets, their links and the camera, and
// answers the pointer and keyboard.

import { current, onChange, toggle } from "../theme.ts";
import { frameCamera, isPortrait, project, unproject, type Camera, type View } from "./camera.ts";
import { createGovernor } from "./governor.ts";
import { createOrbits, type Orbits } from "./orbits.ts";
import type { Renderer } from "./renderer.ts";
import { createSand } from "./sand.ts";

const FLIGHT_MS = 700;
const BUSY_MS = 1500;
const SUN: [number, number, number] = [0, 1.25, 0];

/** Draws until the returned function is called, or until it is too slow. */
export function startLobby(renderer: Renderer, onTooSlow: () => void): () => void {
  const scene = document.querySelector<HTMLElement>("#scene")!;
  const nav = document.querySelector<HTMLElement>("#planets")!;
  const sun = document.querySelector<HTMLElement>("#sun")!;
  const dock = document.querySelector<HTMLElement>("#dock")!;
  const hint = document.querySelector<HTMLElement>("#hint")!;
  const planets = [...nav.querySelectorAll<HTMLElement>(".planet")];
  const touch = matchMedia("(pointer: coarse)");

  const sand = createSand();
  const governor = createGovernor();
  // Tests draw in software, so they fix the resolution instead of measuring speed.
  const testing = (window as { testing?: { quality: number; turned?: number } }).testing;
  const end = new AbortController();
  const listen = { signal: end.signal };

  let view: View;
  let camera: Camera;
  let orbits: Orbits | undefined;
  let portrait = false;
  let stale = true; // sizes need measuring again
  let request = 0;
  let last = performance.now();
  let active = last;
  let time = 0;
  let day = current() === "day" ? 1 : 0;
  let pointed = -1;
  const hot = planets.map(() => 0);
  const lean = { x: 0, y: 0 };
  const leanTo = { x: 0, y: 0 };
  let flight: { planet: number; began: number; timer: number } | null = null;

  const wake = () => (active = performance.now());
  const visible = (element: HTMLElement) => element.getClientRects().length > 0;

  function measure() {
    stale = false;
    const width = scene.clientWidth;
    const height = scene.clientHeight;
    const wasPortrait = portrait;
    portrait = isPortrait({ width, height });
    if (!orbits || portrait !== wasPortrait)
      orbits = createOrbits(planets.length, portrait, orbits?.turned ?? testing?.turned);

    // On wide screens they sit in the corners and cover nothing that matters.
    const covering = (portrait ? [dock, hint] : []).filter(visible);
    const top = Math.min(height, ...covering.map((e) => e.getBoundingClientRect().top));
    view = { width, height, dock: height - top };

    // On touch screens the fixed buttons take over, so apps are not announced twice.
    nav.setAttribute("aria-hidden", String(touch.matches));
    for (const planet of planets) planet.tabIndex = touch.matches ? -1 : 0;

    const density =
      Math.min(devicePixelRatio, touch.matches ? 1.6 : 1.25) * (testing?.quality ?? governor.scale);
    renderer.resize(width * density, height * density, portrait);
  }

  function place(element: HTMLElement, point: [number, number, number], radius: number, min = 0) {
    const { x, y, scale } = project(camera, view, point);
    const r = Math.max(min, scale * radius);
    element.style.transform = `translate(${x - r}px, ${y - r}px)`;
    element.style.width = element.style.height = `${r * 2}px`;
  }

  function frame(now: number) {
    request = requestAnimationFrame(frame);

    // 60 frames a second at most, and 30 on an idle phone, once it draws fast enough.
    const idle = touch.matches && !flight && now - active > BUSY_MS && governor.calm;
    const passed = Math.max(0, now - last);
    if (passed < (idle ? 28 : 12)) return;
    last = now;
    if (!testing) {
      // An idle phone waits on purpose, up to two frames of a 60 Hz screen.
      const verdict = governor.frame(idle && passed < 36 ? 16 : passed);
      if (verdict === "stop") return onTooSlow();
      if (verdict === "lower") stale = true;
    }
    if (stale) measure();

    const dt = Math.min(0.05, passed / 1000);
    const ease = (from: number, to: number, rate: number) =>
      from + (to - from) * (1 - Math.exp(-dt * rate));
    time += dt;
    day = ease(day, current() === "day" ? 1 : 0, 5);
    lean.x = ease(lean.x, leanTo.x, 4);
    lean.y = ease(lean.y, leanTo.y, 4);
    hot.forEach((heat, i) => (hot[i] = ease(heat, i === pointed ? 1 : 0, 9)));
    orbits!.step(dt, pointed >= 0 || flight !== null);
    if (sand.step(passed / 1000)) renderer.marks(sand.canvas);
    draw(now);
  }

  function draw(now: number) {
    const { size, radius } = orbits!;
    const positions = orbits!.positions();
    const along = flight ? Math.min(1, Math.max(0, (now - flight.began) / FLIGHT_MS)) : 0;
    const t = along < 0.5 ? 4 * along ** 3 : 1 - (2 - 2 * along) ** 3 / 2;
    camera = frameCamera(
      view,
      flight && { target: positions[flight.planet]!, size, t },
      portrait ? undefined : lean,
    );
    renderer.draw({
      camera,
      time,
      day,
      size,
      orbits: radius,
      planets: positions.map((p, i) => ({ p, hot: hot[i]! })),
    });
    positions.forEach((p, i) => {
      const planet = planets[i]!;
      // The link stays put during a hop, or it would leave the pointer behind.
      place(planet, flight ? p : [p[0], size, p[2]], size * 1.12);
      planet.style.opacity = String(Math.max(0, 1 - t * 3));
      planet.style.zIndex = String(Math.round(p[2]) + 10);
      // In front, the label would cover the title.
      planet.classList.toggle("up", p[2] > 3);
    });
    place(sun, SUN, 0.95, 24);
  }

  function point(i: number) {
    wake();
    if (pointed === i) return;
    pointed = i;
    if (i >= 0) orbits!.hop(i);
  }

  function land() {
    clearTimeout(flight?.timer);
    if (flight) pointed = -1;
    flight = null;
    wake();
  }

  /** Flies to the planet, then opens its app. */
  function open(event: MouseEvent, i: number, link: HTMLAnchorElement) {
    // A keyboard or a screen reader goes straight there. New tabs are left alone.
    const plain = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
    if (event.detail === 0 || event.button !== 0 || !plain) return;
    event.preventDefault();
    if (flight) return;
    wake();
    // A timer, not the last frame, so that slow drawing can't hold anyone up.
    const timer = window.setTimeout(() => {
      location.assign(link.href);
      // Still here much later: the app didn't open, so give the lobby back.
      if (flight) flight.timer = window.setTimeout(land, 8000);
    }, FLIGHT_MS);
    flight = { planet: i, began: performance.now(), timer };
  }

  // Before anything listens, so that a scene that can't draw leaves nothing behind.
  measure();
  draw(last);

  planets.forEach((planet, i) => {
    planet.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && point(i), listen);
    planet.addEventListener("pointerleave", () => point(-1), listen);
    planet.addEventListener("focus", () => planet.matches(":focus-visible") && point(i), listen);
    planet.addEventListener("blur", () => point(-1), listen);
    planet.addEventListener(
      "click",
      (e) => {
        if (planet instanceof HTMLAnchorElement) return open(e, i, planet);
        wake();
        orbits!.hop(i);
      },
      listen,
    );
    const button = dock.querySelector<HTMLAnchorElement>(`[data-id="${planet.dataset.id}"]`);
    button?.addEventListener("click", (e) => open(e, i, button), listen);
  });
  sun.addEventListener("click", toggle, listen);

  // Anything else the visitor chooses ends a flight, and so does returning to a
  // lobby that an app was opened over.
  document.querySelector("header")!.addEventListener("click", land, listen);
  document.addEventListener("keydown", (e) => e.key === "Escape" && land(), listen);
  document.addEventListener("visibilitychange", () => !document.hidden && land(), listen);

  const mark = (event: PointerEvent) => {
    if (!event.isPrimary || flight) return;
    wake();
    if (event.pointerType === "mouse") {
      leanTo.x = (event.clientX / view.width) * 2 - 1;
      leanTo.y = (event.clientY / view.height) * 2 - 1;
    }
    const at = unproject(camera, view, event.clientX, event.clientY);
    if (at) sand.mark(...at, event.buttons > 0);
    else sand.lift();
  };
  scene.addEventListener("pointermove", mark, listen);
  scene.addEventListener(
    "pointerdown",
    (e) => {
      if (e.isPrimary) sand.lift();
      mark(e);
    },
    listen,
  );
  for (const name of ["pointerup", "pointerleave", "pointercancel"] as const) {
    scene.addEventListener(name, (e) => e.isPrimary && sand.lift(), listen);
  }

  // Back from an app, with this page kept in memory as it was: zoomed in.
  addEventListener(
    "pageshow",
    (e) => {
      if (!e.persisted) return;
      land();
      draw(performance.now());
    },
    listen,
  );
  const resized = new ResizeObserver(() => (stale = true));
  for (const element of [scene, dock, hint]) resized.observe(element);
  touch.addEventListener("change", () => (stale = true), listen);
  const quiet = onChange(wake);

  // A keyboard user may already be on a planet.
  pointed = planets.findIndex((planet) => planet.matches(":focus-visible"));
  request = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(request);
    clearTimeout(flight?.timer);
    end.abort();
    resized.disconnect();
    quiet();
    renderer.dispose();
  };
}
