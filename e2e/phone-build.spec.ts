import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { buildSelection, type Option } from "../src/client/table/build/selection.ts";
import { building, openTable, widest, type FakeServer, type Moment } from "./phone/games.ts";
import { Touch, stageCentre } from "./phone/touch.ts";

// Row P4 of docs/working/mobile-take2/plan.md: Build on the stage. Pick a Module in the hand,
// see its places outlined on your Base, tap one to see the Module there, turn it, confirm. Only
// Confirm Build and Do not Build send; places, the preview and Back never do.

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

let moment: Moment;
test.beforeAll(async () => {
  moment = await building();
});

const decides = (server: FakeServer) =>
  server.sent
    .filter(({ type }) => type === "game.decide")
    .map((sent) => {
      const { decision, option } = sent as unknown as { decision: string; option: string };
      return { decision, option };
    });

const options = (from: Moment): readonly Option[] => {
  const { pending } = from.view;
  if (pending === null || !("options" in pending)) throw new Error("no Build");
  return pending.options;
};
const decisionId = (from: Moment) => {
  const { pending } = from.view;
  return pending !== null && "id" in pending ? pending.id : "";
};

const dialog = (page: Page) => page.getByRole("dialog");
const stage = (page: Page) => page.getByTestId("phone-stage");
const hand = (page: Page) => page.getByRole("list", { name: "Your hand" });
const bar = (page: Page) => page.getByRole("region", { name: "Build" });
const places = (page: Page) => stage(page).locator("[data-offer-cell]");
const preview = (page: Page) => stage(page).locator("[data-offer-preview]");

async function press(button: Locator) {
  await expect(button).toHaveAttribute("data-armed", "");
  await button.tap();
}

/** Picks a Module from the hand by the reader's "Build this Module". */
async function pick(page: Page, name: string) {
  await hand(page)
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .tap();
  await dialog(page).getByRole("button", { name: "Build this Module" }).tap();
  await expect(bar(page)).toBeVisible();
}

const place = (page: Page, x: number, y: number) =>
  stage(page).locator(`[data-offer-cell="${String(x)},${String(y)}"]`);

test.describe("Build on the stage", () => {
  test.use(PHONE);

  test("the Modules that can be built glow in the hand, and the prompt keeps Do not Build", async ({
    page,
  }) => {
    await openTable(page, moment);
    const glowing = hand(page).locator("[data-pick]");
    await expect(glowing).toHaveCount(3);
    await expect(page.getByRole("region", { name: "Your decision" })).toContainText(
      "Tap a glowing Module",
    );
    await expect(page.getByRole("button", { name: "Do not Build" })).toBeVisible();
    await expect(places(page)).toHaveCount(0);
  });

  test("Module, place, Turn, Confirm sends the engine's option for exactly that placement", async ({
    page,
  }) => {
    const server = await openTable(page, moment);
    await pick(page, "Bacon Printer");
    await expect(hand(page)).toBeHidden();
    const all = options(moment);
    const printer = "c50";
    let expected = buildSelection(all, { type: "module", card: printer });
    await expect(places(page)).toHaveCount(expected.cells.length);
    await place(page, -3, -2).tap();
    expected = buildSelection(all, { type: "cell", x: -3, y: -2 }, expected);
    expect(expected.turns.length).toBe(3);
    await expect(preview(page)).toHaveCount(1);
    await expect(bar(page)).toContainText("Bacon Printer here?");
    await expect(bar(page)).toContainText("turn 1 of 3");
    await bar(page).getByRole("button", { name: "Turn" }).tap();
    await expect(bar(page)).toContainText("turn 2 of 3");
    expected = buildSelection(all, { type: "turn" }, expected);
    await press(bar(page).getByRole("button", { name: "Confirm Build" }));
    await page.waitForTimeout(450);
    expect(decides(server)).toEqual([
      { decision: decisionId(moment), option: expected.option?.id },
    ]);
  });

  test("a tap on a place or on the preview sends nothing; the preview turns", async ({ page }) => {
    const server = await openTable(page, moment);
    await pick(page, "Bacon Printer");
    for (const [x, y] of [
      [-3, -3],
      [-4, 0],
      [2, -2],
      [-3, -2],
    ]) {
      await place(page, x, y).tap();
      await expect(preview(page)).toHaveCount(1);
    }
    await expect(bar(page)).toContainText("turn 1 of 3");
    await preview(page).tap({ force: true });
    await expect(bar(page)).toContainText("turn 2 of 3");
    await preview(page).tap({ force: true });
    await page.waitForTimeout(450);
    expect(decides(server)).toEqual([]);
  });

  test("Back steps back, and Do not Build stays in reach at every step", async ({ page }) => {
    const server = await openTable(page, moment);
    const skip = page.getByRole("button", { name: "Do not Build" });
    await expect(skip).toBeVisible();
    await pick(page, "Oort Dome");
    await expect(skip).toBeVisible();
    await place(page, 1, 1).tap();
    await expect(preview(page)).toHaveCount(1);
    await expect(skip).toBeVisible();
    await bar(page).getByRole("button", { name: "Back" }).tap();
    await expect(preview(page)).toHaveCount(0);
    await expect(bar(page)).toContainText("Oort Dome: tap a place");
    await bar(page).getByRole("button", { name: "Back" }).tap();
    await expect(bar(page)).toHaveCount(0);
    // The prompt's button is drawn new: it waits before it takes a press.
    const armed = await skip.getAttribute("data-armed");
    expect(armed).toBeNull();
    await expect(skip).toHaveAttribute("data-armed", "");
    await expect(hand(page)).toBeVisible();
    await expect(hand(page).getByRole("button", { name: /^Oort Dome/ })).toBeFocused();
    await expect(places(page)).toHaveCount(0);
    await pick(page, "Oort Dome");
    await place(page, 1, 1).tap();
    expect(decides(server)).toEqual([]);
    await press(skip);
    await page.waitForTimeout(450);
    expect(decides(server)).toEqual([{ decision: decisionId(moment), option: "skip" }]);
  });

  test("the list stays as a fallback, and a drag while placing keeps your Base", async ({
    page,
  }) => {
    await openTable(page, moment);
    await pick(page, "J. Lagg Telescope");
    const touch = await Touch.on(page);
    const centre = await stageCentre(page);
    await touch.drag({ ...centre, id: 1 }, { x: centre.x - 160, y: centre.y });
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Your Base");
    await bar(page).getByRole("button", { name: "List…" }).tap();
    await expect(dialog(page).getByRole("heading", { level: 2 })).toHaveText("Build");
    await expect(
      dialog(page).getByRole("button", { name: "Build J. Lagg Telescope at -3,-3 upright, pay 0" }),
    ).toBeVisible();
  });

  test("the Module is read from the bar, and the stage returns to your Base on a pick", async ({
    page,
  }) => {
    await openTable(page, moment);
    await page.getByRole("tab", { name: /^Cy/ }).tap();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Cy’s Base");
    await pick(page, "Oort Dome");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Your Base");
    await bar(page).getByRole("button", { name: "Read Oort Dome" }).tap();
    await expect(dialog(page).getByRole("heading", { level: 2 })).toHaveText("Oort Dome");
    await expect(dialog(page).getByRole("button", { name: "Build this Module" })).toHaveCount(0);
  });
});

