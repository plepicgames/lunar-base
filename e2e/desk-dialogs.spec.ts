import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { defence, order } from "./phone/choices.ts";
import { late, longNames, openTable, type Moment } from "./phone/games.ts";

// The dialogs of an order and of a defence show the cards they are about, and every button of
// them can be reached, at every window of docs/working/desktop-from-phone/plan.md.

const WINDOWS = [
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
  { width: 1180, height: 820, touch: true },
  { width: 820, height: 1180, touch: true },
];

/** The most a dialog may be wide: 42rem. */
const WIDEST = 672;
/** The least room between a dialog and the edge of the window. */
const INSET = 16;

const MORE = ["inf-runaway-bureaucracy", "inf-terran-embargo"];

const dialogOf = (page: Page) => page.getByRole("dialog");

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

    test("an order and a defence are whole, with their cards", async ({ page }) => {
      const game = await late();
      const server = await openTable(page, order(game));
      const show = async (moment: Moment, title: string | RegExp) => {
        server.update(moment);
        await expect(dialogOf(page).getByRole("heading", { level: 2 })).toHaveText(title);
      };
      const buttons = dialogOf(page).getByRole("button");
      await expect(dialogOf(page).getByRole("img")).toHaveCount(2);
      expect(await look(page)).toEqual({ faults: [], scrolls: 0 });
      await reachable(page);

      await show(defence(game), "Bea played Double Agent");
      await expect(dialogOf(page).getByRole("img")).toHaveCount(1);
      await expect(buttons.last()).toHaveText("Do not defend");
      expect(await look(page)).toEqual({ faults: [], scrolls: 0 });
      await reachable(page);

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
    // Messages arrive in order: an earlier choice would stand before this one.
    const sent = () =>
      (server.sent as readonly { type: string; decision?: string; option?: string }[])
        .filter(({ type }) => type === "game.decide")
        .map(({ decision = "", option = "" }) => `${decision} ${option}`);
    await expect.poll(sent).toEqual([first]);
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

  // The card and its text are to look at: only the choices are stops.
  const buttons = dialogOf(page).getByRole("button");
  await buttons.first().focus();
  for (const at of [1, 2, 3, 4, 0]) {
    await page.keyboard.press("Tab");
    await expect(buttons.nth(at)).toBeFocused();
  }
  await page.keyboard.press("Shift+Tab");
  await expect(buttons.last()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect
    .poll(() => server.sent.filter(({ type }) => type === "game.decide"))
    .toMatchObject([{ option: "decline" }]);
});
