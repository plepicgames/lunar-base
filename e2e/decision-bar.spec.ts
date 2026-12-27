import type { Page } from "@playwright/test";
import { cardName } from "../src/client/cards.ts";
import { expect, test } from "./fixtures.ts";
import { asking, everyKind } from "./phone/decisions.ts";
import { flip, target } from "./phone/choices.ts";
import { building, early, late, six, threeOrbs, waitingOn, type Moment } from "./phone/games.ts";
import { openTable } from "./server.ts";

// The decision bar keeps one height through the ordinary moments of a turn, so the Base above it
// stands still. Only a long list of options may make it higher.

/**
 * The ordinary bar in each window, the least size of the late game's Base, and that of its Station.
 * A short side under 75, 69, 81, 70, 115, 135 or 61 px would be smaller than before Supply was a
 * column; these hold what the column, the hand's sizes and the rail gave it, less 1 or 2 px. At
 * 1180x820 the small Bases beside the answers, 44 px wide for a finger, take 12 px of its width.
 */
const WINDOWS = [
  { width: 1024, height: 768, bar: 72, base: [475, 468], station: [75, 150] },
  { width: 1280, height: 720, bar: 48, base: [651, 462], station: [100, 201] },
  { width: 1366, height: 768, bar: 48, base: [737, 492], station: [108, 216] },
  { width: 1440, height: 900, bar: 56, base: [745, 562], station: [120, 240] },
  { width: 1920, height: 1080, bar: 56, base: [1145, 690], station: [134, 268] },
  { width: 2560, height: 1440, bar: 56, base: [1528, 990], station: [134, 268] },
  { width: 1180, height: 820, bar: 72, base: [587, 506], station: [94, 189], touch: true },
  { width: 820, height: 1180, bar: 56, base: [538, 594], station: [85, 171], touch: true },
];

/** The first sentence of the bar for each kind: it is there once the bar shows that decision. */
const ASKS: Readonly<Record<string, string>> = {
  main_action: "Choose a Main Action.",
  agent: "Play an Agent.",
  draft: "Draft a card.",
  discard: "Discard a card.",
  resell: "Resell a card.",
  target: "Choose a player.",
  steal_module: "Steal a Module.",
  exchange_station: "Exchange Stations.",
  choose_one: "Choose one.",
  defer: "Now or later.",
  defence: "Defend against an effect.",
  order: "Choose the order.",
  flip: "Flip Stations.",
};

/** Where the bar, the Base and its Station are, and what is cut off. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const one = (selector: string) => {
      const element = document.querySelector(selector);
      if (element === null) throw new Error(`no ${selector}`);
      return element;
    };
    const box = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    const bar = one('section[aria-label="Your decision"], section[aria-label="Decision"]');
    const edges = bar.getBoundingClientRect();
    const board = one('section[aria-label="Base"]');
    const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
    return {
      bar: box(bar),
      base: box(one('section[aria-label="Base"]')),
      station: box(one('[data-testid="base-card"]')),
      // The parts of the bar that reach out of it. A dialog lies over the table.
      cut: [...bar.querySelectorAll(":scope > p, :scope > ul button")].filter((part) => {
        const { left, right, top, bottom } = part.getBoundingClientRect();
        return left < edges.left || right > edges.right || top < edges.top || bottom > edges.bottom;
      }).length,
      scrolls: bar.scrollHeight - bar.clientHeight + bar.scrollWidth - bar.clientWidth,
      boardScrolls: board.scrollHeight - board.clientHeight,
      page: [scrollWidth - clientWidth, scrollHeight - clientHeight],
    };
  });

/** The table of `moment` with the pending decision of another, so only the bar differs. */
const withPending = (moment: Moment, { view }: Moment): Moment => ({
  ...moment,
  view: { ...moment.view, pending: view.pending },
});

