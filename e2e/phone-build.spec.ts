import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { buildSelection, type Option } from "../src/client/table/build/selection.ts";
import {
  building,
  openHeld,
  threeOrbs,
  widest,
  type FakeServer,
  type Moment,
} from "./phone/games.ts";
import { PHONES, SIDES, Touch, clock, stageCentre, tapOutside } from "./phone/touch.ts";

// Row P4 of docs/working/mobile-take2/plan.md: Build on the stage. Pick a Module in the hand,
// see its places outlined on your Base, tap one to see the Module there, turn it, confirm. In the
// Build bar only Confirm Build sends; Do not Build is in the prompt and in the sheet of options.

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

/** Taps a button once its wait is over. */
async function press(button: Locator) {
  await expect(button).toBeVisible();
  await clock.wait(button.page(), 700);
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
    await openHeld(page, moment);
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
    const server = await openHeld(page, moment);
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
    await clock.wait(page, 450);
    expect(decides(server)).toEqual([
      { decision: decisionId(moment), option: expected.option?.id },
    ]);
  });

  test("a tap on a place or on the preview sends nothing; the preview turns", async ({ page }) => {
    const server = await openHeld(page, moment);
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
    await clock.wait(page, 450);
    expect(decides(server)).toEqual([]);
  });

  test("Back steps back to the prompt, and every step has the sheet with Do not Build", async ({
    page,
  }) => {
    const server = await openHeld(page, moment);
    const skip = page.getByRole("button", { name: "Do not Build" });
    const other = bar(page).getByRole("button", { name: "List…" });
    const viaSheet = async () => {
      await expect(skip).toHaveCount(0);
      await other.tap();
      await expect(dialog(page).locator("[data-commit]").first()).toHaveText("Do not Build");
      await dialog(page).getByRole("button", { name: "Close" }).tap();
      await expect(dialog(page)).toHaveCount(0);
    };
    await expect(skip).toBeVisible();
    await pick(page, "Oort Dome");
    await viaSheet();
    await place(page, 1, 1).tap();
    await expect(preview(page)).toHaveCount(1);
    await viaSheet();
    await press(bar(page).getByRole("button", { name: "Back" }));
    await expect(preview(page)).toHaveCount(0);
    await expect(bar(page)).toContainText("Oort Dome: tap a place");
    await press(bar(page).getByRole("button", { name: "Back" }));
    await expect(bar(page)).toHaveCount(0);
    // The prompt's button is drawn new: it waits before it takes a press.
    await clock.wait(page, 390);
    expect(await skip.getAttribute("data-armed")).toBeNull();
    await clock.wait(page, 10);
    await expect(skip).toHaveAttribute("data-armed", "");
    await expect(hand(page).getByRole("button", { name: /^Oort Dome/ })).toBeFocused();
    await expect(places(page)).toHaveCount(0);
    await pick(page, "Oort Dome");
    await place(page, 1, 1).tap();
    expect(decides(server)).toEqual([]);
    await other.tap();
    await press(dialog(page).getByRole("button", { name: "Do not Build" }));
    await clock.wait(page, 450);
    expect(decides(server)).toEqual([{ decision: decisionId(moment), option: "skip" }]);
  });

  test("on another player's Base the bar says to return, and Confirm sends nothing", async ({
    page,
  }) => {
    const server = await openHeld(page, moment);
    await pick(page, "Oort Dome");
    await place(page, 1, 1).tap();
    await page.getByRole("tab", { name: /^Cy/ }).tap();
    await expect(bar(page)).toContainText("Oort Dome: return to your Base");
    const confirm = bar(page).getByRole("button", { name: "Confirm Build" });
    await expect(confirm).toBeDisabled();
    await clock.wait(page, 450);
    await confirm.tap({ force: true });
    expect(decides(server)).toEqual([]);
    await page.getByRole("button", { name: "Your Base" }).tap();
    await expect(bar(page)).toContainText("Oort Dome here?");
    await press(confirm);
    await clock.wait(page, 100);
    expect(decides(server)).toHaveLength(1);
  });

  test("R on a keyboard turns the Module in view, and not one that nobody sees", async ({
    page,
  }) => {
    await openHeld(page, moment);
    await pick(page, "Bacon Printer");
    await place(page, -3, -2).tap();
    await expect(bar(page)).toContainText("turn 1 of 3");
    await page.keyboard.press("r");
    await expect(bar(page)).toContainText("turn 2 of 3");
    await page.getByRole("tab", { name: /^Cy/ }).tap();
    await expect(bar(page)).toContainText("return to your Base");
    await page.keyboard.press("r");
    await page.getByRole("button", { name: "Your Base" }).tap();
    await expect(bar(page)).toContainText("Bacon Printer here?");
    await expect(bar(page)).toContainText("turn 2 of 3");
  });

  test("the list stays as a fallback, and a drag while placing keeps your Base", async ({
    page,
  }) => {
    await openHeld(page, moment);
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
    await openHeld(page, moment);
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
  for (const [width, height] of PHONES) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("every place is at least 44 px and can be reached by panning", async ({ page }) => {
        const wide = widest(moment);
        const server = await openHeld(page, wide);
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
          await touch.drag({ ...centre, id: 1 }, { x: centre.x + by.x, y: centre.y + by.y }, true);
          await touch.letGo();
        }
        expect(reached.size).toBe(all.length);
        await expect(page.getByRole("heading", { level: 2 })).toHaveText("Your Base");
        await clock.wait(page, 450);
        expect(decides(server)).toEqual([]);
      });
    });
  }
});

