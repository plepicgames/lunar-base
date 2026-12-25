import type { Page } from "@playwright/test";
import { buildView, capitalView } from "../src/client/testing/build-fixture.ts";
import { expect, test } from "./fixtures.ts";
import { building, openTable, threeOrbs, type Moment } from "./phone/games.ts";

// The Build interaction over the real built client. The spec answers the
// socket with a scripted D6 decision and collects what the client sends.
async function showBuild(page: Page, view = buildView()): Promise<Record<string, unknown>[]> {
  const sent: Record<string, unknown>[] = [];
  await page.routeWebSocket("**/ws", (socket) => {
    socket.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as Record<string, unknown>;
      if (message.type !== "hello") {
        sent.push(message);
        return;
      }
      socket.send(
        JSON.stringify({
          type: "welcome",
          protocol: 1,
          token: "0123456789abcdef0123456789abcdef",
          name: "Ann",
          jev: false,
        }),
      );
      socket.send(JSON.stringify({ type: "game.update", game: "g1", seq: 1, view, events: [] }));
    });
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("./");
  await page.getByRole("textbox", { name: "Name" }).fill("Ann");
  await page.getByRole("button", { name: "Enter the lobby" }).click();
  await expect(page.getByRole("button", { name: /^Build / }).first()).toBeVisible();
  return sent;
}

async function boardHeight(page: Page) {
  return await page.evaluate(() => {
    const element = document.querySelector('section[aria-label="Base"] [data-scale]');
    if (element === null) throw new Error("no Base");
    return {
      height: element.clientHeight,
      page: document.documentElement.scrollHeight,
      wide: document.documentElement.scrollWidth,
    };
  });
}

const decide = (option: string) => ({
  type: "game.decide",
  game: "g1",
  decision: "d6",
  option,
});

/** Presses Tab until the control with this name has the focus. */
async function tabTo(page: Page, name: string | RegExp): Promise<void> {
  const target = page.getByRole("button", { name });
  for (let press = 0; press < 60; press += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

test("Build with the mouse: Module, place, a click to turn, Confirm", async ({ page }) => {
  const sent = await showBuild(page);
  const base = page.getByRole("region", { name: "Base" });

  await page.getByRole("button", { name: "Build Depot" }).click();
  await expect(base.getByRole("button", { name: /^Place Depot at / })).toHaveCount(8);
  // Every place lies inside the Base grid: the view is fitted around them.
  const grid = await base.getByTestId("base-viewport").boundingBox();
  if (grid === null) throw new Error("Base viewport has no box");
  for (const place of await base.getByRole("button", { name: /^Place Depot at / }).all()) {
    const box = await place.boundingBox();
    if (box === null) throw new Error("A place has no box");
    expect(box.x).toBeGreaterThanOrEqual(grid.x);
    expect(box.y).toBeGreaterThanOrEqual(grid.y);
    expect(box.x + box.width).toBeLessThanOrEqual(grid.x + grid.width);
    expect(box.y + box.height).toBeLessThanOrEqual(grid.y + grid.height);
  }

  await base.getByRole("button", { name: "Place Depot at 1,0" }).click();
  const preview = base.getByRole("button", { name: "Placing: Turn Depot" });
  await expect(preview).toHaveAttribute("data-turns", "0");
  // The Depot's other cell, 1,1, is a place too: its outline lies over that
  // half of the preview, and the middle of the preview is on its edge.
  await preview.click({ position: { x: 10, y: 10 } });
  await expect(preview).toHaveAttribute("data-turns", "2");

  const bar = page.getByRole("region", { name: "Your decision" });
  await expect(bar.getByRole("status")).toHaveText(
    "Depot · Price 1 Credit · forms yellow and red Orbs · Turn 2 of 3",
  );
  expect(sent).toEqual([]);

  const confirm = bar.getByRole("button", { name: /^Confirm: / });
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await confirm.click();
  expect(sent).toEqual([decide("c-1:1,0,2")]);
});

test("the report's position: the place above the Station takes Lunar Capital lying across", async ({
  page,
}) => {
  const sent = await showBuild(page, capitalView());
  const base = page.getByRole("region", { name: "Base" });

  await page.getByRole("button", { name: "Build Lunar Capital" }).click();
  // No placement has its top cell here: it is the bottom cell of the one across.
  const place = base.getByRole("button", { name: "Place Lunar Capital at 0,-1" });
  await expect(place).toBeInViewport({ ratio: 1 });
  await place.click();
  const preview = base.getByRole("button", { name: "Placing: Turn Lunar Capital" });
  await expect(preview).toHaveAttribute("data-turns", "3");

  const bar = page.getByRole("region", { name: "Your decision" });
  await expect(bar.getByRole("status")).toContainText("forms red and blue Orbs");
  await bar.getByRole("button", { name: /^Confirm: / }).click();
  expect(sent).toEqual([decide("c-4:-1,-1,3")]);
});

// The bar is at its fullest with a preview: text, Confirm, Back and skip.
for (const width of [1024, 1280]) {
  test(`the Build bar leaves the Base board its room at ${String(width)}x720`, async ({ page }) => {
    await showBuild(page);
    await page.setViewportSize({ width, height: 720 });
    const before = await boardHeight(page);
    await page.getByRole("button", { name: "Build Depot" }).click();
    await page.getByRole("button", { name: "Place Depot at 1,0" }).click();
    await expect(page.getByRole("button", { name: /^Confirm: / })).toBeInViewport({ ratio: 1 });

    const board = await boardHeight(page);
    // No less than before a Module was picked, and as much as the generic
    // one-row bar leaves it (table-layout.spec.ts).
    expect(board.height).toBeGreaterThanOrEqual(before.height);
    expect(board.height).toBeGreaterThanOrEqual(90);
    expect(board.page).toBeLessThanOrEqual(720);
    expect(board.wide).toBeLessThanOrEqual(width);
  });
}

/** The longest status a Build can have: the longest Module name, 12 Credits and four kinds of Orb. */
async function longest(): Promise<Moment> {
  const { view, events } = threeOrbs(await building());
  const { pending } = view;
  if (pending === null || !("options" in pending)) throw new Error("no Build");
  const options = pending.options.map((option) =>
    typeof option.card === "string"
      ? { ...option, orbs: ["yellow", "red", "blue", "wild"] }
      : option,
  );
  const first = options.find((option) => typeof option.card === "string")?.card;
  const hand = view.hand.map((card) =>
    card.instance === first ? { ...card, cardId: "mod-underground-headquarters" } : card,
  );
  return { view: { ...view, hand, pending: { ...pending, options } }, events };
}

/** The boxes of the bar and its buttons, by their words, and what is cut off. */
const barBoxes = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector('section[aria-label="Your decision"]');
    if (bar === null) throw new Error("no bar");
    const { height } = bar.getBoundingClientRect();
    const buttons = [...bar.querySelectorAll("button")].map((button) => {
      const { left, right, top, bottom } = button.getBoundingClientRect();
      return { words: button.textContent, left, right, top, bottom };
    });
    const cut = bar.scrollHeight - bar.clientHeight + bar.scrollWidth - bar.clientWidth;
    const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
    return { height, buttons, cut, page: [scrollWidth - clientWidth, scrollHeight - clientHeight] };
  });

