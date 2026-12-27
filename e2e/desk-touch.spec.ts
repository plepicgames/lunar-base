import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { chooseOne, defence, exchange, flip, look, target } from "./phone/choices.ts";
import { asking } from "./phone/decisions.ts";
import {
  building,
  early,
  ended,
  late,
  longNames,
  six,
  watched,
  type Moment,
} from "./phone/games.ts";
import { baseCut } from "./phone/supply.ts";
import { openTable } from "./server.ts";

// The desktop table under a finger: the controls around the cards take a press on 44 x 44 px. The
// table of a mouse keeps its look.

/**
 * The width and height, in whole pixels, on which a press reaches this button and nothing else,
 * through its middle. What a neighbour or an edge covers is not in it, so two areas do not overlap.
 */
const pressArea = (button: Locator) =>
  button.evaluate((node) => {
    const box = node.getBoundingClientRect();
    // The browser rounds a place to a whole pixel.
    const x = Math.floor(box.x + box.width / 2);
    const y = Math.floor(box.y + box.height / 2);
    const pixels = (dx: number, dy: number) => {
      let count = 0;
      while (node.contains(document.elementFromPoint(x + dx * count, y + dy * count))) count += 1;
      return count;
    };
    // The middle one is counted from both sides.
    return [pixels(-1, 0) + pixels(1, 0) - 1, pixels(0, -1) + pixels(0, 1) - 1];
  });

/** Every one of these buttons is in view and takes a press on 44 x 44 px. */
async function expectForFinger(buttons: Locator, count: number, what: string) {
  await expect(buttons, what).toHaveCount(count);
  for (const button of await buttons.all()) {
    await expect(button, what).toBeInViewport({ ratio: 1 });
    const name = await button.evaluate(
      (node) => node.getAttribute("aria-label") ?? node.textContent,
    );
    const [width, height] = await pressArea(button);
    expect(width, `${what}: width of ${name}`).toBeGreaterThanOrEqual(44);
    expect(height, `${what}: height of ${name}`).toBeGreaterThanOrEqual(44);
  }
}

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
/** The buttons over the Base, without the places and cards on it. */
const headOf = (page: Page) =>
  region(page, "Base")
    .getByRole("button")
    .filter({ hasText: /^(\+|−|Fit|Other side|← Your Base)$/ });
const footerOf = (page: Page) =>
  page.getByRole("button", {
    name: /^(Help|Leave game|Show result|One more turn each|Back to lobby)$/,
  });

const barOf = (page: Page) => region(page, "Your decision").getByRole("button");

const scrolls = (page: Page) =>
  page.evaluate(() => {
    const rail = document.querySelector('section[aria-label="Opponents"]');
    const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
    return [
      rail === null ? -1 : rail.scrollHeight - rail.clientHeight,
      scrollWidth - clientWidth,
      scrollHeight - clientHeight,
    ];
  });

