import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { exchange, flip, steal, target } from "./phone/choices.ts";
import { ended, late, longNames, openTable, six, waitingOn, type Moment } from "./phone/games.ts";
import { baseCut, nineInSupply } from "./phone/supply.ts";

// A tablet held upright: the opponents lie above the Base, three in a row, and keep one height
// whatever they are asked for, so the Base below them stands still.

test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

const same = (moment: Moment): Moment => moment;

/** The short side of the Station in your Base. A card that flies to its place is smaller. */
const cellOf = async (page: Page) =>
  (await page.getByTestId("base-card").first().boundingBox())?.width ?? 0;

/** Every place that a choice could move, in whole pixels, and what it cuts or scrolls. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const box = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x, y, width, height].map(Math.round);
    };
    const all = (selector: string) => [...document.querySelectorAll(selector)];
    const rail = all('section[aria-label="Opponents"]')[0];
    const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
    return {
      places: {
        opponents: box(rail),
        panels: [...rail.children].map(box),
        supply: all('section[aria-label="Supply"]').map(box),
        base: all('section[aria-label="Base"]').map(box),
        hand: all('section[aria-label="Your hand"]').map(box),
        log: all('section[aria-label="Log"]').map(box),
      },
      // The lines of a label that a button does not show.
      cutLabels: all("section button[title] > span").filter(
        (part) => part.scrollHeight > part.clientHeight + 1,
      ).length,
      scrolls: [
        rail.scrollHeight - rail.clientHeight,
        scrollWidth - clientWidth,
        scrollHeight - clientHeight,
      ],
    };
  });

for (const [seats, game, names, cell, rows] of [
  ["four", late, "short", 85, 1],
  ["four", late, "long", 85, 1],
  ["six", six, "short", 52, 2],
  ["six", six, "long", 52, 2],
] as const) {
  test(`${seats} players with ${names} names: no choice on a panel moves the Base`, async ({
    page,
  }) => {
    const named = names === "long" ? longNames : same;
    const moment = await game();
    const server = await openTable(page, named(waitingOn(moment, 1)));
    const { places } = await measure(page);
    expect(new Set(places.panels.map(([, y]) => y)).size).toBe(rows);
    for (const [what, asked, buttons] of [
      ["target", target(moment), moment.view.players.length],
      ["one Flip", flip(moment, 1), moment.view.players.length],
      ["any Flip", flip(moment, "any"), moment.view.players.length],
      ["steal", steal(moment), 0],
      ["exchange", exchange(moment), moment.view.players.length - 1],
      ["your turn", moment, 0],
    ] as const) {
      server.update(named(asked));
      await expect(page.locator("section button[title]"), what).toHaveCount(buttons);
      expect(await measure(page), what).toEqual({ places, cutLabels: 0, scrolls: [0, 0, 0] });
      if (what === "steal") continue;
      await expect.poll(() => cellOf(page), what).toBeGreaterThanOrEqual(cell);
      expect(await baseCut(page), what).toBe(0);
    }
  });
}

test("your own Station to choose lies under your counters, whole and without a frame of its own", async ({
  page,
}) => {
  await openTable(page, longNames(target(await six())));
  const button = page.getByRole("button", { name: /^Target Ann/ });
  await expect(button).toBeInViewport({ ratio: 1 });
  await expect(button).toHaveText(/^You: Flip /);
  const place = await button.boundingBox();
  const counters = await page.getByRole("group", { name: /\(you\)$/ }).boundingBox();
  if (place === null || counters === null) throw new Error("no button or no counters");
  expect(place.x).toBeCloseTo(counters.x, 0);
  expect(place.width).toBeCloseTo(counters.width, 0);
  expect(place.y).toBeGreaterThanOrEqual(counters.y + counters.height);
  // The panels of the opponents are full: none is an empty frame.
  const panels = page.getByRole("region", { name: "Opponents" }).locator("[data-targeted]");
  await expect(panels).toHaveCount(5);
  await expect(panels.getByRole("group", { name: /^Credits/ })).toHaveCount(5);
});

test("nine cards in Supply and six long names leave the Base cards of 44 px", async ({ page }) => {
  const game = await six();
  await openTable(page, longNames(target({ ...game, view: nineInSupply(game).view })));
  await expect(page.getByRole("button", { name: /^Target / })).toHaveCount(6);
  await expect.poll(() => cellOf(page)).toBeGreaterThanOrEqual(44);
  expect(await baseCut(page)).toBe(0);
  expect((await measure(page)).scrolls).toEqual([0, 0, 0]);
});

test("the buttons in the footer cover neither its links nor each other, also after the game", async ({
  page,
}) => {
  const game = await late();
  const server = await openTable(page, game);
  const apart = async (...names: readonly string[]) => {
    const boxes = await Promise.all(
      [
        ...names.map((name) => page.getByRole("button", { name, exact: true })),
        page.getByRole("link", { name: "Report a problem" }),
        page.getByRole("link", { name: "Suggest a change" }),
        page.getByText(/^Version /),
        page.getByRole("region", { name: "Your hand" }),
        page.getByRole("group", { name: "Ann (you)" }),
      ].map((one) => one.boundingBox()),
    );
    for (const [at, one] of boxes.entries())
      for (const other of boxes.slice(at + 1)) {
        if (one === null || other === null) throw new Error("not on the page");
        const over =
          one.x < other.x + other.width &&
          other.x < one.x + one.width &&
          one.y < other.y + other.height &&
          other.y < one.y + one.height;
        expect(over, `${JSON.stringify(one)} over ${JSON.stringify(other)}`).toBe(false);
      }
  };
  await apart("Help", "Leave game");
  server.update(ended(game));
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("[data-arming]")).toHaveCount(0);
  await page.getByRole("button", { name: "Explore the table" }).click();
  await apart("Help", "Show result", "Back to lobby");
});
