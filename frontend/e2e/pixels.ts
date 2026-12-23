import type { Page } from "@playwright/test";

/** Reads the scene itself, never the still picture underneath. */
export const pixels = (page: Page) =>
  page.evaluate(async () => {
    const small = document.createElement("canvas");
    small.width = 64;
    small.height = 40;
    const pen = small.getContext("2d", { willReadFrequently: true })!;
    for (let tries = 0; tries < 300; tries++) {
      // This runs after the page's own frame, before the browser clears the canvas.
      await new Promise(requestAnimationFrame);
      const canvas = document.querySelector<HTMLCanvasElement>("#scene canvas");
      if (!canvas) continue;
      pen.drawImage(canvas, 0, 0, 64, 40);
      const data = [...pen.getImageData(0, 0, 64, 40).data];
      if (data.some((value, i) => i % 4 < 3 && value > 0)) return data;
    }
    throw new Error("the scene stayed blank");
  });
