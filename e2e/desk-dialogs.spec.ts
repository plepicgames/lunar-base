import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { chooseOne, defence, defer, order } from "./phone/choices.ts";
import {
  early,
  ended,
  late,
  longNames,
  waitingOn,
  withHouseRules,
  type Moment,
} from "./phone/games.ts";
import { openTable, type FakeServer } from "./server.ts";
import { WINDOWS } from "./windows.ts";

// The dialogs of a choice show the cards they are about, and every button of
// them can be reached, at every window of docs/working/desktop-from-phone/plan.md.

/** The most a dialog may be wide: 42rem. */
const WIDEST = 672;
/** The least room between a dialog and the edge of the window. */
const INSET = 16;

const MORE = ["inf-runaway-bureaucracy", "inf-terran-embargo"];

const HIDE = "Hide and look at the table";

const dialogOf = (page: Page) => page.getByRole("dialog");
/** The buttons that send: all but the one that sets the choice aside. */
const answersOf = (page: Page) => dialogOf(page).getByRole("button").filter({ hasNotText: HIDE });
const hideOf = (page: Page) => page.getByRole("button", { name: HIDE });
const showOf = (page: Page) => page.getByRole("button", { name: "Show choices" });

/** Every choice sent so far. Messages arrive in order: an earlier one stands before a later one. */
const sentBy = (server: FakeServer) => () =>
  server.decided().map(({ decision, option }) => `${decision} ${option}`);

/** What is wrong with the open dialog, and by how much its body scrolls. */
const look = (page: Page) =>
  dialogOf(page).evaluate(
    (dialog, { widest, inset }) => {
      const faults: string[] = [];
      const frame = dialog.getBoundingClientRect();
      if (frame.width > widest) faults.push(`${String(frame.width)} px wide`);
      const room = [frame.left, frame.top, innerWidth - frame.right, innerHeight - frame.bottom];
      if (Math.min(...room) < inset) faults.push(`too near the edge: ${room.join()}`);
      for (const element of [dialog, ...dialog.querySelectorAll("*")])
        if (element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1)
          faults.push(`${element.tagName} ${element.className} is too wide`);
      const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
      if (scrollWidth > clientWidth || scrollHeight > clientHeight) faults.push("the page scrolls");
      const body = dialog.querySelector("h2 + div");
      if (body === null) throw new Error("the dialog has no body");
      return { faults, scrolls: body.scrollHeight - body.clientHeight };
    },
    { widest: WIDEST, inset: INSET },
  );

/** Every button, the heading beside it, is whole on the screen once it is brought into view. */
async function reachable(page: Page) {
  for (const button of await dialogOf(page).getByRole("button").all()) {
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect(dialogOf(page).getByRole("heading", { level: 2 })).toBeInViewport({ ratio: 1 });
    const { height } = (await button.boundingBox()) ?? { height: 0 };
    expect(height).toBeGreaterThanOrEqual(44);
  }
}

for (const { width, height, touch = false } of WINDOWS) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });

    test("every dialog of a choice is whole, with its cards", async ({ page }) => {
      const game = await late();
      const server = await openTable(page, order(game));
      const show = async (moment: Moment, title: string | RegExp) => {
        server.update(moment);
        await expect(dialogOf(page).getByRole("heading", { level: 2 })).toHaveText(title);
      };
      const buttons = answersOf(page);
      await expect(dialogOf(page).getByRole("img")).toHaveCount(2);
      expect(await look(page)).toEqual({ faults: [], scrolls: 0 });
      await reachable(page);

      await show(defence(game), "Bea played Double Agent");
      await expect(dialogOf(page).getByRole("img")).toHaveCount(1);
      await expect(buttons.last()).toHaveText("Do not defend");
      expect(await look(page)).toEqual({ faults: [], scrolls: 0 });
      await reachable(page);

      for (const [moment, title] of [
        [chooseOne(game), "Choose one: Solicitor"],
        [defer(game), "Now or later: Experimental Borehole"],
      ] as const) {
        await show(moment, title);
        await expect(dialogOf(page).getByRole("img")).toHaveCount(1);
        await expect(dialogOf(page)).toContainText("On playing this card");
        expect(await look(page)).toEqual({ faults: [], scrolls: 0 });
        await reachable(page);
      }

      // Four Influences and a name of 20 letters: the body may scroll, nothing is lost.
      await show(longNames(defence(game, MORE)), /^Bea .* played Double Agent$/);
      await expect(buttons).toHaveCount(5);
      expect((await look(page)).faults).toEqual([]);
      await reachable(page);
    });
  });
}

