import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import {
  TAP_MIN_PX,
  boxOf,
  dragTouch,
  firstReachablePoint,
  outsideWindow,
  setSafeArea,
  showTable,
  tableView,
  touchAndHold,
  waitForTwoFrames,
} from "./mobile/table.ts";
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

const LABEL = "Discard Depot";

for (const device of DEVICES.filter(({ name }) => ["390x844", "768x1024"].includes(name))) {
  test.describe(`a touch on the table at ${device.name}`, () => {
    test.use(device.options);

    const view = (page: Page) => page.getByRole("dialog", { name: "Depot" });

    const showHand = async (page: Page, asked: boolean) => {
      const pending = {
        id: "d5",
        seat: 0,
        kind: "discard",
        options: ["h0", "h1", "h2"].map((card) => ({ id: card, label: LABEL, card })),
      };
      // Two seats: with more the hand has no room on a phone yet.
      const sent = await showTable(page, tableView(2, asked ? { pending } : {}));
      const cards = page.getByRole("region", { name: "Your hand" }).getByRole("button");
      const point = await firstReachablePoint(cards);
      if (point === null) throw new Error("no card of the hand can be reached");
      const decided = () => sent.filter(({ type }) => type === "game.decide");
      return { point, decided };
    };

    test("a tap opens a card of the hand, and Close or a tap outside closes it", async ({
      page,
    }) => {
      const { point } = await showHand(page, false);
      await page.touchscreen.tap(point.x, point.y);
      await expect(view(page).getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
      await view(page).getByRole("button", { name: "Close" }).tap();
      await expect(view(page)).toHaveCount(0);
      await page.touchscreen.tap(point.x, point.y);
      await expect(view(page)).toBeVisible();
      await page.touchscreen.tap(4, 4);
      await expect(view(page)).toHaveCount(0);
    });

    test("a tap on a card that answers sends nothing; the button sends it once", async ({
      page,
    }) => {
      const { point, decided } = await showHand(page, true);
      await page.touchscreen.tap(point.x, point.y);
      const send = view(page).getByRole("button", { name: LABEL });
      const box = await boxOf(send);
      expect(outsideWindow(page, { send: box })).toEqual([]);
      expect(box.bottom - box.top).toBeGreaterThanOrEqual(TAP_MIN_PX);
      expect(decided()).toEqual([]);
      await page.touchscreen.tap((box.left + box.right) / 2, (box.top + box.bottom) / 2);
      await expect(view(page)).toHaveCount(0);
      await expect.poll(decided).toHaveLength(1);
    });

    test("a held card that answers stays open and sends nothing when the finger lifts", async ({
      page,
    }) => {
      const { point, decided } = await showHand(page, true);
      const lift = await touchAndHold(page, point);
      await expect(view(page)).toBeVisible();
      await lift();
      await waitForTwoFrames(page);
      await expect(view(page).getByRole("button", { name: LABEL })).toBeVisible();
      expect(decided()).toEqual([]);
    });

    test("a mouse click on the same card sends at once", async ({ page }) => {
      const { point, decided } = await showHand(page, true);
      await page.mouse.click(point.x, point.y);
      await expect.poll(decided).toHaveLength(1);
      await expect(view(page)).toHaveCount(0);
    });

    test("a touch that scrolls the Discard pile opens no card, and a tap there does", async ({
      page,
    }) => {
      const discard = Array.from({ length: 60 }, (_, i) => ({
        instance: `x${String(i)}`,
        cardId: "mod-depot",
      }));
      await showTable(page, tableView(2, { discard, discardCount: discard.length }));
      // Sent to the button: whether the pile can be pressed is F1's matter.
      await page.getByRole("button", { name: "View Discard pile" }).dispatchEvent("click");
      const pile = page.getByRole("dialog", { name: "Discard pile" });
      const { left, right } = await boxOf(pile);
      const { height } = device.options.viewport;
      const from = { x: (left + right) / 2, y: height * 0.7 };
      // The way into the table left a mouse here, which would hover over a card.
      await page.mouse.move(0, 0);
      await dragTouch(page, from, { x: from.x, y: height * 0.3 });
      // It glides on after the finger lifts, and a tap then only stops it.
      let last = 0;
      await expect
        .poll(async () => {
          const before = last;
          last = await pile.evaluate((dialog) => dialog.scrollTop);
          return last > 100 && last === before;
        })
        .toBe(true);
      await expect(view(page)).toHaveCount(0);
      const card = await firstReachablePoint(pile.getByRole("button", { name: "Depot" }));
      if (card === null) throw new Error("no card of the pile can be reached");
      await page.touchscreen.tap(card.x, card.y);
      await expect(view(page)).toBeVisible();
      await page.touchscreen.tap(4, 4);
      await expect(view(page)).toHaveCount(0);
      await expect(pile).toBeVisible();
    });
  });
}
