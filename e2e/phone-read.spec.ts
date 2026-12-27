import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { late, withPiles, type Moment } from "./phone/games.ts";
import { Touch, stageCentre } from "./phone/touch.ts";
import { openTable } from "./server.ts";

// Row P2 of docs/working/mobile-take2/plan.md: every card can be read. A tap on a card opens the
// reader, a swipe turns through its group, and Supply and the Discard open as sheets.

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

const title = (page: Page) => page.getByRole("heading", { level: 2 });

let moment: Moment;
test.beforeAll(async () => {
  moment = await late();
});

const reader = (page: Page) => page.getByRole("dialog");
const readerTitle = (page: Page) => reader(page).getByRole("heading", { level: 2 });
const shownImage = (page: Page) => reader(page).locator('[aria-current="true"] img');

/** A sideways swipe on the reader's card, as a finger does. */
async function swipeReader(page: Page, touch: Touch, by: number) {
  const box = await reader(page).locator('[aria-current="true"]').boundingBox();
  if (box === null) throw new Error("the reader shows no card");
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;
  await touch.drag({ x: x - by / 2, y, id: 1 }, { x: x + by / 2, y });
}

test.describe("reading cards on a phone", () => {
  test.use(PHONE);

  test("a card of the hand opens the reader; a swipe shows the next card of the hand", async ({
    page,
  }) => {
    await openTable(page, moment);
    const hand = page.getByRole("list", { name: "Your hand" }).getByRole("button");
    await hand.nth(3).tap();
    await expect(readerTitle(page)).toHaveText("Oort Dome");
    await expect(reader(page)).toContainText("Your hand · Module");
    await expect(reader(page)).toContainText("4 of 5");
    await expect(shownImage(page)).toHaveAttribute("src", /cards\/w591\/mod-oort-dome\.webp$/);
    const width = await shownImage(page).evaluate((image) => image.getBoundingClientRect().width);
    expect(width).toBeGreaterThanOrEqual(300);
    const touch = await Touch.on(page);
    await swipeReader(page, touch, -300);
    await expect(readerTitle(page)).toHaveText("Bacon Printer");
    await swipeReader(page, touch, 300);
    await swipeReader(page, touch, 300);
    await expect(readerTitle(page)).toHaveText("J. Lagg Telescope");
  });

  test("both Close buttons and Escape close the reader and give the focus back", async ({
    page,
  }) => {
    await openTable(page, moment);
    const card = page.getByRole("list", { name: "Your hand" }).getByRole("button").first();
    const closes = reader(page).getByRole("button", { name: "Close" });
    for (const close of [closes.first(), closes.last()]) {
      await card.tap();
      await expect(readerTitle(page)).toHaveText("Runaway Bureaucracy");
      await close.tap();
      await expect(reader(page)).toHaveCount(0);
      await expect(card).toBeFocused();
    }
    await card.tap();
    await page.keyboard.press("Escape");
    await expect(reader(page)).toHaveCount(0);
    await expect(card).toBeFocused();
  });

  for (const [width, height, stops] of [
    [390, 844, ["Text", "Close", "Your hand", "Close"]],
    [844, 390, ["Close", "Your hand", "Close"]],
  ] as const) {
    test(`the keyboard reaches the cards of the reader and turns them at ${String(width)}x${String(height)}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openTable(page, moment);
      await page
        .getByRole("list", { name: "Your hand" })
        .getByRole("button")
        .first()
        .press("Enter");
      const at = () =>
        page.evaluate(() => {
          const one = document.activeElement;
          return one?.getAttribute("aria-label") ?? one?.textContent;
        });
      for (const stop of [...stops, stops[0]]) {
        await expect.poll(at).toBe(stop);
        await page.keyboard.press("Tab");
      }
      const row = reader(page).getByRole("list", { name: "Your hand" });
      while ((await at()) !== "Your hand") await page.keyboard.press("Tab");
      await expect(row).toHaveCSS("outline-style", "solid");
      await page.keyboard.press("ArrowRight");
      await expect(readerTitle(page)).toHaveText("Lunar Alliance");
      // One card a press: the browser's own scroll does not add another.
      await page.waitForTimeout(400);
      await expect(readerTitle(page)).toHaveText("Lunar Alliance");
      await expect(row).toBeFocused();
      const turned = await row.evaluate((list) => list.scrollLeft / list.clientWidth);
      expect(turned).toBeCloseTo(1, 1);
      await page.keyboard.press("ArrowLeft");
      await expect(readerTitle(page)).toHaveText("Runaway Bureaucracy");
    });
  }

  test("a card of a Base opens upright, and the Station shows its other side", async ({ page }) => {
    await openTable(page, moment);
    const stage = page.getByTestId("phone-stage");
    await stage.locator('[data-instance="c9"]').tap({ force: true });
    await expect(readerTitle(page)).toHaveText("Rover");
    await expect(reader(page)).toContainText("Your Base · Module");
    const turned = await shownImage(page).evaluate(
      (image) => getComputedStyle(image.parentElement ?? image).transform,
    );
    expect(turned).toBe("none");
    await reader(page).getByRole("button", { name: "Close" }).last().tap();
    await stage.locator('[data-instance="c1"]').tap({ force: true });
    await expect(readerTitle(page)).toHaveText("Shackleton");
    await reader(page).getByRole("button", { name: "Other side" }).tap();
    await expect(readerTitle(page)).toHaveText("Terran Outpost");
  });

  test("a swipe on the stage turns the Base and opens no reader", async ({ page }) => {
    await openTable(page, moment);
    const touch = await Touch.on(page);
    const centre = await stageCentre(page);
    await touch.drag({ ...centre, id: 1 }, { x: centre.x - 150, y: centre.y });
    await expect(title(page)).toHaveText("Bea’s Base");
    await expect(reader(page)).toHaveCount(0);
  });

  test("Text shows the card's printed text as real text", async ({ page }) => {
    await openTable(page, moment);
    await page.getByRole("list", { name: "Your hand" }).getByRole("button").nth(3).tap();
    await reader(page).getByRole("button", { name: "Text" }).tap();
    const text = reader(page).locator('[aria-current="true"] article');
    await expect(text).toBeVisible();
    await expect(text).toContainText("An opponent Resells two cards");
    await expect(shownImage(page)).toBeHidden();
  });

  test("Supply and the Discard open as sheets, and their cards open the reader", async ({
    page,
  }) => {
    await openTable(page, moment);
    await page.getByRole("button", { name: "Supply, 5 cards" }).tap();
    const sheet = page.getByRole("dialog", { name: /^Supply/ });
    const supply = sheet.getByRole("list", { name: "Supply" }).getByRole("button");
    await expect(supply).toHaveCount(5);
    await expect(sheet).toContainText("35 cards");
    await supply.first().tap();
    await expect(readerTitle(page).last()).toHaveText("Double Agent");
    await expect(page.getByRole("dialog").last()).toContainText("Supply · Agent");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeVisible();
    await expect(supply.first()).toBeFocused();
    await sheet.getByRole("button", { name: "Discard, 15 cards" }).tap();
    const discard = page.getByRole("dialog", { name: /^Discard/ });
    await expect(discard.getByRole("list", { name: "Discard" }).getByRole("button")).toHaveCount(
      15,
    );
    await discard.getByRole("list", { name: "Discard" }).getByRole("button").nth(2).tap();
    await expect(page.getByRole("dialog").last()).toContainText("3 of 15");
    await page.keyboard.press("Escape");
    await discard.getByRole("button", { name: "Close" }).tap();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("a tap outside a sheet closes it", async ({ page }) => {
    await openTable(page, moment);
    await page.getByRole("button", { name: /^Discard/ }).tap();
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await page.touchscreen.tap(195, 40);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("a hidden Discard shows a Deck back and no list", async ({ page }) => {
    const { view, events } = moment;
    await openTable(page, { view: { ...view, discard: [] }, events });
    await page.getByRole("button", { name: "Discard, 15 cards" }).tap();
    const sheet = page.getByRole("dialog", { name: /^Discard/ });
    await expect(sheet.getByRole("img", { name: "Deck back" })).toBeVisible();
    await expect(sheet.getByRole("list")).toHaveCount(0);
  });

  test("an update that takes the open card away keeps it, with a note", async ({ page }) => {
    const server = await openTable(page, moment);
    await page.getByRole("list", { name: "Your hand" }).getByRole("button").nth(3).tap();
    await expect(readerTitle(page)).toHaveText("Oort Dome");
    const { view, events } = moment;
    const oort = view.hand[3];
    server.update({
      view: {
        ...view,
        hand: view.hand.filter(({ instance }) => instance !== oort.instance),
        discard: [...view.discard, oort],
        discardCount: view.discardCount + 1,
      },
      events,
    });
    await expect(reader(page)).toContainText("This card is now in the Discard");
    await expect(readerTitle(page)).toHaveText("Oort Dome");
    await expect(reader(page).locator("img")).toHaveCount(1);
  });

  test("a long press on a card opens no image menu", async ({ page }) => {
    await openTable(page, moment);
    const image = page.getByRole("list", { name: "Your hand" }).locator("img").first();
    const prevented = await image.evaluate((element) => {
      const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(prevented).toBe(true);
    await expect(image).toHaveCSS("pointer-events", "none");
  });

  test("the stage fits the Base again when its size changes", async ({ page }) => {
    await openTable(page, withPiles(moment, 5, 15));
    const stage = page.getByTestId("phone-stage");
    const touch = await Touch.on(page);
    await touch.pinch(await stageCentre(page), 60, 160);
    await expect(page.getByRole("button", { name: "Fit" })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 700 });
    await expect(stage).toHaveAttribute("data-scale", "1");
  });
  for (const [how, change] of [
    [
      "a card added before it",
      (hand: Moment["view"]["hand"]) => [{ instance: "new", cardId: "agt-investor" }, ...hand],
    ],
    ["a card before it taken away", (hand: Moment["view"]["hand"]) => hand.slice(1)],
  ] as const) {
    test(`an update during a touch on the reader keeps its card: ${how}`, async ({ page }) => {
      const server = await openTable(page, moment);
      await page.getByRole("list", { name: "Your hand" }).getByRole("button").nth(2).tap();
      await expect(readerTitle(page)).toHaveText("J. Lagg Telescope");
      const box = await reader(page).locator('[aria-current="true"]').boundingBox();
      if (box === null) throw new Error("the reader shows no card");
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const touch = await Touch.on(page);
      await touch.drag({ ...at, id: 1 }, { x: at.x - 60, y: at.y }, true);
      const { view, events } = moment;
      server.update({ view: { ...view, hand: change(view.hand) }, events });
      const dock = page.locator('[data-layout="phone"]').getByRole("list", { name: "Your hand" });
      await expect(dock.getByRole("listitem")).toHaveCount(change(view.hand).length);
      await touch.lift();
      await page.waitForTimeout(400);
      await expect(readerTitle(page)).toHaveText("J. Lagg Telescope");
      await expect(shownImage(page)).toHaveAttribute("src", /mod-j-lagg-telescope/);
      await expect(shownImage(page)).toBeInViewport({ ratio: 0.9 });
    });
  }
});
