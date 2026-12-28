import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { early, type Moment } from "./phone/games.ts";
import { openTable } from "./server.ts";

// Rows 9 and 10 of docs/working/visuals/plan.md: with the fancy visuals on, a card of the phone
// table flies between the bar, the hand and a player's tab, and the moments are shown. With them
// off the phone table is as it was: nothing moves.

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Sample, every frame, where the flying card is. */
async function watch(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: Box[] = [];
    const sample = () => {
      const ghost = document.querySelector("[data-motion-ghost]");
      if (ghost !== null) {
        const { left, top, width, height } = ghost.getBoundingClientRect();
        seen.push({ left, top, width, height });
      }
      if (performance.now() < until) requestAnimationFrame(sample);
    };
    const until = performance.now() + 900;
    (window as unknown as { seen: Box[] }).seen = seen;
    requestAnimationFrame(sample);
  });
}

async function seen(page: Page): Promise<Box[]> {
  await page.waitForTimeout(1000);
  return await page.evaluate(() => (window as unknown as { seen: Box[] }).seen);
}

async function fancy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem("lunar-base.fancy", "on");
  });
}

/** You draft the first card of the Supply. */
function drafted({ view }: Moment, more: readonly object[] = []) {
  const [card, ...supply] = view.supply;
  if (card === undefined) throw new Error("the Supply is empty");
  const next = {
    view: { ...view, supply, hand: [...view.hand, card] },
    events: [{ type: "card_drafted", seat: 0, card, text: "" }, ...more],
  } as unknown as Moment;
  return { card, next };
}

let moment: Moment;
test.beforeAll(async () => {
  moment = await early();
});

test("a drafted card flies from the Supply button of the bar into your hand", async ({ page }) => {
  await fancy(page);
  const server = await openTable(page, moment);
  const supply = await page.getByRole("button", { name: /^Supply/ }).boundingBox();
  if (supply === null) throw new Error("no Supply button");
  const next = drafted(moment);
  await watch(page);
  server.update(next.next);
  const way = await seen(page);
  expect(way.length).toBeGreaterThan(5);
  const first = way[0];
  const last = way[way.length - 1];
  if (first === undefined || last === undefined) throw new Error("no flight");
  // It leaves the bar at the foot of the page and lands on the card in the hand above it.
  expect(first.top).toBeGreaterThan(supply.y - 40);
  const landed = await page.locator(`[data-card="${next.card.instance}"]`).boundingBox();
  if (landed === null) throw new Error("the card is not in the hand");
  expect(Math.abs(last.top - landed.y)).toBeLessThan(30);
  expect(Math.abs(last.left - landed.x)).toBeLessThan(30);
  // Nothing is left behind.
  await expect(page.locator("[data-motion-ghost]")).toHaveCount(0);
});

test("a card you draw has the shape of a card all the way, not of the button it leaves", async ({
  page,
}) => {
  await fancy(page);
  const server = await openTable(page, moment);
  const card = { instance: "c-new", cardId: "mod-depot" };
  await watch(page);
  server.update({
    view: { ...moment.view, hand: [...moment.view.hand, card] },
    events: [{ type: "card_drawn", seat: 0, card, text: "" }],
  } as unknown as Moment);
  const way = await seen(page);
  expect(way.length).toBeGreaterThan(5);
  for (const { width, height } of way) expect(height).toBeGreaterThan(width);
});

test("under an open sheet no card flies", async ({ page }) => {
  await fancy(page);
  const server = await openTable(page, moment);
  await page.getByRole("button", { name: /^More/ }).tap();
  await expect(page.getByRole("dialog", { name: "Game" })).toBeVisible();
  await watch(page);
  server.update(drafted(moment).next);
  expect(await seen(page)).toHaveLength(0);
});

test("a gain's number stays inside the window", async ({ page }) => {
  await fancy(page);
  const server = await openTable(page, moment);
  server.update({
    view: moment.view,
    events: [{ type: "credits_changed", seat: 1, delta: 2, credits: 5, text: "" }],
  } as unknown as Moment);
  const float = page.locator("[data-credit-float]");
  await expect(float).toHaveCount(1);
  let least = Number.POSITIVE_INFINITY;
  for (let sample = 0; sample < 8; sample += 1) {
    const box = await float.boundingBox().catch(() => null);
    if (box !== null) least = Math.min(least, box.y);
    await page.waitForTimeout(80);
  }
  expect(least).toBeGreaterThanOrEqual(0);
});

test("a payment shows over the player's tab, and a press still reaches the table", async ({
  page,
}) => {
  await fancy(page);
  const server = await openTable(page, moment);
  server.update({
    view: moment.view,
    events: [{ type: "credits_changed", seat: 1, delta: 2, credits: 5, text: "" }],
  } as unknown as Moment);
  const float = page.locator("[data-credit-float]");
  await expect(float).toHaveCount(1);
  const tab = await page.locator('[data-seat="1"]').boundingBox();
  const at = await float.boundingBox();
  if (tab === null || at === null) throw new Error("no tab or no number");
  expect(at.x + at.width).toBeGreaterThan(tab.x);
  expect(at.x).toBeLessThan(tab.x + tab.width);
  // The layer takes no press: the tab under the number opens that player's Base.
  await page.getByRole("tab", { name: /^Bea/ }).tap();
  await expect(page.getByRole("tabpanel", { name: "Bea’s Base" })).toBeVisible();
});

test("with the fancy visuals off the phone table moves no card and shows no moment", async ({
  page,
}) => {
  const server = await openTable(page, moment);
  const next = drafted(moment, [
    { type: "credits_changed", seat: 1, delta: 2, credits: 5, text: "" },
  ]);
  await watch(page);
  server.update(next.next);
  expect(await seen(page)).toHaveLength(0);
  await expect(page.locator("[data-credit-float]")).toHaveCount(0);
  await expect(page.locator(`[data-card="${next.card.instance}"]`)).toBeVisible();
});

test("a reshuffle's card backs are small enough to leave the labels of the bar readable", async ({
  page,
}) => {
  await fancy(page);
  const server = await openTable(page, moment);
  const bar = await page.getByRole("button", { name: /^Supply/ }).boundingBox();
  if (bar === null) throw new Error("no Supply button");
  server.update({
    view: moment.view,
    events: [{ type: "deck_reshuffled", count: 31, text: "" }],
  } as unknown as Moment);
  const backs = page.locator("[data-shuffled]");
  await expect(backs.first()).toBeAttached();
  const width = await backs.first().evaluate((back: HTMLElement) => back.offsetWidth);
  expect(width).toBeGreaterThan(0);
  // A card twice as tall as wide, no taller than the bar's button.
  expect(width * 2).toBeLessThanOrEqual(bar.height);
});

test.describe("on its side", () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test("the settings open inside the sheet, not over the table beside it", async ({ page }) => {
    await openTable(page, moment);
    await page.getByRole("button", { name: /^More/ }).tap();
    const sheet = page.getByRole("dialog", { name: "Game" });
    await page.getByRole("button", { name: "Settings" }).tap();
    const panel = await page.getByRole("group", { name: "Settings" }).boundingBox();
    const around = await sheet.boundingBox();
    if (panel === null || around === null) throw new Error("no settings or no sheet");
    expect(panel.x).toBeGreaterThanOrEqual(around.x);
    expect(panel.x + panel.width).toBeLessThanOrEqual(around.x + around.width);
    expect(panel.y + panel.height).toBeLessThanOrEqual(390);
  });
});
