import type { Page } from "@playwright/test";

/** Reads the scene itself, or a part of it given in shares, never the still picture underneath. */
export const pixels = (page: Page, [x, y, w, h] = [0, 0, 1, 1]) =>
  page.evaluate(
    async ([x, y, w, h]) => {
      const small = document.createElement("canvas");
      small.width = 64;
      small.height = 40;
      const pen = small.getContext("2d", { willReadFrequently: true })!;
      for (let tries = 0; tries < 300; tries++) {
        // This runs after the page's own frame, before the browser clears the canvas.
        await new Promise(requestAnimationFrame);
        const canvas = document.querySelector<HTMLCanvasElement>("#scene canvas");
        if (!canvas) continue;
        const { width, height } = canvas;
        pen.drawImage(canvas, x! * width, y! * height, w! * width, h! * height, 0, 0, 64, 40);
        const data = [...pen.getImageData(0, 0, 64, 40).data];
        if (data.some((value, i) => i % 4 < 3 && value > 0)) return data;
      }
      throw new Error("the scene stayed blank");
    },
    [x, y, w, h],
  );
