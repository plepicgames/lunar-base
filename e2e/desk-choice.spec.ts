import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { everyKind } from "./phone/decisions.ts";
import { late, openHeld, type FakeServer, type Moment } from "./phone/games.ts";
import { clock } from "./phone/touch.ts";

// No choice of the desktop table is sent by accident: not by a press beside a dialog, and not by
// the second press of a double click, which can land on the decision that follows.

test.use({ viewport: { width: 1440, height: 900 } });

/**
 * What was sent, once `last` has arrived. Messages arrive in order but later than the press that
 * sent them, so a test ends with a press that must send, and then sees all that came before it.
 */
async function decided(server: FakeServer, last: string): Promise<readonly string[]> {
  const all = () =>
    (server.sent as readonly { type: string; decision?: string; option?: string }[])
      .filter(({ type }) => type === "game.decide")
      .map(({ decision = "", option = "" }) => `${decision} ${option}`);
  await expect.poll(() => all().at(-1)).toBe(last);
  return all();
}

/** The late game while it asks you a decision of `kind`, as decision `id`. */
async function ask(kind: string, id: string): Promise<Moment> {
  const found = everyKind(await late()).find((asked) => asked.kind === kind);
  const pending = found?.moment.view.pending;
  if (found === undefined || pending == null) throw new Error(`no ${kind}`);
  return { ...found.moment, view: { ...found.moment.view, pending: { ...pending, id } } };
}

/** Your look at Bea's hand, which comes with the next decision. */
const looked = ({ view, events }: Moment): Moment => ({
  view,
  events: [
    ...events,
    {
      type: "hand_seen",
      looker: 0,
      opponent: 1,
      cards: [
        { instance: "seen-1", cardId: "mod-depot" },
        { instance: "seen-2", cardId: "mod-lab" },
      ],
      text: "Player 1 looked at Player 2's hand: Depot, Lab.",
    },
  ],
});

/** A point near the foot of `target`. */
async function foot(target: Locator) {
  const box = await target.boundingBox();
  if (box === null) throw new Error("nothing to press");
  return { x: box.x + box.width / 2, y: box.y + box.height - 8 };
}

const cards = (page: Page) =>
  page.getByRole("region", { name: "Your hand" }).locator("[data-decision-option]");

