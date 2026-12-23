import { expect, test } from "@playwright/test";
import { pixels } from "./pixels.ts";

const mean = (data: number[]) =>
  data.filter((_, i) => i % 4 < 3).reduce((a, b) => a + b, 0) / (data.length * 0.75);

for (const [name, address, planets] of [
  ["the real apps", "/", 3],
  ["six apps", "http://127.0.0.1:4182/", 6],
] as const) {
  test(`${name} are drawn, by day and by night`, async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (m) => {
      if (["error", "warning"].includes(m.type())) problems.push(m.text());
    });
    await page.addInitScript(() => Object.assign(window, { testing: { quality: 0.5 } }));
    const brightness: number[] = [];
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto(address);
      await expect(page.locator(".planet")).toHaveCount(planets);
      await expect(page.locator("html")).toHaveAttribute("data-mode", "live");
      const data = await pixels(page);
      const colours = new Set<number>();
      for (let i = 0; i < data.length; i += 4) {
        colours.add((data[i]! >> 4) * 256 + (data[i + 1]! >> 4) * 16 + (data[i + 2]! >> 4));
      }
      expect(colours.size).toBeGreaterThan(60);
      brightness.push(mean(data));
      await page.screenshot({ path: test.info().outputPath(`${colorScheme}.png`) });
    }
    expect(brightness[0]! - brightness[1]!).toBeGreaterThan(50);
    expect(problems.filter((p) => !p.includes("GPU stall"))).toEqual([]);
  });
}