test.describe("the widest offer", () => {
  for (const [width, height] of [
    [390, 664],
    [390, 844],
    [360, 640],
  ] as const) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("every place is at least 44 px and can be reached by panning", async ({ page }) => {
        const wide = widest(moment);
        const server = await openTable(page, wide);
        await pick(page, "J. Lagg Telescope");
        const box = await stage(page).boundingBox();
        if (box === null) throw new Error("no stage");
        const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const boxes = () =>
          places(page).evaluateAll((all) =>
            all.map((one) => {
              const { x, y, width, height } = one.getBoundingClientRect();
              return { x, y, width, height };
            }),
          );
        const inside = (one: { x: number; y: number; width: number; height: number }) =>
          one.x >= box.x - 1 &&
          one.y >= box.y - 1 &&
          one.x + one.width <= box.x + box.width + 1 &&
          one.y + one.height <= box.y + box.height + 1;
        const all = await boxes();
        expect(all.length).toBeGreaterThan(30);
        for (const one of all) {
          expect(one.width).toBeGreaterThanOrEqual(44);
          expect(one.height).toBeGreaterThanOrEqual(44);
        }
        // Drag the nearest place not yet seen to the middle until every one was wholly in view.
        const reached = new Set<number>();
        const touch = await Touch.on(page);
        const most = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
        for (let round = 0; round < 16 && reached.size < all.length; round += 1) {
          const now = await boxes();
          for (const [at, one] of now.entries()) if (inside(one)) reached.add(at);
          const [next] = now
            .filter((_, at) => !reached.has(at))
            .map((one) => ({
              dx: centre.x - (one.x + one.width / 2),
              dy: centre.y - (one.y + one.height / 2),
            }))
            .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
          if (next === undefined) break;
          const by = {
            x: most(next.dx, box.width / 2 - 20),
            y: most(next.dy, box.height / 2 - 20),
          };
          await touch.drag({ ...centre, id: 1 }, { x: centre.x + by.x, y: centre.y + by.y });
        }
        expect(reached.size).toBe(all.length);
        await expect(page.getByRole("heading", { level: 2 })).toHaveText("Your Base");
        await page.waitForTimeout(450);
        expect(decides(server)).toEqual([]);
      });
    });
  }
});
