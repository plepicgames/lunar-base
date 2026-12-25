import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { chooseOne, defence, exchange, flip, look, target } from "./phone/choices.ts";
import {
  early,
  ended,
  late,
  longNames,
  openTable,
  six,
  watched,
  type Moment,
} from "./phone/games.ts";
import { baseCut } from "./phone/supply.ts";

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
  page.getByRole("button", { name: /^(Help|Leave game|Show result|Back to lobby)$/ });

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
      await expectForFinger(result.getByRole("button"), 2, "result");
      await page.getByRole("button", { name: "Explore the table" }).click();
      await expectForFinger(footerOf(page), 3, "footer after the game");
    });

    test("six players answer on 44 px, all in view, and the Base keeps its size", async ({
      page,
    }) => {
      const game = await six();
      const server = await openTable(page, game);
      for (const [what, asked, answers, first] of [
        ["one Flip", flip(game, 1), 6, "Choose a Station to Flip."],
        ["any Flip", flip(game, "any"), 6, "Choose Stations to Flip."],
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
        ["choose one", chooseOne(game), 3],
        ["defence", defence(game), 3],
      ] as const) {
        server.update(moment);
        await expect(buttons).toHaveCount(count);
        await expect(page.locator("[data-arming]")).toHaveCount(0);
        await expectForFinger(buttons, count, what);
      }
      server.update(game);
      server.update(look(game));
      await expectForFinger(dialog.getByRole("button", { name: "Close" }), 1, "a hand");
    });

    test("a tap beside a drawn button presses it", async ({ page }) => {
      await openTable(page, await early());
      const help = await page.getByRole("button", { name: "Help" }).boundingBox();
      if (help === null) throw new Error("no Help");
      await page.touchscreen.tap(help.x + help.width / 2, help.y - 10);
      await expect(page.getByRole("dialog", { name: "Rulebook help" })).toBeVisible();
    });
  });

test.describe("a low tablet of 1024x768", () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test("all six answers stay in view", async ({ page }) => {
    const game = await six();
    const server = await openTable(page, longNames(target(game)));
    for (const [asked, first] of [
      [target(game), "Choose a player."],
      [flip(game, 1), "Choose a Station to Flip."],
    ] as const) {
      server.update(longNames(asked));
      await expect(region(page, "Your decision")).toContainText(first);
      const answers = page.locator("section button[title]");
      await expect(answers).toHaveCount(6);
      for (const answer of await answers.all()) await expect(answer).toBeInViewport({ ratio: 1 });
      expect(await scrolls(page)).toEqual([0, 0, 0]);
    }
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