for (const { width, height, bar, base, station, touch = false } of WINDOWS) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(size, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });

    test(`the bar has one height and the Base stands still at ${size}`, async ({ page }) => {
      const game = await late();
      const server = await openTable(page, game);
      const first = await measure(page);
      expect(first.boardScrolls).toBeLessThanOrEqual(1);
      expect(first.base.width).toBeGreaterThanOrEqual(base[0] - 0.5);
      expect(first.base.height).toBeGreaterThanOrEqual(base[1] - 0.5);
      expect(first.station.width).toBeGreaterThanOrEqual(station[0] - 0.5);
      expect(first.station.height).toBeGreaterThanOrEqual(station[1] - 0.5);

      const steady = async (what: string) => {
        const now = await measure(page);
        expect.soft(now.bar.height, `the bar: ${what}`).toBeCloseTo(bar, 0);
        expect.soft([now.cut, now.scrolls, ...now.page], what).toEqual([0, 0, 0, 0]);
        expect.soft(Math.abs(now.bar.y - first.bar.y), what).toBeLessThanOrEqual(1);
        expect.soft(Math.abs(now.base.y - first.base.y), what).toBeLessThanOrEqual(1);
        expect.soft(Math.abs(now.base.height - first.base.height), what).toBeLessThanOrEqual(1);
      };
      await steady("main action");
      const cards = game.view.hand.map(({ instance }) => ({
        id: instance,
        card: instance,
        label: "Play it",
      }));
      const goOn = { id: "go_on", label: "Go on to the Main Action" };
      const nobody = { ...game, view: { ...game.view, pending: null } };
      const watcher = waitingOn(game, 2);
      const says = page.locator(
        'section[aria-label="Your decision"] > p, section[aria-label="Decision"] > p',
      );
      for (const [what, moment, sentence] of [
        ["nothing pending", nobody, "Waiting for the next decision."],
        ["an Agent or go on", asking(game, "agent", [...cards, goOn]), ASKS.agent],
        ...everyKind(game)
          // Build has its steps below.
          .filter(({ kind }) => kind !== "build")
          .map(({ kind, moment: asked }) => [kind, withPending(game, asked), ASKS[kind]] as const),
      ] as const) {
        // You wait between two decisions, so no sentence is left over from the one before.
        server.update(watcher);
        await expect(says).toHaveText("Cy is choosing a Main Action.");
        await steady("waiting");
        server.update(moment);
        await expect(says).toContainText(sentence);
        await steady(what);
        const hide = page.getByRole("button", { name: "Hide and look at the table" });
        if ((await hide.count()) === 0) continue;
        await hide.click();
        await expect(page.getByRole("button", { name: "Show choices" })).toBeVisible();
        await steady(`${what}, set aside`);
      }

      // A watcher's table has no hand to compare the Base with; the bar is the same.
      server.update({ ...watcher, view: { ...watcher.view, you: null, hand: [] } });
      await expect(page.getByText("Watching · Cy")).toBeVisible();
      expect((await measure(page)).bar.height).toBeCloseTo(bar, 0);
    });

    test(`every step of a Build has the ordinary bar at ${size}`, async ({ page }) => {
      const moment = await building();
      const server = await openTable(page, moment);
      const first = await measure(page);
      const steady = async (what: string) => {
        const now = await measure(page);
        expect.soft(now.bar.height, `the bar: ${what}`).toBeCloseTo(bar, 0);
        expect.soft(Math.abs(now.base.y - first.base.y), what).toBeLessThanOrEqual(1);
        expect.soft(Math.abs(now.base.height - first.base.height), what).toBeLessThanOrEqual(1);
        expect.soft([now.cut, now.scrolls, ...now.page], what).toEqual([0, 0, 0, 0]);
      };
      const place = async () => {
        await page
          .locator('section[aria-label="Your hand"] [data-decision-option]')
          .first()
          .click();
        await expect(page.getByRole("status")).toContainText("Pick a place on your Base.");
        await steady("places");
        await page
          .getByRole("button", { name: /^Place / })
          .first()
          .click();
        await expect(page.getByRole("button", { name: /^Confirm: / })).toBeVisible();
        await steady("preview");
      };
      await steady("pick");
      await place();

      // Confirm and "Do not Build" are apart, but not across a wide table.
      const box = async (name: string | RegExp) => {
        const found = await page.getByRole("button", { name }).boundingBox();
        if (found === null) throw new Error("no button");
        return found;
      };
      const [confirm, skip] = [await box(/^Confirm: /), await box("Do not Build")];
      const gap = skip.x - confirm.x - confirm.width;
      expect(gap).toBeGreaterThanOrEqual(16);
      expect(gap).toBeLessThanOrEqual(width >= 1280 ? 24 : 240);
      // The row ends 64em from the left edge of the bar, however wide the window is.
      const end = 64 * (width === 2560 ? 20 : width === 1920 ? 18 : 16);
      if (width >= 1280)
        expect(skip.x + skip.width - first.bar.x).toBeCloseTo(
          Math.min(end, first.bar.width - 12),
          0,
        );
      if (width >= 1366) {
        const status = await page.getByRole("status").boundingBox();
        expect(status?.y).toBeLessThan(confirm.y + confirm.height);
        expect(confirm.y).toBeLessThan((status?.y ?? 0) + (status?.height ?? 0));
      }

      const wordy = threeOrbs(moment);
      const hand = wordy.view.hand.map((card) =>
        card.cardId.startsWith("mod-") ? { ...card, cardId: "mod-underground-headquarters" } : card,
      );
      const { pending } = wordy.view;
      if (pending === null) throw new Error("no Build");
      server.update({
        ...wordy,
        view: { ...wordy.view, hand, pending: { ...pending, id: "d901" } as typeof pending },
      });
      await expect(page.getByText("Pick a Module in your hand.")).toBeVisible();
      await place();
    });

    test(`six players: a target and a Flip keep the ordinary bar at ${size}`, async ({ page }) => {
      const game = await six();
      const server = await openTable(page, target(game));
      for (const [what, moment] of [
        ["target", target(game)],
        ["any Flip", flip(game, "any")],
      ] as const) {
        server.update(moment);
        await expect(
          page.getByText(what === "target" ? /^Choose a player/ : /^Flip Stations/),
        ).toBeVisible();
        const now = await measure(page);
        expect(now.bar.height, what).toBeCloseTo(bar, 0);
        expect([now.cut, now.scrolls, ...now.page], what).toEqual([0, 0, 0, 0]);
      }
    });

    test(`the first decision of a game has the ordinary bar at ${size}`, async ({ page }) => {
      const game = await early();
      const server = await openTable(page, waitingOn(game, 2));
      await expect(page.getByText("Cy is choosing a Main Action.")).toBeVisible();
      const waiting = await measure(page);
      server.update(game);
      const buttons = page.getByRole("region", { name: "Your decision" }).getByRole("button");
      await expect(buttons).toHaveText(["Draft", "Build", "Resell x2, Draw"]);
      const now = await measure(page);
      expect(now.bar.height).toBeCloseTo(bar, 0);
      expect([now.cut, now.scrolls, ...now.page]).toEqual([0, 0, 0, 0]);
      expect(Math.abs(now.bar.y - waiting.bar.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(now.base.y - waiting.base.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(now.base.height - waiting.base.height)).toBeLessThanOrEqual(1);
    });

    test(`a long list of options is whole at ${size}`, async ({ page }) => {
      const game = await early();
      const { pending } = game.view;
      if (pending === null || !("options" in pending)) throw new Error("no main action");
      const [module] = game.view.players[0].base.modules;
      const boxes = ["Build, Draw, Discard", "Draw x2"].map((label, box) => ({
        id: `${module.instance}:${String(box)}`,
        label: `${cardName(module.cardId)}: ${label}`,
        card: module.instance,
        box,
      }));
      await openTable(page, asking(game, "main_action", [...pending.options, ...boxes]));
      // Two cards offer a box, so each group says its card.
      const region = page.getByRole("region", { name: "Your decision" });
      for (const name of ["Terran Outpost", cardName(module.cardId)])
        await expect(region.getByText(name, { exact: true })).toBeVisible();
      const now = await measure(page);
      expect(now.bar.height).toBeGreaterThanOrEqual(bar - 0.5);
      expect([now.cut, now.scrolls, ...now.page]).toEqual([0, 0, 0, 0]);
    });
  });
}

