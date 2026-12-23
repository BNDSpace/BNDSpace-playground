import { expect, test, type Page } from "@playwright/test";

const setQuality = () => Object.assign(window, { testing: { quality: 0.3 } });
const mode = (page: Page) => page.locator("html");

async function expectStill(page: Page) {
  await expect(mode(page)).toHaveAttribute("data-mode", "still");
  await expect(page.locator("#scene canvas")).toHaveCount(0);
  await expect(page.locator("#planets")).toBeHidden();
  await expect(page.locator("#dock").getByRole("link")).toHaveCount(2);
  const ink = () => page.evaluate(() => getComputedStyle(document.body).color);
  const before = await ink();
  await page.getByRole("button", { name: "切换白天和夜晚" }).click();
  expect(await ink()).not.toBe(before);
}

const reasons: Record<string, (page: Page) => Promise<unknown>> = {
  "no WebGL2": (page) =>
    page.addInitScript(() => Reflect.deleteProperty(window, "WebGL2RenderingContext")),
  "WebGL2 refuses to start": (page) =>
    page.addInitScript(() => (HTMLCanvasElement.prototype.getContext = () => null)),
  "the scene doesn't compile": (page) =>
    page.addInitScript(() => {
      const original = WebGL2RenderingContext.prototype.shaderSource;
      WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
        original.call(this, shader, source + "broken");
      };
    }),
  "drawing throws": (page) =>
    page.addInitScript(() => {
      WebGL2RenderingContext.prototype.drawArrays = () => {
        throw new Error("no");
      };
    }),
  "less motion": (page) => page.emulateMedia({ reducedMotion: "reduce" }),
  "less data": (page) =>
    page.addInitScript(() =>
      Object.defineProperty(navigator, "connection", { value: { saveData: true } }),
    ),
};

for (const [reason, arrange] of Object.entries(reasons)) {
  test(`stays still: ${reason}`, async ({ page }) => {
    await arrange(page);
    await page.goto("/");
    await page.waitForTimeout(700);
    await expectStill(page);
  });
}

test("gives up when drawing is far too slow", async ({ page }) => {
  // Reports 400 ms for every frame to the real speed check.
  await page.addInitScript(() => {
    let now = performance.now();
    window.requestAnimationFrame = (draw) => window.setTimeout(() => draw((now += 400)), 5);
  });
  await page.goto("/");
  await expect(mode(page)).toHaveAttribute("data-mode", "live");
  await expectStill(page);
});

const loseContext = (page: Page) =>
  page.evaluate(() =>
    document
      .querySelector<HTMLCanvasElement>("#scene canvas")!
      .getContext("webgl2")!
      .getExtension("WEBGL_lose_context")!
      .loseContext(),
  );

test("a lost graphics connection comes back once, then stays still", async ({ page }) => {
  await page.addInitScript(setQuality);
  await page.goto("/");
  await expect(mode(page)).toHaveAttribute("data-mode", "live");
  await loseContext(page);
  await expect(mode(page)).toHaveAttribute("data-mode", "still");
  await expect(mode(page)).toHaveAttribute("data-mode", "live");
  await loseContext(page);
  await expect(mode(page)).toHaveAttribute("data-mode", "still");
  await page.waitForTimeout(2500);
  await expectStill(page);
});

test("asking for less motion stops the scene and keeps the keyboard's place", async ({ page }) => {
  await page.addInitScript(setQuality);
  await page.goto("/");
  await expect(mode(page)).toHaveAttribute("data-mode", "live");
  await page.locator('.planet[data-id="bndsphere"]').focus();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator('#dock [data-id="bndsphere"]')).toBeFocused();
  await expectStill(page);
});

test("the still picture suits the theme and the shape of the screen", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  const picture = () =>
    page.evaluate(() => getComputedStyle(document.querySelector("#scene")!).backgroundImage);
  await page.goto("/");
  expect(await picture()).toContain("/stills/day-wide.jpg");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await picture()).toContain("/stills/day-tall.jpg");
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await picture()).toContain("/stills/night-tall.jpg");
  for (const name of ["day-wide", "day-tall", "night-wide", "night-tall"]) {
    expect((await page.request.get(`/stills/${name}.jpg`)).headers()["content-type"]).toBe(
      "image/jpeg",
    );
  }
});
