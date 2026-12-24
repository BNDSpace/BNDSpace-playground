import { chromium, expect, test, type Page } from "@playwright/test";
import { pixels } from "./pixels.ts";

const planet = (page: Page, id: string) => page.locator(`.planet[data-id="${id}"]`);
// Averages 8 by 8 blocks, because the fine rake lines shimmer by themselves.
const blocks = (data: number[]) => {
  const sums = new Array<number>(40).fill(0);
  data.forEach((value, i) => {
    if (i % 4 === 3) return;
    const x = Math.floor(((i >> 2) % 64) / 8);
    const y = Math.floor((i >> 8) / 8);
    sums[y * 8 + x]! += value / (64 * 3);
  });
  return sums;
};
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

/** How far the picture around a planet's top changes from now on, at most. */
async function hopSize(page: Page, id: string, act: () => Promise<unknown>) {
  const box = (await planet(page, id).boundingBox())!;
  const area: [number, number, number, number] = [
    box.x / 800,
    (box.y - box.height * 0.45) / 500,
    box.width / 800,
    box.height / 1000,
  ];
  const before = blocks(await pixels(page, area));
  await act();
  let most = 0;
  for (let i = 0; i < 12; i++) {
    const now = blocks(await pixels(page, area));
    most = Math.max(most, ...now.map((value, k) => Math.abs(value - before[k]!)));
  }
  return most;
}

for (const id of ["bbs", "next"]) {
  test(`pointing at, tabbing to or pressing a planet makes it hop: ${id}`, async ({ page }) => {
    await live(page);
    const { x, y } = await centre(page, `.planet[data-id="${id}"]`);
    expect(await hopSize(page, id, async () => {})).toBeLessThan(5);
    expect(await hopSize(page, id, () => page.mouse.move(x, y))).toBeGreaterThan(6);
    await page.waitForTimeout(1200);
    if (id === "next") {
      expect(await hopSize(page, id, () => page.mouse.click(x, y))).toBeGreaterThan(6);
      expect(new URL(page.url()).pathname).toBe("/");
      await page.waitForTimeout(1200);
    }
    await page.mouse.move(5, 250);
    const tab = async () => {
      await page.locator("#planets").evaluate((nav, id) => {
        const all = [...nav.querySelectorAll<HTMLElement>(".planet")];
        all[(all.findIndex((e) => e.dataset.id === id) + all.length - 1) % all.length]!.focus();
      }, id);
      if (id === "bbs") await planet(page, id).focus();
      else await page.keyboard.press("Tab");
    };
    await page.keyboard.press("Tab"); // the browser now knows a keyboard is in use
    expect(await hopSize(page, id, tab)).toBeGreaterThan(6);
  });
}

test("the link stays under the pointer while its planet hops", async ({ page }) => {
  await live(page);
  const label = (await planet(page, "bndsphere").locator("span").boundingBox())!;
  await page.mouse.move(label.x + label.width / 2, label.y + label.height - 3);
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(80);
    expect(await planet(page, "bndsphere").evaluate((e) => e.matches(":hover"))).toBe(true);
  }
});

test("pointing at a planet holds the orbits", async ({ page }) => {
  await live(page);
  const at = () => centre(page, '.planet[data-id="bndsphere"]');
  const bbs = await centre(page, '.planet[data-id="bbs"]');
  await page.mouse.move(bbs.x, bbs.y);
  await page.waitForTimeout(1500);
  const held = await at();
  await page.waitForTimeout(1500);
  const still = await at();
  expect(Math.hypot(still.x - held.x, still.y - held.y)).toBeLessThan(1.5);
  await page.mouse.move(5, 250);
  await expect
    .poll(async () => Math.hypot((await at()).x - still.x, (await at()).y - still.y))
    .toBeGreaterThan(3);
});

test("choosing something else during a flight wins", async ({ page }) => {
  await live(page);
  // Both from inside the page, so that slow drawing can't let the flight finish first.
  await page.evaluate(() => {
    const click = { bubbles: true, cancelable: true, detail: 1 };
    document
      .querySelector('.planet[data-id="bndsphere"]')!
      .dispatchEvent(new MouseEvent("click", click));
    setTimeout(() => document.querySelector<HTMLElement>("header a[lang=en]")!.click(), 100);
  });
  await page.waitForTimeout(1200);
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("a click opens the app in this tab within a second or so", async ({ page }) => {
  await live(page);
  const began = Date.now();
  await planet(page, "bndsphere").click({ force: true });
  await page.waitForURL("https://bndspace.cn/");
  // 0.7 s of flight, plus slow drawing
  expect(Date.now() - began).toBeLessThan(process.env.CI ? 6000 : 2500);
});

for (const key of [false, true]) {
  test(key ? "the keyboard skips the flight" : "a click flies to the planet", async ({ page }) => {
    // "No content" leaves the lobby on screen to be looked at.
    await page.route("https://bndspace.cn/", (route) => route.fulfill({ status: 204 }));
    await live(page);
    const before = await centre(page, '.planet[data-id="bndsphere"]');
    const asked = page.waitForRequest("https://bndspace.cn/");
    if (key) await planet(page, "bndsphere").press("Enter", { noWaitAfter: true });
    else await planet(page, "bndsphere").click({ force: true, noWaitAfter: true });
    await asked;
    const grown = async () =>
      (await centre(page, '.planet[data-id="bndsphere"]')).size / before.size;
    if (key) {
      await page.waitForTimeout(500);
      expect(await grown()).toBeLessThan(1.2);
    } else {
      await expect.poll(grown).toBeGreaterThan(2);
    }
  });
}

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
    await page.waitForFunction(() => "restored" in window);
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
  await page.addInitScript(() => {
    // Turned so that no planet's shadow crosses the corner.
    Object.assign(window, { testing: { quality: 0.3, turned: -1.35 }, skipped: 0 });
    // Lets the test skip time. Playwright's own clock runs outside the browser's frames,
    // where the canvas may already be cleared.
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (draw) =>
      real((now) => draw(now + (window as unknown as { skipped: number }).skipped));
  });
  await live(page);
  const difference = (a: number[], b: number[]) =>
    Math.max(...blocks(a).map((value, i) => Math.abs(value - blocks(b)[i]!)));
  // Far from any planet, whose own movement would also change the picture.
  const read = () => pixels(page, [0, 0.76, 0.15, 0.24]);
  // The camera leans towards the pointer, so let it settle where the stroke starts and ends.
  await page.mouse.move(60, 440);
  await page.waitForTimeout(1500);
  const clean = await read();
  await page.mouse.down();
  await page.mouse.move(100, 480, { steps: 8 });
  await page.mouse.move(60, 440, { steps: 8 });
  await page.mouse.up();
  const marked = await read();
  expect(difference(clean, marked)).toBeGreaterThan(6);
  await page.evaluate(() => Object.assign(window, { skipped: 25_000 }));
  expect(difference(clean, await read())).toBeLessThan(2);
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
  // Turned so that one planet is right at the front.
  await page.addInitScript(() =>
    Object.assign(window, { testing: { quality: 0.3, turned: 1.68 } }),
  );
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