test("a press beside a hand you look at answers nothing and leaves the hand open", async ({
  page,
}) => {
  const server = await openHeld(page, await late());
  server.update(looked(await ask("discard", "d901")));
  const dialog = page.getByRole("dialog", { name: "Bea's hand" });
  await expect(dialog).toBeVisible();
  const at = await foot(cards(page).last());
  const box = await dialog.boundingBox();
  if (box === null) throw new Error("no dialog");
  expect(at.y, "the card's foot lies below the dialog").toBeGreaterThan(box.y + box.height);

  await page.mouse.click(at.x, at.y);
  await expect(dialog).toBeVisible();
  // The focus is still in the dialog, where Escape is heard.
  expect(await dialog.evaluate((root) => root.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  const other = cards(page).first();
  const { x, y } = await foot(other);
  await page.mouse.click(x, y);
  const last = `d901 ${(await other.getAttribute("data-card")) ?? ""}`;
  expect(await decided(server, last)).toEqual([last]);
});

/** The first card of Supply, which a Draft and the Resell after it both make a button. */
const first = (page: Page) =>
  page.getByRole("region", { name: "Supply" }).locator("[data-card]").first();

/** The third one: a Resell offers it too. */
const third = (page: Page) =>
  page.getByRole("region", { name: "Supply" }).locator("[data-card]").nth(2);

/** Shows `moment` and waits until the bar asks for it. No time passes on the page's clock. */
async function show(page: Page, server: FakeServer, moment: Moment) {
  server.update(moment);
  await expect(page.getByRole("region", { name: "Your decision" })).toHaveAttribute(
    "data-kind",
    moment.view.pending?.kind ?? "",
  );
}

for (const { name, touch, viewport } of [
  { name: "mouse", touch: false, viewport: { width: 1440, height: 900 } },
  { name: "finger", touch: true, viewport: { width: 1180, height: 820 } },
]) {
  test.describe(`with a ${name}`, () => {
    test.use({ viewport, hasTouch: touch });
    const press = (page: Page, { x, y }: { x: number; y: number }) =>
      touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

    /** You Draft the first card; `ms` later the server asks for a Resell of the same card. */
    async function drafted(page: Page, ms: number) {
      const server = await openHeld(page, await late());
      await show(page, server, await ask("draft", "d901"));
      const at = await foot(first(page));
      const id = (await first(page).getAttribute("data-card")) ?? "";
      await press(page, at);
      await clock.wait(page, ms);
      await show(page, server, await ask("resell", "d902"));
      expect(await foot(first(page))).toEqual(at);
      return { server, at, sent: `d901 ${id}` };
    }

    for (const [answered, after] of [
      [17, 0],
      [50, 0],
      [17, 249],
      [3000, 249],
    ]) {
      test(`a second press ${String(after)} ms after the next decision, which took ${String(answered)} ms, sends nothing`, async ({
        page,
      }) => {
        const { server, at, sent } = await drafted(page, answered);
        await clock.wait(page, after);
        await press(page, at);
        // Exactly when the wait is over a press answers, here on another card, and only one does.
        await clock.wait(page, 250 - after);
        const next = `d902 ${(await third(page).getAttribute("data-card")) ?? ""}`;
        await press(page, await foot(third(page)));
        await press(page, at);
        await show(page, server, await ask("draft", "d903"));
        await clock.wait(page, 250);
        await press(page, at);
        const last = sent.replace("d901", "d903");
        expect(await decided(server, last)).toEqual([sent, next, last]);
      });
    }
  });
}

test("a card on its way from the Deck takes no press from what it flies over", async ({ page }) => {
  // Here the Discard pile lies under the Deck, on the way to your hand.
  await page.setViewportSize({ width: 1024, height: 768 });
  const server = await openHeld(page, await late());
  // The page's clock stands still, so the drawn cards stay where their way begins.
  await show(page, server, await ask("discard", "d901"));
  const pile = page.getByRole("button", { name: "View Discard pile" });
  const at = await foot(pile);
  const over = await page.evaluate(
    ({ x, y }) =>
      [...document.querySelectorAll('section[aria-label="Your hand"] [data-card] img')].filter(
        (card) => {
          const box = card.getBoundingClientRect();
          return x > box.left && x < box.right && y > box.top && y < box.bottom;
        },
      ).length,
    at,
  );
  expect(over, "a flying card is drawn over the pile").toBeGreaterThan(0);
  await page.mouse.click(at.x, at.y);
  const dialog = page.getByRole("dialog", { name: "Discard pile" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // And it answers from the place it flies to.
  const place = page.locator('section[aria-label="Your hand"] [data-instance]').last();
  const { x, y } = await foot(place);
  await page.mouse.click(x, y);
  const last = `d901 ${(await place.getAttribute("data-instance")) ?? ""}`;
  expect(await decided(server, last)).toEqual([last]);
});

test("a move that begins late ends in time", async ({ page }) => {
  const server = await openHeld(page, await late());
  await show(page, server, await ask("draft", "d901"));
  // The page's clock runs past the move at once, while the browser has just begun to draw it.
  await clock.wait(page, 1000);
  const moving = await page.evaluate(
    () =>
      [...document.querySelectorAll("[data-card]")].flatMap((card) =>
        card.getAnimations({ subtree: true }),
      ).length,
  );
  expect(moving).toBe(0);
});

test("a press beside the Discard pile answers nothing, and Escape still closes it", async ({
  page,
}) => {
  const server = await openHeld(page, await late());
  await show(page, server, await ask("draft", "d901"));
  const pile = page.getByRole("button", { name: "View Discard pile" });
  const top = await foot(pile);
  await page.mouse.click(top.x, top.y);
  const dialog = page.getByRole("dialog", { name: "Discard pile" });
  await expect(dialog).toBeVisible();
  const at = await foot(first(page));
  await page.mouse.click(at.x, at.y);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(pile).toBeFocused();
  const other = third(page);
  const { x, y } = await foot(other);
  await page.mouse.click(x, y);
  const last = `d901 ${(await other.getAttribute("data-card")) ?? ""}`;
  expect(await decided(server, last)).toEqual([last]);
});

test("a press that begins too early sends nothing when it is released late", async ({ page }) => {
  const server = await openHeld(page, await late());
  await show(page, server, await ask("draft", "d901"));
  const { x, y } = await foot(first(page));
  await page.mouse.click(x, y);
  await show(page, server, await ask("resell", "d902"));
  await page.mouse.down();
  await clock.wait(page, 400);
  await page.mouse.up();
  const second = page.getByRole("region", { name: "Supply" }).locator("[data-card]").nth(1);
  const at = await foot(second);
  await page.mouse.click(at.x, at.y);
  const last = `d902 ${(await second.getAttribute("data-card")) ?? ""}`;
  expect(await decided(server, last)).toHaveLength(2);
});

test("nor does it after another key was pressed while it was held", async ({ page }) => {
  const server = await openHeld(page, await late());
  await show(page, server, await ask("draft", "d901"));
  const { x, y } = await foot(first(page));
  await page.mouse.click(x, y);
  const id = (await first(page).getAttribute("data-card")) ?? "";
  await show(page, server, await ask("resell", "d902"));
  await clock.wait(page, 100);
  await page.mouse.down();
  await page.keyboard.press("Shift");
  await clock.wait(page, 200);
  await page.mouse.up();
  const at = await foot(third(page));
  await page.mouse.click(at.x, at.y);
  const last = `d902 ${(await third(page).getAttribute("data-card")) ?? ""}`;
  expect(await decided(server, last)).toEqual([`d901 ${id}`, last]);
});

/** Bea's hand of ten cards, the most there is room to show at once. */
const ten = ({ view, events }: Moment): Moment => ({
  view,
  events: [
    ...events,
    {
      type: "hand_seen",
      looker: 0,
      opponent: 1,
      cards: Array.from({ length: 10 }, (_, at) => ({
        instance: `seen-${String(at)}`,
        cardId: "mod-depot",
      })),
      text: "Player 1 looked at Player 2's hand.",
    },
  ],
});

for (const [width, height] of [
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1440, 900],
]) {
  test(`ten cards of a hand you look at, its name and Close fit at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const server = await openHeld(page, await late());
    server.update(ten(await late()));
    const dialog = page.getByRole("dialog", { name: "Bea's hand" });
    await expect(dialog.getByRole("img")).toHaveCount(10);
    expect(await dialog.evaluate((box) => box.scrollHeight - box.clientHeight)).toBe(0);
    for (const part of [dialog.getByRole("heading"), dialog.getByRole("button")])
      await expect(part).toBeInViewport({ ratio: 1 });
  });
}

test("a choice lost with the connection may be made again, once", async ({ page }) => {
  const server = await openHeld(page, await late());
  await show(page, server, await ask("draft", "d901"));
  const { x, y } = await foot(first(page));
  await page.mouse.click(x, y);
  const id = `d901 ${(await first(page).getAttribute("data-card")) ?? ""}`;
  await decided(server, id);
  server.drop();
  await expect(page.getByText("Reconnecting")).toBeVisible();
  await page.mouse.click(x, y);
  // The page tries again after 250 ms and is answered with the same decision.
  await clock.wait(page, 300);
  await expect.poll(() => server.sent.at(-1)?.type).toBe("hello");
  server.restore();
  await expect(page.getByText("Reconnecting")).toHaveCount(0);
  await page.mouse.click(x, y);
  await page.mouse.click(x, y);
  await show(page, server, await ask("resell", "d902"));
  await clock.wait(page, 250);
  await page.mouse.click(x, y);
  const last = id.replace("d901", "d902");
  expect(await decided(server, last)).toEqual([id, id, last]);
});
