import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import { TAP_MIN_PX, boxOf, outsideWindow, setSafeArea } from "./mobile/table.ts";
import { buildZoomHarness, openZoomHarness } from "./zoom-harness.ts";

test.beforeAll(async () => {
  test.setTimeout(60_000);
  await buildZoomHarness();
});

// The card with the most text: what is left of the window must still hold the rest.
const LONGEST = "Blood Moon";

async function openBySpace(page: Page, card: Locator): Promise<Locator> {
  await card.focus();
  await page.keyboard.press("Space");
  const view = page.getByRole("dialog", { name: "Depot" });
  await expect(view).toBeVisible();
  return view;
}

for (const device of DEVICES) {
  test.describe(device.name, () => {
    test.use(device.options);

    const openFromLog = async (page: Page): Promise<Locator> => {
      await openZoomHarness(page, "?panes");
      const link = page.getByRole("button", { name: LONGEST });
      if (device.options.hasTouch) await link.tap();
      else await link.click();
      const view = page.getByRole("dialog", { name: LONGEST });
      await expect(view).toBeVisible();
      return view;
    };

    const partsOf = async (view: Locator) => ({
      view: await boxOf(view),
      image: await boxOf(view.locator("img")),
      name: await boxOf(view.getByRole("heading")),
      close: await boxOf(view.getByRole("button", { name: "Close" })),
    });

    test("the whole card, its name and Close lie in the window", async ({ page }) => {
      const view = await openFromLog(page);
      const parts = await partsOf(view);
      expect(outsideWindow(page, parts)).toEqual([]);
      const { image, close } = parts;
      expect((image.bottom - image.top) / (image.right - image.left)).toBeCloseTo(2, 1);
      expect(image.right - image.left, "large enough to read").toBeGreaterThanOrEqual(150);
      expect(close.bottom - close.top).toBeGreaterThanOrEqual(TAP_MIN_PX);
      expect(close.right - close.left).toBeGreaterThanOrEqual(TAP_MIN_PX);
    });

    test("all of the text can be read beside the card", async ({ page }) => {
      const view = await openFromLog(page);
      const last = view.locator("p").last();
      await last.evaluate((text) => {
        text.scrollIntoView({ block: "end" });
      });
      // The scrolled text ends on a part of a pixel.
      await expect(last).toBeInViewport({ ratio: 0.95 });
      const close = await boxOf(view.getByRole("button", { name: "Close" }));
      expect((await boxOf(last)).bottom).toBeLessThanOrEqual(close.top);
    });

    test("no pane clips, scales or moves the view of its card", async ({ page }) => {
      await openZoomHarness(page, "?panes");
      const cards = page.getByRole("button", { name: "Depot" });
      const free = await boxOf(await openBySpace(page, cards.first()));
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const held = await openBySpace(page, page.locator("#pane").getByRole("button"));
      expect(await boxOf(held)).toEqual(free);
      expect(await held.evaluate((view) => view.parentElement === document.body)).toBe(true);
    });

    test("the view is drawn over Help", async ({ page }) => {
      await openZoomHarness(page, "?panes");
      // Help is moved under the view: where it lies depends on the window.
      await page.addStyleTag({
        content: "[role=dialog] { pointer-events: auto !important }",
      });
      await page.getByRole("button", { name: "Help" }).evaluate((help) => {
        help.style.inset = "50% auto auto 50%";
      });
      await openBySpace(page, page.locator("#pane").getByRole("button"));
      const covered = await page.getByRole("button", { name: "Help" }).evaluate((help) => {
        const { left, top } = help.getBoundingClientRect();
        return document.elementFromPoint(left + 4, top + 4)?.closest('[role="dialog"]') !== null;
      });
      expect(covered).toBe(true);
    });

    if (!device.options.hasTouch) return;

    test("the notch and the home bar cover nothing of the view", async ({ page }) => {
      await setSafeArea(page, { left: 47, top: 47, right: 13, bottom: 34 });
      const { view, close } = await partsOf(await openFromLog(page));
      const { width, height } = device.options.viewport;
      expect(view.left).toBeGreaterThanOrEqual(47);
      expect(view.top).toBeGreaterThanOrEqual(47);
      expect(view.right).toBeLessThanOrEqual(width - 13);
      expect(close.bottom).toBeLessThanOrEqual(height - 34);
    });

    test("a tap on the card shows it at full width, and another tap the whole of it", async ({
      page,
    }) => {
      const view = await openFromLog(page);
      const whole = await partsOf(view);
      const image = view.locator("img");
      await image.tap();
      const large = await boxOf(image);
      expect(large.right - large.left).toBeGreaterThan(
        (whole.image.right - whole.image.left) * 1.1,
      );
      expect(large.left).toBeGreaterThanOrEqual(0);
      expect(large.right).toBeLessThanOrEqual(device.options.viewport.width);
      const close = view.getByRole("button", { name: "Close" });
      expect(outsideWindow(page, { view: await boxOf(view), close: await boxOf(close) })).toEqual(
        [],
      );
      const { bottom } = await boxOf(view);
      const reached = await image.evaluate((img, edge) => {
        img.scrollIntoView({ block: "end" });
        return img.getBoundingClientRect().bottom <= edge;
      }, bottom);
      expect(reached, "it scrolls to its lower edge").toBe(true);
      await image.tap();
      expect(await boxOf(image)).toEqual(whole.image);
    });
  });
}
