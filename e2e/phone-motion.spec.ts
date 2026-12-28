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
}

/** Sample, every frame, where the flying card is. */
async function watch(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: Box[] = [];
    const sample = () => {
      const ghost = document.querySelector("[data-motion-ghost]");
      if (ghost !== null) {
        const { left, top } = ghost.getBoundingClientRect();
        seen.push({ left, top });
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
