import { expect, test } from "./fixtures.ts";
import { buildZoomHarness, openZoomHarness } from "./zoom-harness.ts";

test.beforeAll(async () => {
  test.setTimeout(60_000);
  await buildZoomHarness();
});

test("a card without an instance keeps its unlit hover state", async ({ page }) => {
  await openZoomHarness(page);
  const card = page.getByRole("button", { name: "Depot" });
  await expect(card).toBeVisible();
  expect(await card.getAttribute("data-card")).toBeNull();
  await card.hover();
  expect(await card.evaluate((element) => getComputedStyle(element).boxShadow)).toBe("none");
});

test("the zoom of a centred card stays open while the pointer rests and moves within it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openZoomHarness(page);

  const card = page
    .getByRole("button")
    .filter({ has: page.locator('img[src$="/cards/w240/mod-depot.webp"]') });
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  if (box === null) throw new Error("the card has no box");
  // The card sits in the middle, where the fixed zoom view is drawn over it.
  expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThan(8);
  expect(Math.abs(box.y + box.height / 2 - 360)).toBeLessThan(8);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveCount(0);
  await page.mouse.move(x - 20, y - 20);
  await page.mouse.move(x, y);
  await expect(dialog).toBeVisible({ timeout: 3000 });

  // The view really lies over the card; the pointer must still count as on it.
  const zoom = await dialog.boundingBox();
  if (zoom === null) throw new Error("the zoom has no box");
  expect(zoom.x).toBeLessThan(x);
  expect(zoom.x + zoom.width).toBeGreaterThan(x);

  // Stationary: sample the zoom for 1.5 s; it must never close and reopen.
  for (let sample = 0; sample < 15; sample += 1) {
    await expect(dialog).toBeVisible({ timeout: 0 });
    await page.waitForTimeout(100);
  }

  // Moving within the card leaves it open.
  for (const [dx, dy] of [
    [1, 0],
    [-3, 4],
    [5, -6],
  ] as const) {
    await page.mouse.move(x + dx, y + dy);
    for (let sample = 0; sample < 5; sample += 1) {
      await expect(dialog).toBeVisible({ timeout: 0 });
      await page.waitForTimeout(100);
    }
  }

  // Moving away closes it.
  await page.mouse.move(20, 20);
  await expect(dialog).toHaveCount(0);
});

test("the zoom of a card in the raised hand is centred, readable and leaves the table still", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openZoomHarness(page, "?hand");

  const cards = page.getByRole("region", { name: "Your hand" }).getByRole("button");
  await expect(cards).toHaveCount(12);
  const counters = page.locator("#counters");
  const before = await counters.boundingBox();
  if (before === null) throw new Error("the counters have no box");

  // The first card is raised by focus; Space opens its zoom.
  await cards.first().focus();
  await page.keyboard.press("Space");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();

  const zoom = await dialog.boundingBox();
  if (zoom === null) throw new Error("the zoom has no box");
  // Centred in the viewport and inside it, not anchored to the raised slot.
  expect(Math.abs(zoom.x + zoom.width / 2 - 640)).toBeLessThan(2);
  expect(zoom.y).toBeGreaterThanOrEqual(0);
  expect(zoom.y + zoom.height).toBeLessThanOrEqual(720);
  // The rules text keeps a readable width and does not wrap letter by letter.
  const rules = await dialog.locator("p").first().boundingBox();
  if (rules === null) throw new Error("the rules have no box");
  expect(rules.width).toBeGreaterThan(150);
  expect(rules.height).toBeLessThan(300);

  // Opening the zoom does not scroll the shell or move the counters.
  const scroll = await page.locator("#shell").evaluate((element) => element.scrollTop);
  expect(scroll).toBe(0);
  const after = await counters.boundingBox();
  expect(after).toEqual(before);
});

test("the zoom has the focus from the moment it is drawn", async ({ page }) => {
  await openZoomHarness(page);
  await page.getByRole("button", { name: "Depot" }).focus();
  await page.evaluate(() => {
    new MutationObserver(() => {
      const view = document.querySelector('[role="dialog"]');
      if (view === null) return;
      document.body.dataset["focusedAtOnce"] ??= String(view.contains(document.activeElement));
    }).observe(document.body, { childList: true });
  });
  await page.keyboard.press("Space");
  await expect(page.locator("body")).toHaveAttribute("data-focused-at-once", "true");
});

test("a card of the hand rises at once for a player who asked for less motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openZoomHarness(page, "?hand");
  const slot = page.getByRole("region", { name: "Your hand" }).getByRole("listitem").first();
  await expect(slot).toBeVisible();
  expect(await slot.evaluate((each) => getComputedStyle(each).transitionDuration)).toBe("0s");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await slot.evaluate((each) => getComputedStyle(each).transitionDuration)).toBe("0.12s");
});