test.describe("how many places there are", () => {
  for (const [width, height] of [PHONES[0], ...SIDES]) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("says to drag the Base only while a place is out of view", async ({ page }) => {
        const server = await openHeld(page, moment);
        const touch = await Touch.on(page);
        const { pending } = moment.view;
        if (pending === null || !("options" in pending)) throw new Error("no Build");
        // The six places nearest to the Station too: enlarged to 44 px they may still fit.
        type Option = (typeof pending.options)[number];
        const reach = (one: Option) => Math.hypot(Number(one.x), Number(one.y));
        const near = pending.options.slice(1).sort((one, other) => reach(one) - reach(other));
        const card = near[0].card;
        const six = near.slice(0, 6).map((option) => ({ ...option, card }));
        for (const [at, options] of [pending.options, [pending.options[0], ...six]].entries()) {
          const view = {
            ...moment.view,
            pending: { ...pending, id: `wide-${String(at)}`, options },
          };
          server.update({ ...moment, view });
          await hand(page).locator("[data-pick] button").first().tap();
          await dialog(page).getByRole("button", { name: "Build this Module" }).tap();
          await expect(bar(page)).toBeVisible();
          const box = await stage(page).boundingBox();
          if (box === null) throw new Error("no stage");
          const agree = async () => {
            const out = await stage(page).evaluate((canvas) => {
              const room = canvas.getBoundingClientRect();
              return [...canvas.querySelectorAll("[data-offer-cell]")].filter((one) => {
                const box = one.getBoundingClientRect();
                return (
                  box.left < room.left - 1 ||
                  box.top < room.top - 1 ||
                  box.right > room.right + 1 ||
                  box.bottom > room.bottom + 1
                );
              }).length;
            });
            const says = await bar(page).getByRole("status").innerText();
            expect(says.includes("drag the Base"), `${says}; ${String(out)} out of view`).toBe(
              out > 0,
            );
            // The words come and go while a finger drags: the stage must not move with them.
            expect(await stage(page).boundingBox()).toEqual(box);
          };
          await agree();
          const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          for (const [x, y] of [
            [0, 30],
            [40, -60],
          ]) {
            await touch.drag({ ...centre, id: 1 }, { x: centre.x + x, y: centre.y + y }, true);
            await touch.letGo();
            await agree();
          }
          await clock.wait(page, 700);
          await bar(page).getByRole("button", { name: "Back" }).tap();
        }
      });
    });
  }
});