test("your decision has an edge and a bold first sentence, waiting has neither", async ({
  page,
}) => {
  const game = await late();
  const server = await openTable(page, game);
  const look = (name: string) =>
    page.getByRole("region", { name, exact: true }).evaluate((bar) => {
      const { borderLeftWidth, backgroundColor } = getComputedStyle(bar);
      const text = bar.querySelector("strong");
      return {
        edge: borderLeftWidth,
        ground: backgroundColor,
        bold: text?.textContent ?? null,
        left: Math.round((bar.querySelector("p")?.getBoundingClientRect().left ?? 0) * 10),
      };
    });
  const yours = await look("Your decision");
  server.update(waitingOn(game, 2));
  await expect(page.getByRole("region", { name: "Decision", exact: true })).toBeVisible();
  const waiting = await look("Decision");
  expect([yours.edge, waiting.edge]).toEqual(["4px", "0px"]);
  expect([yours.bold, waiting.bold]).toEqual(["Choose a Main Action.", null]);
  expect(yours.ground).not.toBe(waiting.ground);
  // The words begin at the same place.
  expect(yours.left).toBe(waiting.left);
});

/** What of the bar's buttons is out of the bar or over the sentence, and what scrolls. */
const buttonsOf = (page: Page) =>
  page.getByRole("region", { name: "Your decision" }).evaluate((bar) => {
    const edges = bar.getBoundingClientRect();
    const text = bar.querySelector("p")?.getBoundingClientRect();
    const buttons = [...bar.querySelectorAll("button")].map((button) =>
      button.getBoundingClientRect(),
    );
    const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
    return {
      out: buttons.filter(
        ({ left, right, top, bottom }) =>
          left < edges.left || right > edges.right || top < edges.top || bottom > edges.bottom,
      ).length,
      over: buttons.filter(
        ({ left, top }) => text !== undefined && left < text.right && top < text.bottom,
      ).length,
      textWidth: text?.width ?? 0,
      scrolls: [bar.scrollWidth - bar.clientWidth, bar.scrollHeight - bar.clientHeight],
      page: [scrollWidth - clientWidth, scrollHeight - clientHeight],
    };
  });

