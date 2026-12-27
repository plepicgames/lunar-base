import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { exchange, flip, steal, target } from "./phone/choices.ts";
import { ended, late, longNames, six, waitingOn, wideNames, type Moment } from "./phone/games.ts";
import { baseCut, nineInSupply } from "./phone/supply.ts";
import { openTable } from "./server.ts";

// A tablet held upright: the opponents lie above the Base, three in a row, and keep one height
// whatever they are asked for, so the Base below them stands still.

test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

const same = (moment: Moment): Moment => moment;

/** The game of six without its last player. */
const five = async (): Promise<Moment> => {
  const { view, events } = await six();
  return {
    view: { ...view, players: view.players.slice(0, 5), config: { ...view.config, seats: 5 } },
    events: events.filter(({ text }) => !/\bPlayer 6\b/.test(text)),
  };
};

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
  ["four", late, "wide", 85, 1],
  ["five", five, "short", 73, 1],
  ["five", five, "long", 73, 1],
  ["five", five, "wide", 73, 1],
  ["six", six, "short", 52, 2],
  ["six", six, "long", 52, 2],
  ["six", six, "wide", 52, 2],
] as const) {
  test(`${seats} players with ${names} names: no choice on a panel moves the Base`, async ({
    page,
  }) => {
    const named = { short: same, long: longNames, wide: wideNames }[names];
    const moment = await game();
    const server = await openTable(page, named(waitingOn(moment, 1)));
    const { places } = await measure(page);
    expect(new Set(places.panels.map(([, y]) => y)).size).toBe(rows);
    for (const [what, asked, buttons, sentence] of [
      ["target", target(moment), moment.view.players.length, "Choose a player."],
      ["one Flip", flip(moment, 1), moment.view.players.length, "Flip Stations. Choose a Station."],
      [
        "any Flip",
        flip(moment, "any"),
        moment.view.players.length,
        "Flip Stations. You may choose none.",
      ],
      ["steal", steal(moment), 0, "Steal a Module."],
      ["exchange", exchange(moment), moment.view.players.length - 1, "Exchange Stations."],
      ["your turn", moment, 0, /^(?!Exchange)/],
    ] as const) {
      server.update(named(asked));
      // Decisions of the same number of buttons follow each other: the sentence is this one's.
      await expect(page.getByRole("region", { name: /decision$/i }), what).toContainText(sentence);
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
  const button = page.getByRole("button", { name: /: Target Ann/ });
  await expect(button).toBeInViewport({ ratio: 1 });
  await expect(button).toHaveText(/^You: Flip /);
  const place = await button.boundingBox();
  const counters = await page.getByRole("group", { name: /\(you\)$/ }).boundingBox();
  if (place === null || counters === null) throw new Error("no button or no counters");
  expect(place.x).toBeCloseTo(counters.x, 0);
  expect(place.width).toBeCloseTo(counters.width, 0);
  expect(place.y).toBeGreaterThanOrEqual(counters.y + counters.height);
  // The rail has room for a focus outline that lies this close.
  await page.getByRole("button", { name: /^View Bea/ }).focus();
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus-visible")).toHaveCSS("outline-offset", "1px");
  // The panels of the opponents are full: none is an empty frame.
  const panels = page.getByRole("region", { name: "Opponents" }).locator("[data-targeted]");
  await expect(panels).toHaveCount(5);
  await expect(panels.getByRole("group", { name: /^Credits/ })).toHaveCount(5);
});

for (const [width, height] of [
  [820, 1180],
  [1024, 768],
  [1280, 720],
])
  test(`the Stations you select, whoever has them, leave the Base and the bar where they are at ${String(width)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const game = await six();
    const server = await openTable(page, wideNames(waitingOn(game, 1)));
    for (const [asked, sentence] of [
      [flip(game, 2), "Choose two Stations"],
      [flip(game, "any"), "Flip Stations. You may choose none."],
    ] as const) {
      server.update(wideNames(asked));
      const bar = page.getByRole("region", { name: "Your decision" });
      await expect(bar).toContainText(sentence);
      const { places } = await measure(page);
      const high = (await bar.boundingBox())?.height;
      const names = [/^BW+'s Station/, /^FW+'s Station/];
      // Selected one by one, then given back.
      for (const [step, name] of [...names, ...names].entries()) {
        await page.getByRole("button", { name }).and(page.locator("[aria-pressed]")).click();
        const what = `step ${String(step)}`;
        expect((await measure(page)).places, what).toEqual(places);
        expect((await bar.boundingBox())?.height, what).toBe(high);
        if (step !== 1) continue;
        const send = bar.getByRole("button", { name: /^Flip BW+’s and FW+’s Stations/ });
        await expect(send).toBeInViewport({ ratio: 1 });
        const shown = send.locator("[data-short-name]");
        await expect(shown).toHaveCount(2);
        for (const one of await shown.all())
          expect((await one.boundingBox())?.width).toBeGreaterThanOrEqual(40);
      }
    }
  });

test("no gap stands behind the end of a shortened name, also in another window", async ({
  page,
}) => {
  const game = await six();
  const server = await openTable(page, longNames(flip(game, 1)));
  /** The pixels between the "…" of each name that is cut and the "'s" that follows it. */
  const gaps = () =>
    page.locator("section button[title] [data-short-name]").evaluateAll((names) =>
      names.flatMap((name) => {
        const part = name.firstElementChild;
        const letters = part?.firstChild;
        const after = name.nextElementSibling;
        if (part === null || letters == null || after === null) throw new Error("no name");
        if (part.scrollWidth <= part.clientWidth) return [];
        const pen = document.createElement("canvas").getContext("2d");
        if (pen === null) throw new Error("no canvas");
        const { fontWeight, fontSize, fontFamily } = getComputedStyle(part);
        pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
        const dots = pen.measureText("…").width;
        const { right } = part.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(part);
        for (let end = letters.textContent?.length ?? 0; end > 0; end -= 1) {
          range.setEnd(letters, end);
          const shown = range.getBoundingClientRect().right + dots;
          if (shown <= right) return [Math.abs(after.getBoundingClientRect().left - shown)];
        }
        throw new Error("no letter shows");
      }),
    );
  for (const [width, height] of [
    [1180, 820],
    [1024, 768],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    for (const asked of [flip(game, 1), target(game)]) {
      server.update(longNames(asked));
      await expect(page.locator("section button[title]")).toHaveCount(6);
      await expect.poll(async () => (await gaps()).length).toBeGreaterThan(0);
      await expect.poll(async () => Math.max(...(await gaps()))).toBeLessThanOrEqual(1);
    }
  }
});

test("a rule that the column did not show can be pressed after the tablet is turned upright", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await openTable(page, nineInSupply(await late(), 4));
  const hidden = page.locator('[data-supply="rules"][data-cut]');
  await expect(hidden.first()).toBeAttached();
  const rule = await hidden.first().innerText();
  await page.setViewportSize({ width: 820, height: 1180 });
  const button = page.locator('[data-supply="rules"] button', { hasText: rule }).first();
  await expect(button).toBeInViewport({ ratio: 1 });
  await expect(button).toHaveCSS("opacity", "1");
  await button.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("nine cards in Supply, four with a rule of two lines, leave six players a Base of 38 px", async ({
  page,
}) => {
  const { view, events } = nineInSupply(await six());
  const ids = [
    "inf-terran-embargo",
    "inf-laikas-paradise",
    "inf-space-cowboy-capitalism",
    "inf-runaway-bureaucracy",
  ];
  const supply = view.supply.map((card, at) => ({ ...card, cardId: ids[at] ?? card.cardId }));
  await openTable(page, wideNames({ view: { ...view, supply }, events }));
  const rules = page.locator('[data-supply="rules"] button');
  await expect(rules).toHaveCount(4);
  for (const rule of await rules.all()) await expect(rule).toBeInViewport({ ratio: 1 });
  await expect.poll(() => cellOf(page)).toBeGreaterThanOrEqual(38);
  expect(await baseCut(page)).toBe(0);
  expect((await measure(page)).scrolls).toEqual([0, 0, 0]);
});

test("nine cards in Supply and six long names leave the Base cards of 44 px", async ({ page }) => {
  const game = await six();
  await openTable(page, longNames(target({ ...game, view: nineInSupply(game).view })));
  await expect(page.getByRole("button", { name: /: Target / })).toHaveCount(6);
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
  await apart("Help", "Show result", "One more turn each", "Back to lobby");
});