test.describe("the Build bar's buttons", () => {
  for (const [width, height] of PHONES) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("a double tap on Build this Module sends nothing", async ({ page }) => {
        const server = await openHeld(page, moment);
        for (const wait of [450, 700]) {
          await hand(page)
            .getByRole("button", { name: /^Oort Dome/ })
            .tap();
          const build = dialog(page).getByRole("button", { name: "Build this Module" });
          const box = await build.boundingBox();
          if (box === null) throw new Error("no button");
          await page.touchscreen.tap(box.x + 4, box.y + 4);
          await clock.wait(page, wait);
          await page.touchscreen.tap(box.x + 4, box.y + 4);
          await clock.wait(page, 450);
          expect(decides(server)).toEqual([]);
          const close = dialog(page).getByRole("button", { name: "Close" });
          if ((await close.count()) > 0) await close.tap();
          // The Module is still being placed: the second tap did not step back.
          await expect(bar(page)).toBeVisible();
          await clock.wait(page, 700);
          await press(bar(page).getByRole("button", { name: "Back" }));
        }
      });

      test("a second tap on List… sends nothing; one press after the wait sends", async ({
        page,
      }) => {
        const server = await openHeld(page, moment);
        await pick(page, "Oort Dome");
        const other = bar(page).getByRole("button", { name: "List…" });
        const box = await other.boundingBox();
        if (box === null) throw new Error("no button");
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        for (const wait of [450, 650]) {
          await page.touchscreen.tap(x, y);
          await clock.wait(page, wait);
          await page.touchscreen.tap(x, y);
          await clock.wait(page, 100);
          expect(decides(server)).toEqual([]);
          await dialog(page).getByRole("button", { name: "Close" }).tap();
        }
        await other.tap();
        await clock.wait(page, 700);
        await press(dialog(page).getByRole("button", { name: "Do not Build" }));
        await clock.wait(page, 100);
        expect(decides(server)).toEqual([{ decision: decisionId(moment), option: "skip" }]);
      });

      test("nothing lies within 16 px of Confirm, a tap that just misses it sends nothing, and three Orbs fit", async ({
        page,
      }) => {
        const server = await openHeld(page, threeOrbs(moment));
        await pick(page, "Oort Dome");
        await place(page, 1, 1).tap();
        const confirm = await bar(page)
          .getByRole("button", { name: "Confirm Build" })
          .boundingBox();
        if (confirm === null) throw new Error("no Confirm");
        for (const button of await page.getByRole("button").all()) {
          if ((await button.textContent()) === "Confirm Build") continue;
          const one = await button.boundingBox();
          if (one === null) continue;
          const dx = Math.max(one.x - confirm.x - confirm.width, confirm.x - one.x - one.width, 0);
          const dy = Math.max(
            one.y - confirm.y - confirm.height,
            confirm.y - one.y - one.height,
            0,
          );
          expect(Math.hypot(dx, dy), (await button.textContent()) ?? "").toBeGreaterThanOrEqual(16);
        }
        await clock.wait(page, 700);
        await expect(bar(page).getByRole("button", { name: "Confirm Build" })).toHaveAttribute(
          "data-armed",
          "",
        );
        for (const side of ["left", "above", "below", "right"] as const) {
          await tapOutside(page, bar(page).getByRole("button", { name: "Confirm Build" }), side);
        }
        await clock.wait(page, 100);
        expect(decides(server)).toEqual([]);
        const cut = await bar(page).evaluate((element) => {
          const edge = element.getBoundingClientRect();
          return [...element.querySelectorAll("*")].flatMap((one) => {
            const { right, bottom, top } = one.getBoundingClientRect();
            const card = one.closest("[aria-label^=Read]") !== null;
            const out = right > edge.right + 0.5 || bottom > edge.bottom + 0.5 || top < edge.top;
            return out && !card ? [one.textContent] : [];
          });
        });
        expect(cut).toEqual([]);
      });
    });
  }
});

for (const [width, height] of PHONES) {
  test.describe(`a long name at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("before a place is chosen the bar says whole to return to your Base", async ({ page }) => {
      const { view, events } = moment;
      const dome = view.hand.find(({ cardId }) => cardId === "mod-oort-dome");
      const hand = view.hand.map((card) =>
        card === dome ? { ...card, cardId: "mod-underground-headquarters" } : card,
      );
      await openHeld(page, { view: { ...view, hand }, events });
      await pick(page, "Underground Headquarters");
      const says = bar(page).getByRole("status").locator("strong");
      /** The words after the name are inside the line, which nothing beside them covers or cuts. */
      const whole = () =>
        says.evaluate((line) => {
          const [name, what] = [...line.children].map((part) => part.getBoundingClientRect());
          const own = line.lastElementChild as HTMLElement;
          const room = (line.parentElement as HTMLElement).getBoundingClientRect();
          return (
            own.scrollWidth <= own.clientWidth &&
            name.width > 40 &&
            what.left >= name.right - 0.5 &&
            what.right <= room.right + 0.5 &&
            what.right <= window.innerWidth
          );
        });
      await expect(says).toHaveText("Underground Headquarters: tap a place");
      expect(await whole()).toBe(true);
      await page.getByRole("tab", { name: /^Cy/ }).tap();
      await expect(places(page)).toHaveCount(0);
      await expect(says).toHaveText("Underground Headquarters: return to your Base");
      expect(await whole()).toBe(true);
    });
  });
}