for (const { width, height } of WINDOWS) {
  test(`a Build with other long options wraps them at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const { view, events } = await building();
    const { pending } = view;
    if (pending === null || !("options" in pending)) throw new Error("no Build");
    const others = [1, 2, 3].map((at) => ({
      id: `other-${String(at)}`,
      label: `Build Underground Headquarters at ${String(at)},0 upright, pay 12`,
    }));
    const options = [...pending.options, ...others];
    await openTable(page, { view: { ...view, pending: { ...pending, options } }, events });
    const whole = async () => {
      const found = await buttonsOf(page);
      expect(found).toMatchObject({ out: 0, over: 0, scrolls: [0, 0], page: [0, 0] });
      expect(found.textWidth).toBeGreaterThan(200);
    };
    for (const { label } of others) {
      await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible();
    }
    await whole();
    await page.locator('section[aria-label="Your hand"] [data-decision-option]').first().click();
    await page
      .getByRole("button", { name: /^Place / })
      .first()
      .click();
    await expect(page.getByRole("button", { name: /^Confirm: / })).toBeVisible();
    await whole();
  });
}

for (const { width, height } of [
  { width: 1440, height: 900 },
  { width: 720, height: 450 },
]) {
  test(`a click on the glowing Station shows its first box in the bar at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const server = await openTable(page, await early());
    const base = page.getByRole("region", { name: "Base" });
    // After a click on another button the browser would draw no ring by itself.
    await base.getByRole("button", { name: "Fit Base" }).click();
    const station = base.locator("[data-highlighted]").first();
    await station.scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => scrollY);
    await station.click();
    const first = page.locator("[data-boxes] button").first();
    await expect(first).toBeFocused();
    await expect(first).toBeInViewport({ ratio: 1 });
    expect(await first.evaluate((button) => getComputedStyle(button).outlineStyle)).toBe("solid");
    // The bar is always in view: the page does not move under the pointer.
    expect(await page.evaluate(() => scrollY)).toBe(scrolled);
    expect(server.sent.filter(({ type }) => type === "game.decide")).toEqual([]);
  });
}

