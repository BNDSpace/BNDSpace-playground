// Redraws the four still pictures from the live scene. Run it after `npm run build`
// whenever a planet is added or the scene changes, on a computer with real graphics.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const ADDRESS = "127.0.0.1:4183";
const root = join(import.meta.dirname, "../..");
const server = spawn("go", ["run", "./cmd/playground"], {
  cwd: root,
  env: { ...process.env, ADDR: ADDRESS, OIDC_ISSUER: "" },
  stdio: "inherit",
  detached: true,
});

try {
  for (let tries = 0; ; tries++) {
    // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request
    if (await fetch(`http://${ADDRESS}/healthz`).catch(() => null)) break;
    if (tries > 100) throw new Error("the server did not start");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const browser = await chromium.launch({ channel: "chromium" });
  for (const [shape, width, height, pixels] of [
    // Wider than most screens: the scene is framed by height, so the sides are cropped.
    ["wide", 1980, 900, 2376],
    ["tall", 390, 844, 1080],
  ] as const) {
    for (const [theme, colorScheme] of [
      ["day", "light"],
      ["night", "dark"],
    ] as const) {
      const page = await browser.newPage({
        viewport: { width, height },
        colorScheme,
        hasTouch: shape === "tall",
        isMobile: shape === "tall",
      });
      await page.addInitScript(
        (quality) => Object.assign(window, { testing: { quality } }),
        pixels / width,
      );
      await page.goto(`http://${ADDRESS}/`);
      await page.waitForSelector("#scene canvas");
      const picture = await page.evaluate(async () => {
        // Runs after the page's own frame, before the browser clears the canvas.
        await new Promise(requestAnimationFrame);
        return document.querySelector("canvas")!.toDataURL("image/jpeg", 0.82);
      });
      const bytes = Buffer.from(picture.split(",")[1]!, "base64");
      if (bytes.length < 50_000) throw new Error(`${theme}-${shape} looks blank`);
      writeFileSync(join(root, `frontend/public/stills/${theme}-${shape}.jpg`), bytes);
      console.log(`${theme}-${shape}: ${Math.round(bytes.length / 1000)} kB`);
      await page.close();
    }
  }
  await browser.close();
} finally {
  process.kill(-server.pid!);
}
