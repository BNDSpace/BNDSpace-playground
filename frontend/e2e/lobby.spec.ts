import { chromium, expect, test, type Page } from "@playwright/test";
import { pixels } from "./pixels.ts";

const planet = (page: Page, id: string) => page.locator(`.planet[data-id="${id}"]`);
const live = async (page: Page, address = "/") => {
  await page.goto(address);
  await expect(page.locator("html")).toHaveAttribute("data-mode", "live");
};
const centre = async (page: Page, selector: string) => {
  const box = (await page.locator(selector).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, size: box.width };
};

test.use({ viewport: { width: 800, height: 500 } });
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => Object.assign(window, { testing: { quality: 0.3 } }));
  // Stand-ins for the apps, so no test leaves this computer.
  await context.route(/^https:/, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>app</title>" }),
  );
});

test("pointing at a planet makes it hop and holds the orbits", async ({ page }) => {
  await live(page);
  const rest = await centre(page, '.planet[data-id="bbs"]');
  await page.mouse.move(rest.x, rest.y);
  await expect
    .poll(async () => (await centre(page, '.planet[data-id="bbs"]')).y)
    .toBeLessThan(rest.y - 5);
  await page.waitForTimeout(1500);
  const held = await centre(page, '.planet[data-id="bndsphere"]');
  await page.waitForTimeout(1500);
  const still = await centre(page, '.planet[data-id="bndsphere"]');
  expect(Math.hypot(still.x - held.x, still.y - held.y)).toBeLessThan(1.5);
  await page.mouse.move(5, 250);
  await expect
    .poll(async () => {
      const now = await centre(page, '.planet[data-id="bndsphere"]');
      return Math.hypot(now.x - still.x, now.y - still.y);
    })
    .toBeGreaterThan(3);
});

test("a click flies to the planet and opens the app in this tab", async ({ page }) => {
  await live(page);
  const before = await centre(page, '.planet[data-id="bndsphere"]');
  const began = Date.now();
  await planet(page, "bndsphere").click({ force: true });
  await expect
    .poll(async () => (await centre(page, '.planet[data-id="bndsphere"]')).size, {
      intervals: [50],
    })
    .toBeGreaterThan(before.size * 1.2);
  await page.waitForURL("https://bndspace.cn/");
  expect(Date.now() - began).toBeLessThan(2500); // 0.7 s of flight, plus slow drawing
});

test("the keyboard opens an app without a flight", async ({ page }) => {
  await live(page);
  await planet(page, "bbs").focus();
  const before = await centre(page, '.planet[data-id="bbs"]');
  await page.evaluate(() =>
    addEventListener("pagehide", () => {
      const box = document.querySelector('.planet[data-id="bbs"]')!.getBoundingClientRect();
      sessionStorage.setItem("size", String(box.width));
    }),
  );
  await page.keyboard.press("Enter");
  await page.waitForURL("https://bbs.bndspace.cn/");
  await page.goBack();
  const size = Number(await page.evaluate(() => sessionStorage.getItem("size")));
  expect(size).toBeLessThan(before.size * 1.2);
});

test("a modified click opens a new tab and leaves this one alone", async ({ page, context }) => {
  await live(page);
  const before = await centre(page, '.planet[data-id="bndsphere"]');
  const opened = context.waitForEvent("page");
  await planet(page, "bndsphere").click({ force: true, modifiers: ["ControlOrMeta"] });
  await (await opened).waitForURL("https://bndspace.cn/");
  await page.waitForTimeout(1000);
  expect(new URL(page.url()).pathname).toBe("/");
  expect((await centre(page, '.planet[data-id="bndsphere"]')).size).toBeLessThan(before.size * 1.2);
});

test("the forming planet goes nowhere", async ({ page }) => {
  await live(page);
  const address = page.url();
  await planet(page, "next").click({ force: true });
  await page.waitForTimeout(1200);
  expect(page.url()).toBe(address);
});

for (const cached of [true, false]) {
  test(`Back shows the normal lobby, ${cached ? "kept in memory" : "loaded again"}`, async ({
    baseURL,
  }) => {
    // Playwright switches off the browser's page cache by default, and its small
    // headless build has none.
    const browser = await chromium.launch({
      channel: "chromium",
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
      ignoreDefaultArgs: cached ? ["--disable-back-forward-cache"] : [],
    });
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    await page.addInitScript(() => {
      Object.assign(window, { testing: { quality: 0.3 } });
      addEventListener("pageshow", (e) => Object.assign(window, { restored: e.persisted }));
    });
    // No interception here, because it also turns the page cache off. The second
    // server stands in for the app.
    await live(page, baseURL);
    await page.evaluate(() => {
      const link = document.querySelector<HTMLAnchorElement>('.planet[data-id="bndsphere"]')!;
      link.href = "http://localhost:4182/healthz";
    });
    const before = await centre(page, '.planet[data-id="bndsphere"]');
    await planet(page, "bndsphere").click({ force: true });
    await page.waitForURL("**/healthz");
    // A page from the cache never loads again, so don't wait for that.
    await page.goBack({ waitUntil: "commit" });
    expect(await page.evaluate(() => (window as { restored?: boolean }).restored)).toBe(cached);
    await expect(page.locator("html")).toHaveAttribute("data-mode", "live");
    await expect
      .poll(async () => (await centre(page, '.planet[data-id="bndsphere"]')).size)
      .toBeLessThan(before.size * 1.2);
    await page.waitForTimeout(1000);
    expect(new URL(page.url()).pathname).toBe("/");
    await browser.close();
  });
}