for (const [name, asked, first] of [
  ["an order", order, "d913-inf-space-cowboy-capitalism,inf-runaway-bureaucracy 0"],
  ["a defence", defence, "d912 i0"],
] as const) {
  test(`a stray Enter or Space answers nothing when ${name} opens; Tab goes to its first choice`, async ({
    page,
  }) => {
    const game = await late();
    const server = await openTable(page, game);
    server.update(asked(game));
    await expect(dialogOf(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    await expect(dialogOf(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialogOf(page).getByRole("button").first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect.poll(sentBy(server)).toEqual([first]);
  });
}

test("in a low window the body scrolls under the heading, and Tab stays on the buttons", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 320 });
  const server = await openTable(page, defence(await late(), MORE));
  const { faults, scrolls } = await look(page);
  expect(faults.filter((fault) => fault !== "the page scrolls")).toEqual([]);
  expect(scrolls).toBeGreaterThan(0);
  await reachable(page);

  // The way to the table stands still under what scrolls.
  await answersOf(page).first().scrollIntoViewIfNeeded();
  await expect(hideOf(page)).toBeInViewport({ ratio: 1 });

  // The card and its text are to look at: only the buttons are stops.
  const buttons = dialogOf(page).getByRole("button");
  await buttons.first().focus();
  for (const at of [1, 2, 3, 4, 5, 0]) {
    await page.keyboard.press("Tab");
    await expect(buttons.nth(at)).toBeFocused();
  }
  await page.keyboard.press("Shift+Tab");
  await expect(hideOf(page)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(answersOf(page).last()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(server.decided).toMatchObject([{ option: "decline" }]);
});

for (const [kind, asked, answer, pressed] of [
  ["choose one", chooseOne, "d910 0", []],
  ["now or later", defer, "d911 now", []],
  ["a defence", defence, "d912 i0", ['[data-card="i0"]', '[data-card="i1"]']],
  [
    "an order",
    order,
    "d913-inf-space-cowboy-capitalism,inf-runaway-bureaucracy 0",
    ['[data-card="o0"]', '[data-card="o1"]'],
  ],
] as const) {
  test(`${kind} is set aside, the table is read, and only an answer is sent`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const game = await late();
    const server = await openTable(page, asked(game));
    const region = (name: string) => page.getByRole("region", { name, exact: true });
    const bar = region("Your decision");
    const { height } = (await bar.boundingBox()) ?? {};

    // A click beside the dialog does nothing, and Escape still hides it.
    await page.mouse.click(5, 5);
    await expect(hideOf(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialogOf(page)).toHaveCount(0);
    await expect(showOf(page)).toBeFocused();
    await expect(bar.getByRole("button")).toHaveCount(1);
    expect((await bar.boundingBox())?.height).toBe(height);

    // From there Tab goes on into the hand.
    await page.keyboard.press("Tab");
    await expect(region("Your hand").getByRole("button").first()).toBeFocused();

    // Whatever opens to read closes again, and the choice stays aside.
    for (const opens of ["View Discard pile", "Help", "Leave game"]) {
      await page.getByRole("button", { name: opens, exact: true }).click();
      await expect(dialogOf(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialogOf(page)).toHaveCount(0);
    }
    await page.getByRole("button", { name: "View Cy's Base" }).click();
    await expect(page.getByRole("heading", { name: "Cy's Base" })).toBeVisible();
    await page.getByRole("button", { name: "Zoom in" }).click();
    // Also the cards that name an answer: an Influence to defend with, an effect in Supply.
    for (const card of pressed) {
      await page.locator(`:is([aria-label="Your hand"], [aria-label="Supply"]) ${card}`).click();
    }
    await page.mouse.move(1, 1);
    expect(sentBy(server)()).toEqual([]);
    await region("Influences in this game").getByRole("button").first().click();
    await expect(dialogOf(page)).toBeVisible();

    // The same decision again leaves the reader; Escape then closes the reader alone.
    server.update(asked(game));
    await dialogOf(page).getByRole("button", { name: "Close" }).click();
    await expect(showOf(page)).toBeVisible();

    await showOf(page).press("Enter");
    await expect(hideOf(page)).toBeVisible();
    await expect(page.locator("[data-arming]")).toHaveCount(0);
    await hideOf(page).click();
    // A double click opens it, and its second press answers nothing.
    await showOf(page).dblclick();
    await expect(hideOf(page)).toBeVisible();
    await expect(page.locator("[data-arming]")).toHaveCount(0);
    expect(sentBy(server)()).toEqual([]);
    await answersOf(page).first().click();
    await expect.poll(sentBy(server)).toEqual([answer]);
  });
}

test("a new choice and the result come over what you read while a choice is aside", async ({
  page,
}) => {
  const game = await late();
  const server = await openTable(page, order(game));
  const read = page.getByRole("region", { name: "Influences in this game" }).getByRole("button");
  await hideOf(page).click();
  await read.first().click();
  // Of the same kind.
  server.update(order(game, MORE));
  await expect(dialogOf(page)).toHaveCount(1);
  await expect(dialogOf(page)).toHaveAccessibleName("Choose the order");
  await expect(dialogOf(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await read.first().click();
  server.update(ended(game));
  await expect(dialogOf(page)).toHaveCount(1);
  await expect(dialogOf(page)).toHaveAccessibleName("Game result");
  await expect(showOf(page)).toHaveCount(0);
  expect(sentBy(server)()).toEqual([]);
});

for (const place of ["Your hand", "Supply"])
  test(`a card opened with Space from ${place} makes way for the choices and for a new one`, async ({
    page,
  }) => {
    const game = await late();
    const server = await openTable(page, order(game));
    const card = page.getByRole("region", { name: place }).locator("[data-card]").first();
    const read = async () => {
      await page.keyboard.press("Escape");
      await expect(showOf(page)).toBeFocused();
      await card.focus();
      await page.keyboard.press("Space");
      await expect(dialogOf(page)).toHaveCount(1);
      await expect(hideOf(page)).toHaveCount(0);
    };
    const alone = async () => {
      await expect(dialogOf(page)).toHaveCount(1);
      await expect(dialogOf(page)).toHaveAccessibleName("Choose the order");
      await expect(dialogOf(page)).toBeFocused();
    };
    await read();
    await showOf(page).click();
    await alone();
    await read();
    server.update(order(game, MORE));
    await alone();
    await page.keyboard.press("Tab");
    await expect(answersOf(page).first()).toBeFocused();
    expect(sentBy(server)()).toEqual([]);
  });

test("one Escape closes only what lies on top: Help, then the choice under it", async ({
  page,
}) => {
  const game = await late();
  const server = await openTable(page, game);
  await page.getByRole("button", { name: "Help", exact: true }).click();
  server.update(chooseOne(game));
  await expect(dialogOf(page)).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(dialogOf(page)).toHaveCount(1);
  await expect(answersOf(page).first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(showOf(page)).toBeFocused();
});

for (const [width, height] of [
  [1280, 720],
  [1440, 900],
] as const) {
  test(`Help shows its whole page and the buttons under it at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const game = await late();
    const server = await openTable(page, game);
    for (const moment of [game, withHouseRules(game)]) {
      server.update(moment);
      await page.getByRole("button", { name: "Help", exact: true }).click();
      const help = page.getByRole("dialog", { name: "Rulebook help" });
      for (const name of ["Previous", "Next"]) {
        await expect(help.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
      }
      expect(await help.evaluate((all) => all.scrollHeight - all.clientHeight)).toBe(0);
      const picture = await help.getByRole("img", { name: /^Rulebook page/ }).boundingBox();
      expect(picture?.height).toBeGreaterThan(height / 2);
      await page.keyboard.press("Escape");
      await expect(help).toHaveCount(0);
    }
  });
}

test("Escape closes Help alone over a card opened with Space, then the card", async ({ page }) => {
  await openTable(page, await late());
  const card = page.getByRole("region", { name: "Your hand" }).locator("[data-card]").first();
  await card.focus();
  await page.keyboard.press("Space");
  await expect(dialogOf(page)).toBeFocused();
  await page.keyboard.press("?");
  await expect(dialogOf(page)).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(dialogOf(page)).toHaveCount(1);
  await expect(dialogOf(page)).toBeFocused();
  await expect(page.getByRole("dialog", { name: "Rulebook help" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(card).toBeFocused();
});

test("a card that the mouse waits on does not open over a question that comes meanwhile", async ({
  page,
}) => {
  const game = await late();
  const server = await openTable(page, waitingOn(game, 2));
  const card = page.getByRole("region", { name: "Your hand" }).locator("[data-card]").first();
  await card.hover();
  // Nothing lies over the table for this one, so the mouse stays on the card.
  server.update(game);
  await expect(page.getByRole("region", { name: "Your decision" })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(dialogOf(page)).toHaveCount(0);
  await page.mouse.move(1, 1);
  await card.hover();
  await expect(dialogOf(page)).toBeVisible();
});

test("a card opened by a press takes the place of one opened with Space", async ({ page }) => {
  await openTable(page, await early());
  const card = page.getByRole("region", { name: "Supply" }).locator("[data-card]").last();
  await card.focus();
  await page.keyboard.press("Space");
  await expect(dialogOf(page)).toBeFocused();
  // The Base stands before Supply in the document, and the view of the card lets a press through.
  await page.getByRole("button", { name: /^Look at the other side of your/ }).click();
  await expect(dialogOf(page)).toHaveCount(1);
  await expect(dialogOf(page).getByRole("button", { name: "Close" })).toBeVisible();
  await expect(dialogOf(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(card).toBeFocused();
});
