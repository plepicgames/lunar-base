import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Page } from "@playwright/test";
import type { RunOptions } from "axe-core";
import { expect, test } from "./fixtures.ts";
import { early } from "./phone/games.ts";
import { openTable } from "./server.ts";

// Rows 12 and 13 of docs/working/visuals/plan.md: with the fancy visuals on, the moon is drawn
// behind the table, on the desk and on the phone. With them off, and for a player who asked for
// less motion, the table keeps the picture it always had and the scene's file is not fetched.

type Axe = typeof import("axe-core");

const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const RULES: RunOptions = {
  runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
  resultTypes: ["violations"],
};

const WINDOWS = [
  { name: "desk", viewport: { width: 1440, height: 900 }, hasTouch: false },
  { name: "phone", viewport: { width: 390, height: 844 }, hasTouch: true },
];

const fancy = (page: Page, value: "on" | "off") =>
  page.addInitScript((to) => window.localStorage.setItem("lunar-base.fancy", to), value);

/** The files of the scene that the page fetched. */
function fetched(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (/\/moon-[^/]*\.js$/.test(request.url())) urls.push(request.url());
  });
  return urls;
}

for (const { name, viewport, hasTouch } of WINDOWS) {
  test.describe(`the moon behind the table, ${name}`, () => {
    test.use({ viewport, hasTouch, isMobile: hasTouch, scene: true });

    test("is drawn with the fancy visuals on, and takes no press and no name", async ({
      page,
    }, info) => {
      await fancy(page, "on");
      await page.addInitScript(AXE);
      await openTable(page, await early());
      await expect(page.locator("html")).toHaveAttribute("data-scene", "", { timeout: 15_000 });
      const canvas = page.locator("canvas");
      await expect(canvas).toHaveCount(1);
      await expect(canvas).toHaveAttribute("aria-hidden", "true");
      await expect(canvas).toHaveCSS("pointer-events", "none");
      // Nothing between the canvas and the cards keeps the picture the table had before.
      const pictures = await page.locator("[data-layout]").evaluate((table) => {
        const kept: string[] = [];
        let veils = 0;
        for (let at: Element | null = table; at !== null; at = at.parentElement) {
          const { backgroundImage, backgroundColor } = getComputedStyle(at);
          if (backgroundImage.includes("url(")) kept.push(backgroundImage);
          if (backgroundImage !== "none") veils += 1;
          const alpha = /rgba\(.*,\s*([\d.]+)\)$/.exec(backgroundColor)?.[1];
          if (backgroundColor.startsWith("rgb(") || Number(alpha ?? 1) > 0.9)
            kept.push(backgroundColor);
          // The canvas is the first child of the shell: what is behind the shell is behind it too.
          if (at.classList.contains("shell")) break;
        }
        // One veil, the shell's: a second one would dim the scene twice.
        if (veils !== 1) kept.push(`${String(veils)} veils`);
        return kept;
      });
      expect(pictures).toEqual([]);
      // The picture is not one colour: the sky is dark and the ground is lit. A canvas of WebGL
      // can be read only in the frame it was drawn in, so some frames are tried.
      const shades = await canvas.evaluate(
        (element: HTMLCanvasElement) =>
          new Promise<number>((done) => {
            const copy = document.createElement("canvas");
            copy.width = 32;
            copy.height = 32;
            const pen = copy.getContext("2d", { willReadFrequently: true });
            let most = 0;
            let left = 120;
            const look = () => {
              pen?.drawImage(element, 0, 0, 32, 32);
              const data = pen?.getImageData(0, 0, 32, 32).data ?? [];
              const seen = new Set<number>();
              for (let at = 0; at < data.length; at += 4)
                seen.add(
                  ((data[at] ?? 0) >> 4) * 256 +
                    ((data[at + 1] ?? 0) >> 4) * 16 +
                    ((data[at + 2] ?? 0) >> 4),
                );
              most = Math.max(most, seen.size);
              left -= 1;
              if (most > 8 || left === 0) done(most);
              else requestAnimationFrame(look);
            };
            requestAnimationFrame(look);
          }),
      );
      expect(shades).toBeGreaterThan(8);
      const { violations } = await page.evaluate(
        (rules) => (window as unknown as { axe: Axe }).axe.run(document, rules),
        RULES,
      );
      expect(violations.map(({ id }) => id)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`scene-${name}.png`) });
    });

    test("is not fetched with the fancy visuals off", async ({ page }) => {
      const urls = fetched(page);
      await fancy(page, "off");
      await openTable(page, await early());
      await page.waitForTimeout(500);
      await expect(page.locator("canvas")).toHaveCount(0);
      await expect(page.locator("html")).not.toHaveAttribute("data-scene");
      expect(urls).toEqual([]);
    });

    test("is not fetched for a player who asked for less motion", async ({ page }) => {
      const urls = fetched(page);
      await fancy(page, "on");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openTable(page, await early());
      await page.waitForTimeout(500);
      await expect(page.locator("canvas")).toHaveCount(0);
      expect(urls).toEqual([]);
    });
  });
}