for (const { width, height } of [
  { width: 1180, height: 820 },
  { width: 820, height: 1180 },
])
  test.describe(`a tablet of ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    test("the buttons around the cards take a press on 44 px", async ({ page }) => {
      const server = await openTable(page, await early());
      await expectForFinger(headOf(page), 4, "Base");
      await expectForFinger(region(page, "Influences in this game").getByRole("button"), 8, "list");
      const names = region(page, "Influences in this game").getByRole("button");
      const places = await Promise.all((await names.all()).map((name) => name.boundingBox()));
      expect(new Set(places.map((box) => box?.x)).size, "columns of names").toBe(2);
      expect(new Set(places.map((box) => box?.y)).size, "rows of names").toBe(4);
      for (const box of places) expect(box?.height).toBeCloseTo(44, 0);
      await expectForFinger(barOf(page), 3, "Main Action");
      await expectForFinger(page.locator("[data-pile] > span > button"), 2, "piles");
      await expectForFinger(region(page, "Opponents").getByRole("button"), 3, "previews");
      await expectForFinger(footerOf(page), 2, "footer");
      server.update(await late());
      await page.getByRole("button", { name: "View Cy's Base" }).click();
      await expectForFinger(headOf(page), 5, "another Base");
      const game = await six();
      for (const seen of [game, watched(game)]) {
        server.update(seen);
        await expectForFinger(
          region(page, "Opponents").getByRole("button"),
          seen === game ? 5 : 6,
          "previews of six",
        );
        expect(await scrolls(page)).toEqual([0, 0, 0]);
      }
      server.update(ended(await late()));
      await expect(page.locator("[data-arming]")).toHaveCount(0);
      const result = page.getByRole("dialog", { name: "Game result" });
      await expectForFinger(result.getByRole("button"), 3, "result");
      await page.getByRole("button", { name: "Explore the table" }).click();
      await expectForFinger(footerOf(page), 4, "footer after the game");
    });

    test("six players answer on 44 px, all in view, and the Base keeps its size", async ({
      page,
    }) => {
      const game = await six();
      const server = await openTable(page, game);
      for (const [what, asked, answers, first] of [
        ["one Flip", flip(game, 1), 6, "Flip Stations. Choose a Station."],
        ["any Flip", flip(game, "any"), 6, "Flip Stations. You may choose none."],
        ["target", target(game), 6, "Choose a player."],
        ["exchange", exchange(game), 5, "Exchange Stations."],
      ] as const)
        for (const named of [(moment: Moment) => moment, longNames]) {
          server.update(named(asked));
          await expect(region(page, "Your decision"), what).toContainText(first);
          await expectForFinger(page.locator("section button[title]"), answers, what);
          await expectForFinger(page.getByRole("button", { name: /^View .* Base$/ }), 5, what);
          expect(await scrolls(page), what).toEqual([0, 0, 0]);
          // Both sides of a Station still fit on their line.
          const cut = await page
            .locator("section button[title] > span")
            .evaluateAll(
              (parts) =>
                parts.filter(
                  (part) =>
                    part.scrollWidth > part.clientWidth + 1 ||
                    part.scrollHeight > part.clientHeight + 1,
                ).length,
            );
          expect(cut, what).toBe(0);
          expect(await baseCut(page), what).toBe(0);
        }
      const cell = async () =>
        (await page.getByTestId("base-card").first().boundingBox())?.width ?? 0;
      await expect.poll(cell).toBeGreaterThanOrEqual(width === 820 ? 52 : 63);
      server.update(await late());
      await expect.poll(cell).toBeGreaterThanOrEqual(width === 820 ? 85 : 94);
    });

    test("the buttons of every dialog take a press on 44 px", async ({ page }) => {
      const game = await late();
      const server = await openTable(page, await early());
      const dialog = page.getByRole("dialog");
      const buttons = dialog.locator("button:not([data-zoom-card])");
      for (const [opens, count] of [
        ["Leave game", 2],
        ["Help", 3],
        ["View Discard pile", 1],
        ["Terran Embargo", 1],
        ["Look at the other side of your Station", 1],
      ] as const) {
        await page.getByRole("button", { name: opens, exact: true }).click();
        await expect(dialog).toBeVisible();
        await expectForFinger(buttons, count, opens);
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
      }
      for (const [what, moment, count] of [
        ["choose one", chooseOne(game), 4],
        ["defence", defence(game), 4],
      ] as const) {
        server.update(moment);
        await expect(buttons).toHaveCount(count);
        await expect(page.locator("[data-arming]")).toHaveCount(0);
        await expectForFinger(buttons, count, what);
        await dialog.getByRole("button", { name: "Hide and look at the table" }).click();
        await expectForFinger(barOf(page), 1, `${what}, aside`);
      }
      server.update(game);
      server.update(look(game));
      await expectForFinger(dialog.getByRole("button", { name: "Close" }), 1, "a hand");
    });

    test("every button of a Build takes a press on 44 px, and its bar keeps its height", async ({
      page,
    }) => {
      await openTable(page, await building());
      const high = async () => (await region(page, "Your decision").boundingBox())?.height;
      const bar = await high();
      expect(bar).toBeCloseTo(width === 820 ? 56 : 72, 0);
      await page.locator('section[aria-label="Your hand"] [data-decision-option]').first().click();
      await expectForFinger(barOf(page), 2, "places");
      await page
        .getByRole("button", { name: /^Place / })
        .first()
        .click();
      await expect(page.getByRole("button", { name: /^Confirm: / })).toBeVisible();
      await expectForFinger(barOf(page), 4, "preview");
      expect(await high()).toBe(bar);
      const cut = await region(page, "Your decision").evaluate(
        (node) => node.scrollHeight - node.clientHeight,
      );
      expect(cut).toBe(0);
    });

    test("the way on beside the Agents takes a press on 44 px under its sentence", async ({
      page,
    }) => {
      const game = await late();
      const cards = game.view.hand.map(({ instance }) => ({
        id: instance,
        card: instance,
        label: "Play it",
      }));
      const goOn = { id: "go_on", label: "Go on to the Main Action" };
      await openTable(page, asking(game, "agent", [...cards, goOn]));
      await expectForFinger(barOf(page), 1, "go on");
    });

    test("a tap beside a drawn button presses it", async ({ page }) => {
      await openTable(page, await early());
      const help = await page.getByRole("button", { name: "Help" }).boundingBox();
      if (help === null) throw new Error("no Help");
      await page.touchscreen.tap(help.x + help.width / 2, help.y - 10);
      await expect(page.getByRole("dialog", { name: "Rulebook help" })).toBeVisible();
    });
  });

// The second is an iPad of 1180x820 whose browser keeps its bars.
for (const [width, height] of [
  [1024, 768],
  [1180, 750],
])
  test.describe(`a low tablet of ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    test("all six answers stay in view on 44 px, and the late Base keeps its size", async ({
      page,
    }) => {
      const game = await six();
      const server = await openTable(page, await late());
      // The least cell that the plan allows at 1024 px.
      await expect
        .poll(async () => (await page.getByTestId("base-card").first().boundingBox())?.width ?? 0)
        .toBeGreaterThanOrEqual(75);
      expect(await baseCut(page)).toBe(0);
      for (const named of [(moment: Moment) => moment, longNames])
        for (const [asked, answers, first] of [
          [target(game), 6, "Choose a player."],
          [flip(game, 1), 6, "Flip Stations. Choose a Station."],
          [exchange(game), 5, "Exchange Stations."],
        ] as const) {
          server.update(named(asked));
          await expect(region(page, "Your decision")).toContainText(first);
          await expectForFinger(page.locator("section button[title]"), answers, first);
          await expectForFinger(page.getByRole("button", { name: /^View .* Base$/ }), 5, first);
          expect(await scrolls(page), first).toEqual([0, 0, 0]);
          expect(await baseCut(page), first).toBe(0);
        }
    });
  });

test.describe("a wide low window of 1366x768", () => {
  test.use({ viewport: { width: 1366, height: 768 }, hasTouch: true });

  test("the piles under three columns of Supply take a press on 44 px", async ({ page }) => {
    await openTable(page, await early());
    await expect(region(page, "Supply")).toHaveAttribute("data-columns", "3");
    await expectForFinger(page.locator("[data-pile] > span > button"), 2, "piles");
  });
});

test("the table of a mouse keeps the size of its buttons", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await openTable(page, await early());
  await expect(region(page, "Table")).not.toHaveAttribute("data-coarse");
  const zoom = page.getByRole("button", { name: "Zoom in" });
  const box = await zoom.boundingBox();
  expect([box?.width, box?.height]).toEqual([28, 28]);
  // The press reaches no further, but for the pixel that a button between two pixels shares.
  for (const side of await pressArea(zoom)) expect(side).toBeLessThanOrEqual(29);
  expect((await region(page, "Opponents").boundingBox())?.width).toBeCloseTo(217, 0);
});
