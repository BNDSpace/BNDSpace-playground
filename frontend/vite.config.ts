import { defineConfig } from "vite";

export default defineConfig({
  build: {
    // The page's security policy refuses inlined files.
    assetsInlineLimit: 0,
    modulePreload: false,
    target: "es2022",
  },
});
