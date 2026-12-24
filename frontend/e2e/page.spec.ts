import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { SESSION_KEY } from "../playwright.config.ts";

// The page as the server sends it. These run on the built files, not the source.

export const sessionCookie = (name: string) => {
  const value = { Subject: "1", Name: name, Expires: Math.floor(Date.now() / 1000) + 3600 };
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  const signature = createHmac("sha256", SESSION_KEY)
    .update(`"__Host-session" "http://127.0.0.1:1" "test" "${payload}"`)
    .digest("base64url");
  return `__Host-session=${payload}.${signature}`;
};

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("both apps open and the language switches", async ({ page }) => {
    await page.goto("/");
    const dock = page.locator("#dock");
    await expect(dock.getByRole("link")).toHaveCount(2);
    await expect(dock.getByRole("link", { name: "BNDSphere" })).toHaveAttribute(
      "href",
      "https://bndspace.cn",
    );
    await expect(page.locator("#planets, #sun, #theme")).toHaveCount(3);
    for (const id of ["#planets", "#sun", "#theme"]) await expect(page.locator(id)).toBeHidden();

    await page.getByRole("link", { name: "English" }).click();
    await expect(dock.getByText("Clubs and activities")).toBeVisible();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });
});

test("nothing on the page is refused by its security policy", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("requestfailed", (request) => problems.push(request.url()));
  await page.goto("/");
  await page.evaluate(() => document.fonts.load('100px "Playground Title"', "Playground"));
  expect(await page.evaluate(() => document.fonts.check('100px "Playground Title"'))).toBe(true);
  const colour = page.locator('#dock [data-id="bbs"]');
  expect(await colour.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(
    "rgb(194, 58, 43)",
  );
  expect(problems).toEqual([]);
});

test.describe("signed in with the longest username", () => {
  test.use({
    viewport: { width: 320, height: 568 },
    extraHTTPHeaders: { Cookie: sessionCookie("长".repeat(32)) },
  });

  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    test(`fits a narrow phone, with motion: ${reducedMotion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await page.goto("/");
      if (reducedMotion === "reduce")
        await expect(page.locator("#theme")).toBeInViewport({ ratio: 1 });
      const name = page.locator("#user summary");
      await expect(name).toBeInViewport({ ratio: 1 });
      const logo = (await page.locator("h1 img").boundingBox())!;
      const tools = (await page.locator(".tools").boundingBox())!;
      expect(tools.x).toBeGreaterThanOrEqual(logo.x + logo.width);
      expect((await name.boundingBox())!.width).toBeGreaterThan(50);
      await name.click();
      await expect(page.getByRole("button", { name: "退出登录" })).toBeInViewport({ ratio: 1 });
    });
  }
});

test("the sign-in button fits a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const lang of ["zh-CN", "en"]) {
    await page.goto(`/?lang=${lang}`);
    await expect(page.locator(".primary")).toBeInViewport({ ratio: 1 });
  }
});

test("the stylesheet avoids what phones from 2021 don't know", async ({ page }) => {
  await page.goto("/");
  const css = await page.evaluate(async () => {
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
    return (await Promise.all(links.map(async (l) => (await fetch(l.href)).text()))).join("");
  });
  expect(css).not.toMatch(/@media not|[;{](translate|scale|rotate):|\(width[<>]/);
});

test("an unreachable Auth leaves the visitor in the lobby", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: "登录" }).click();
  await expect(page.getByRole("status")).toHaveText("暂时连不上登录服务，稍后再试。");
  await expect(page.getByRole("link", { name: /BNDSphere|BBS/ })).toHaveCount(2);
});
