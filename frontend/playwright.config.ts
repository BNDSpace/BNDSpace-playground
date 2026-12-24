import { defineConfig } from "@playwright/test";

// Two servers: the real app list with sign-in, and a full scene of six planets.
export const SESSION_KEY = "test-key-test-key-test-key-test-key";
const server = (port: number, env: Record<string, string>) => ({
  command: "go run ./cmd/playground",
  cwd: "..",
  url: `http://127.0.0.1:${port}/healthz`,
  env: { ADDR: `127.0.0.1:${port}`, ...env },
});

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // CI draws the scene on two processors without graphics, many times slower.
  timeout: process.env.CI ? 90_000 : 20_000,
  expect: { timeout: process.env.CI ? 30_000 : 5_000 },
  forbidOnly: !!process.env.CI,
  // Software drawing takes every core it can get.
  workers: process.env.CI ? 1 : 4,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:4181",
    locale: "zh-CN",
    trace: "retain-on-failure",
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  webServer: [
    server(4181, {
      OIDC_ISSUER: "http://127.0.0.1:1",
      OIDC_CLIENT_ID: "test",
      OIDC_CLIENT_SECRET: "test",
      ORIGIN: "http://127.0.0.1:4181",
      SESSION_KEY,
    }),
    server(4182, { APPS_FILE: "frontend/e2e/six-apps.json" }),
  ],
});
