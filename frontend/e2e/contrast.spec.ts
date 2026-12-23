import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PNG } from "pngjs";

for (const colorScheme of ["light", "dark"] as const) {
  for (const locale of ["zh-CN", "en"]) {
    test(`the still page has no accessibility faults: ${colorScheme}, ${locale}`, async ({
      browser,
      baseURL,
    }) => {
      const context = await browser.newContext({ colorScheme, locale, reducedMotion: "reduce" });
      const page = await context.newPage();
      await page.goto(`${baseURL}/?notice=signin-failed`);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await context.close();
    });
  }

  // axe can't judge text over a picture, so compare each letter's pixels with what
  // lies behind them, all the way around the orbits.
  test(`text stays readable over the scene: ${colorScheme}`, async ({ browser, baseURL }) => {
    const results = await Promise.all(
      [0, 1, 2, 3].map(async (part) => {
        const context = await browser.newContext({
          colorScheme,
          viewport: { width: 1000, height: 640 },
        });
        const page = await context.newPage();
        const found: { where: string; readable: number }[] = [];
        for (const step of [part, part + 4]) {
          const turned = (step / 8) * 2 * Math.PI;
          await page.addInitScript(
            (value) => Object.assign(window, { testing: { quality: 0.6, turned: value } }),
            turned,
          );
          await page.goto(baseURL!);
          await expect(page.locator("html")).toHaveAttribute("data-mode", "live");
          found.push(...(await readability(page, turned)));
        }
        await context.close();
        return found;
      }),
    );
    for (const { where, readable } of results.flat()) {
      expect.soft(readable, where).toBeGreaterThan(0.95);
    }
    expect(results.flat().length).toBeGreaterThan(40);
  });
}

type Pixel = [number, number, number];

const luminance = (pixel: Pixel) => {
  const [r, g, b] = pixel.map((v) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  ) as Pixel;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** For each piece of text, the share of its pixels with a contrast of 4.5 or more. */
async function readability(page: import("@playwright/test").Page, turned: number) {
  // Hold the scene still, so that both pictures match except for the letters.
  await page.evaluate(() => (window.requestAnimationFrame = () => 0));
  await page.waitForTimeout(100);
  const texts = await page.evaluate(() =>
    [...document.querySelectorAll(".planet b, .planet small, .when-live, .tools a")]
      .map((e) => {
        const { x, y, width, height } = e.getBoundingClientRect();
        const ink = getComputedStyle(e).color.match(/\d+/g)!.map(Number);
        return { text: e.textContent!, x, y, width, height, ink };
      })
      .filter((t) => t.width > 0),
  );
  const shown = PNG.sync.read(await page.screenshot());
  await page.evaluate(() =>
    document
      .querySelectorAll<HTMLElement>(".planet, #hint, .tools a")
      .forEach((e) => (e.style.color = "transparent")),
  );
  const hidden = PNG.sync.read(await page.screenshot());
  const at = (png: PNG, x: number, y: number) =>
    [0, 1, 2].map((c) => png.data[(y * png.width + x) * 4 + c]) as Pixel;

  return texts.map((t) => {
    const ink = luminance(t.ink as Pixel);
    let letters = 0;
    let good = 0;
    for (let y = Math.max(0, Math.floor(t.y)); y < Math.min(shown.height, t.y + t.height); y++) {
      for (let x = Math.max(0, Math.floor(t.x)); x < Math.min(shown.width, t.x + t.width); x++) {
        const a = at(shown, x, y);
        // Only pixels mostly covered by a letter.
        if (a.some((v, c) => Math.abs(v - t.ink[c]!) > 60)) continue;
        const behind = at(hidden, x, y);
        if (a.every((v, c) => Math.abs(v - behind[c]!) < 20)) continue;
        const other = luminance(behind);
        letters++;
        if ((Math.max(ink, other) + 0.05) / (Math.min(ink, other) + 0.05) >= 4.5) good++;
      }
    }
    return { where: `${t.text} at ${turned.toFixed(2)}`, readable: letters ? good / letters : 0 };
  });
}