// The ordinary bar of each window holds the longest status a Build can have.
for (const [width, height, most] of [
  [1024, 768, 72],
  [1152, 768, 72],
  [1180, 820, 72],
  [1279, 768, 72],
  [1280, 720, 48],
  [1280, 900, 72],
  [1439, 900, 72],
  [1366, 768, 48],
  [1440, 900, 56],
  [2560, 1440, 56],
  [820, 1180, 56],
] as const) {
  test(`the Build bar keeps one height at every step at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openTable(page, await longest());
    const steps = [await barBoxes(page)];
    await page.getByRole("button", { name: "Build Underground Headquarters" }).click();
    steps.push(await barBoxes(page));
    await page
      .getByRole("button", { name: /^Place / })
      .first()
      .click();
    steps.push(await barBoxes(page));
    await page.getByRole("button", { name: "View Bea's Base" }).click();
    steps.push(await barBoxes(page));

    const skip = steps[0].buttons[0];
    for (const step of steps) {
      expect(step.height).toBeLessThanOrEqual(most);
      expect(Math.abs(step.height - steps[0].height)).toBeLessThanOrEqual(1);
      expect(step.cut).toBe(0);
      expect(step.page).toEqual([0, 0]);
      // "Do not Build" stands still, last in the row and apart from the button before it.
      expect(step.buttons.at(-1)).toEqual(skip);
      for (const [at, button] of step.buttons.slice(1).entries()) {
        const before = step.buttons[at];
        const gap = button === step.buttons.at(-1) ? 16 : 8;
        expect(button.top).toBe(before.top);
        expect(button.left - before.right).toBeGreaterThanOrEqual(gap);
      }
    }
    expect(steps[2].buttons.map(({ words }) => words)).toEqual([
      "Back",
      "Turn ⟳",
      "Confirm",
      "Do not Build",
    ]);
  });
}

test("the Turn button by keyboard: it keeps the focus and turns, and Confirm sends that turn", async ({
  page,
}) => {
  const sent = await showBuild(page);
  await page.getByRole("button", { name: "Build Depot" }).click();
  await page.getByRole("button", { name: "Place Depot at 1,0" }).click();
  await tabTo(page, /^Turn$/);
  const turn = page.getByRole("button", { name: "Turn", exact: true });
  const preview = page.getByRole("button", { name: "Placing: Turn Depot" });
  for (const turns of ["2", "3"]) {
    await page.keyboard.press("Enter");
    await expect(preview).toHaveAttribute("data-turns", turns);
    await expect(turn).toBeFocused();
  }
  expect(sent).toEqual([]);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  expect(sent).toEqual([decide("c-1:1,0,3")]);
});

test("Build with Tab, Enter, R and Escape only", async ({ page }) => {
  const sent = await showBuild(page);
  const base = page.getByRole("region", { name: "Base" });

  await tabTo(page, "Build Depot");
  await page.keyboard.press("Enter");
  await expect(base.getByRole("button", { name: "Place Depot at 1,-1" })).toBeFocused();

  await tabTo(page, "Place Depot at 1,0");
  await page.keyboard.press("Enter");
  const preview = base.getByRole("button", { name: "Placing: Turn Depot" });
  await expect(preview).toBeFocused();
  await page.keyboard.press("r");
  await expect(preview).toHaveAttribute("data-turns", "2");

  // Escape steps back to the places, and the same place is picked again.
  await page.keyboard.press("Escape");
  await expect(base.getByRole("button", { name: "Place Depot at 1,0" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("r");
  await page.keyboard.press("r");
  await expect(preview).toHaveAttribute("data-turns", "3");

  await tabTo(page, /^Confirm: /);
  await page.keyboard.press("Enter");
  expect(sent).toEqual([decide("c-1:1,0,3")]);
});

test("Skip sends the skip option", async ({ page }) => {
  const sent = await showBuild(page);
  await page.getByRole("button", { name: "Do not Build", exact: true }).click();
  expect(sent).toEqual([decide("skip")]);
});