test("a drag that begins or ends on the glowing Station moves a zoomed Base and leads nowhere", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const server = await openTable(page, await early());
  const base = page.getByRole("region", { name: "Base" });
  for (let press = 0; press < 4; press += 1)
    await base.getByRole("button", { name: "Zoom in" }).click();
  const station = base.locator("[data-highlighted]").first();
  const at = async () => {
    const box = await station.boundingBox();
    if (box === null) throw new Error("no Station");
    return box;
  };
  const inBar = page.locator("[data-boxes] button:focus");
  const viewport = await base.getByTestId("base-viewport").boundingBox();
  if (viewport === null) throw new Error("no Base");
  const before = await at();
  // A point of the Station that is in view.
  const x = Math.max(before.x, viewport.x) + 60;
  const y = viewport.y + viewport.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y + 30, { steps: 8 });
  await page.mouse.up();
  const dragged = await at();
  expect(dragged.x - before.x).toBeCloseTo(40, 0);
  expect(dragged.y - before.y).toBeCloseTo(30, 0);
  await expect(inBar).toHaveCount(0);
  // A hand that shakes a little still clicks, and the Base stays.
  await page.mouse.down();
  await page.mouse.move(x + 42, y + 31);
  await page.mouse.up();
  await expect(page.locator("[data-boxes] button").first()).toBeFocused();
  expect(await at()).toEqual(dragged);
  expect(server.sent.filter(({ type }) => type === "game.decide")).toEqual([]);
});

test("a second click on the Station brings its box back into a bar that was scrolled", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const { view, events } = await early();
  const { pending } = view;
  if (pending === null || !("options" in pending)) throw new Error("no decision");
  const many = Array.from({ length: 5 }, () => pending.options).flat();
  const options = many.map((option, at) => ({
    ...option,
    id: String(at),
    label: `${option.label}, Draw, Discard, Draft, Resell x2`,
  }));
  await openTable(page, { view: { ...view, pending: { ...pending, options } }, events });
  const bar = page.getByRole("region", { name: "Your decision" });
  const station = page.getByRole("region", { name: "Base" }).locator("[data-highlighted]").first();
  const first = page.locator("[data-boxes] button").first();
  await station.click();
  await expect(first).toBeInViewport({ ratio: 1 });
  await bar.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(first).not.toBeInViewport({ ratio: 1 });
  await station.click();
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport({ ratio: 1 });
});

test("the focus ring of a button is whole in the lowest bar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openTable(page, await late());
  const button = page.getByRole("region", { name: "Your decision" }).getByRole("button").first();
  for (let press = 0; press < 60; press += 1) {
    if (await button.evaluate((element) => element.matches(":focus-visible"))) break;
    await page.keyboard.press("Tab");
  }
  await expect(button).toBeFocused();
  const [ring, room] = await button.evaluate((element) => {
    const { outlineWidth, outlineOffset } = getComputedStyle(element);
    const bar = element.closest("section[data-kind]")?.getBoundingClientRect();
    const { top, bottom } = element.getBoundingClientRect();
    if (bar === undefined) throw new Error("no bar");
    return [
      Number.parseFloat(outlineWidth) + Number.parseFloat(outlineOffset),
      Math.min(top - bar.top, bar.bottom - bottom),
    ];
  });
  expect(ring).toBeGreaterThan(1);
  expect(ring).toBeLessThanOrEqual(room);
});
