export type Theme = "day" | "night";

const root = document.documentElement;
const light = matchMedia("(prefers-color-scheme: light)");
const listeners = new Set<() => void>();
const announce = () => listeners.forEach((listener) => listener());
light.addEventListener("change", announce);

/** The visitor's choice, or else the device's. */
export const current = (): Theme =>
  (root.dataset.theme as Theme | "") || (light.matches ? "day" : "night");

export function toggle() {
  root.dataset.theme = current() === "day" ? "night" : "day";
  try {
    // The server reads this, so the next page arrives in the right colours.
    document.cookie = `theme=${root.dataset.theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
  } catch {
    // Cookies are blocked. The choice lasts for this visit.
  }
  announce();
}

/** Returns a function that stops listening. */
export function onChange(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