test("a stroke in the sand shows, then fades", async ({ page }) => {
  await page.clock.install();
  await live(page);
  const difference = (a: number[], b: number[]) =>
    a.reduce((worst, value, i) => Math.max(worst, Math.abs(value - b[i]!)), 0);
  // Far from any planet, whose own movement would also change the picture.
  const corner = (data: number[]) => data.filter((_, i) => i >= 4 * 64 * 30 && (i / 4) % 64 < 9);
  const read = async () => corner(await pixels(page));
  const clean = await read();
  await page.mouse.move(20, 400);
  await page.mouse.down();
  await page.mouse.move(100, 480, { steps: 12 });
  await page.mouse.up();
  const marked = await read();
  expect(difference(clean, marked)).toBeGreaterThan(25);
  await page.clock.fastForward(25_000);
  expect(difference(clean, await read())).toBeLessThan(difference(clean, marked) / 2);
});

test.describe("day and night", () => {
  test.use({ colorScheme: "dark" });
  const ink = (page: Page) => page.evaluate(() => getComputedStyle(document.body).color);
  const DAY = "rgb(10, 31, 77)";
  const NIGHT = "rgb(255, 255, 255)";

  test("the sun switches, and the server remembers", async ({ page }) => {
    await live(page);
    expect(await ink(page)).toBe(NIGHT);
    await page.locator("#sun").click({ force: true });
    expect(await ink(page)).toBe(DAY);
    const html = await (await page.context().request.get("/")).text();
    expect(html).toContain('data-theme="day"');
    await page.emulateMedia({ colorScheme: "light" });
    await page.locator("#sun").click({ force: true });
    await page.reload();
    expect(await ink(page)).toBe(NIGHT);
  });

  test("the scene follows the device until the sun is pressed", async ({ page }) => {
    await live(page);
    const sum = async () => (await pixels(page)).reduce((a, b) => a + b, 0);
    const night = await sum();
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(sum).toBeGreaterThan(night * 1.3);
    expect(await ink(page)).toBe(DAY);
  });

  test("the sun works when cookies are blocked", async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(Document.prototype, "cookie", {
        get: () => "",
        set: () => {
          throw new DOMException("blocked", "SecurityError");
        },
      }),
    );
    await live(page);
    await page.locator("#sun").click({ force: true });
    expect(await ink(page)).toBe(DAY);
  });
});

for (const [name, width, height] of [
  ["phone", 390, 844],
  ["phone on its side", 844, 390],
  ["tablet", 1024, 768],
] as const) {
  test.describe(`touch: ${name}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("has fixed buttons, and each app is announced once", async ({ page }) => {
      await live(page);
      await expect(page.getByRole("link", { name: "BNDSphere" })).toHaveCount(1);
      const dock = page.locator('#dock [data-id="bndsphere"]');
      await expect(dock).toBeInViewport({ ratio: 1 });
      expect(await page.locator('.planet:not([tabindex="-1"])').count()).toBe(0);
      const portrait = width < height;
      await expect(planet(page, "bbs").locator("small")).toBeVisible({
        visible: !portrait && height > 480,
      });
      await expect(page.locator("#hint")).toBeVisible({ visible: height > 480 });
      await dock.tap();
      await page.waitForURL("https://bndspace.cn/");
    });
  });
}

test("without touch, planets are the links", async ({ page }) => {
  await live(page);
  await expect(page.locator("#dock")).toBeHidden();
  await expect(page.getByRole("link", { name: "BNDSphere" })).toHaveCount(1);
  await page.keyboard.press("Tab");
  const reached: (string | undefined)[] = [];
  for (let i = 0; i < 6; i++) {
    reached.push(await page.evaluate(() => (document.activeElement as HTMLElement)?.dataset.id));
    await page.keyboard.press("Tab");
  }
  expect(reached).toEqual(expect.arrayContaining(["bbs", "bndsphere", "next"]));
});

test("labels stay on the page and move above planets at the front", async ({ page }) => {
  await page.goto("http://127.0.0.1:4182/");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "live");
  const places = await page.locator(".planet").evaluateAll((all) =>
    all.map((e) => {
      const ball = e.getBoundingClientRect();
      const label = e.querySelector("span")!.getBoundingClientRect();
      return {
        y: ball.y + ball.height / 2,
        above: label.y < ball.y,
        left: label.left,
        right: label.right,
        top: label.top,
        bottom: label.bottom,
      };
    }),
  );
  places.sort((a, b) => a.y - b.y);
  expect(places.at(-1)!.above).toBe(true);
  expect(places[0]!.above).toBe(false);
  for (const place of places) {
    expect(place.left).toBeGreaterThanOrEqual(0);
    expect(place.right).toBeLessThanOrEqual(800);
    expect(place.top).toBeGreaterThanOrEqual(0);
    expect(place.bottom).toBeLessThanOrEqual(500);
  }
});
