import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { player } from "../src/client/testing/view-fixture.ts";
import { DEVICES } from "./mobile/devices.ts";
import {
  TAP_MIN_PX,
  boxOf,
  dragTouch,
  firstReachablePoint,
  outsideWindow,
  partsOutOfReach,
  pinch,
  setSafeArea,
  showPane,
  showTable,
  tableView,
  tapAnswer,
  touchAndHold,
  update,
  waitForTwoFrames,
} from "./mobile/table.ts";
import { buildZoomHarness, openZoomHarness } from "./zoom-harness.ts";

test.beforeAll(async () => {
  test.setTimeout(60_000);
  await buildZoomHarness();
});

// The card with the most text: what is left of the window must still hold the rest.
const LONGEST = "Blood Moon";

async function openBySpace(page: Page, card: Locator): Promise<Locator> {
  await card.focus();
  await page.keyboard.press("Space");
  const view = page.getByRole("dialog", { name: "Depot" });
  await expect(view).toBeVisible();
  return view;
}

for (const device of DEVICES) {
  test.describe(device.name, () => {
    test.use(device.options);

    const openFromLog = async (page: Page): Promise<Locator> => {
      await openZoomHarness(page, "?panes");
      const link = page.getByRole("button", { name: LONGEST });
      if (device.options.hasTouch) await link.tap();
      else await link.click();
      const view = page.getByRole("dialog", { name: LONGEST });
      await expect(view).toBeVisible();
      return view;
    };

    const partsOf = async (view: Locator) => ({
      view: await boxOf(view),
      image: await boxOf(view.locator("img")),
      name: await boxOf(view.getByRole("heading")),
      close: await boxOf(view.getByRole("button", { name: "Close" })),
    });

    test("the whole card, its name and Close lie in the window", async ({ page }) => {
      const view = await openFromLog(page);
      const parts = await partsOf(view);
      expect(outsideWindow(page, parts)).toEqual([]);
      const { image, close } = parts;
      expect((image.bottom - image.top) / (image.right - image.left)).toBeCloseTo(2, 1);
      // The lowest phone has no room for more, and a tap shows the card at full width.
      const readable = Math.min(150, device.options.viewport.height * 0.44);
      expect(image.right - image.left, "large enough to read").toBeGreaterThanOrEqual(readable);
      expect(close.bottom - close.top).toBeGreaterThanOrEqual(TAP_MIN_PX);
      expect(close.right - close.left).toBeGreaterThanOrEqual(TAP_MIN_PX);
    });

    test("all of the text can be read beside the card", async ({ page }) => {
      const view = await openFromLog(page);
      const last = view.locator("p").last();
      await last.evaluate((text) => {
        text.scrollIntoView({ block: "end" });
      });
      // The scrolled text ends on a part of a pixel.
      await expect(last).toBeInViewport({ ratio: 0.95 });
      const close = await boxOf(view.getByRole("button", { name: "Close" }));
      expect((await boxOf(last)).bottom).toBeLessThanOrEqual(close.top);
    });

    test("no pane clips, scales or moves the view of its card", async ({ page }) => {
      await openZoomHarness(page, "?panes");
      const cards = page.getByRole("button", { name: "Depot" });
      const free = await boxOf(await openBySpace(page, cards.first()));
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const held = await openBySpace(page, page.locator("#pane").getByRole("button"));
      expect(await boxOf(held)).toEqual(free);
      expect(await held.evaluate((view) => view.parentElement === document.body)).toBe(true);
    });

    test("the view is drawn over Help", async ({ page }) => {
      await openZoomHarness(page, "?panes");
      // Help is moved under the view: where it lies depends on the window.
      await page.getByRole("button", { name: "Help" }).evaluate((help) => {
        help.style.inset = "50% auto auto 50%";
      });
      await openBySpace(page, page.locator("#pane").getByRole("button"));
      const covered = await page.getByRole("button", { name: "Help" }).evaluate((help) => {
        const { left, top } = help.getBoundingClientRect();
        return document.elementFromPoint(left + 4, top + 4)?.closest('[role="dialog"]') !== null;
      });
      expect(covered).toBe(true);
    });

    const press = async (page: Page, card: Locator) => {
      await card.waitFor();
      // Its middle, unless that is scrolled out of view in a low window.
      const { x, y } = (await firstReachablePoint(card)) ?? { x: -1, y: -1 };
      if (device.options.hasTouch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
    };

    const expectOpensAndCloses = async (page: Page, card: Locator, name: string) => {
      await press(page, card);
      const view = page.getByRole("dialog", { name, exact: true });
      const close = view.getByRole("button", { name: "Close" });
      await expect(close).toBeInViewport({ ratio: 1 });
      await press(page, close);
      await expect(view).toHaveCount(0);
    };

    // A mouse reads these cards by resting on them, as it does the hand.
    const expectCardOpens = async (page: Page, card: Locator, name: string) => {
      if (device.options.hasTouch) {
        await expectOpensAndCloses(page, card, name);
        return;
      }
      await card.hover();
      const view = page.getByRole("dialog", { name, exact: true });
      await expect(view).toBeVisible();
      await page.mouse.move(0, 0);
      await expect(view).toHaveCount(0);
    };

    test("a press opens the Station and a Module of a Base; a drag pans it", async ({ page }) => {
      await openZoomHarness(page, "?base");
      const grid = page.getByTestId("base-viewport");
      const module = grid.getByRole("img", { name: "Depot" });
      await expectOpensAndCloses(page, module, "Depot");
      await expectOpensAndCloses(
        page,
        grid.getByRole("img", { name: "Terran Outpost" }),
        "Terran Outpost",
      );
      await expect(grid).toHaveAttribute("data-fitted", "true");

      const before = await boxOf(module);
      const from = { x: (before.left + before.right) / 2, y: (before.top + before.bottom) / 2 };
      const to = { x: from.x - 40, y: from.y + 24 };
      if (device.options.hasTouch) await dragTouch(page, from, to);
      else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 8 });
        await page.mouse.up();
      }
      await expect.poll(async () => (await boxOf(module)).left - before.left).toBeCloseTo(-40, 0);
      expect((await boxOf(module)).top - before.top).toBeCloseTo(24, 0);
      await waitForTwoFrames(page);
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("the controls of a Base are large enough to press, and Fit restores it", async ({
      page,
    }) => {
      await openZoomHarness(page, "?base");
      const grid = page.getByTestId("base-viewport");
      const fitted = await grid.getAttribute("data-scale");
      for (const name of ["Zoom in", "Zoom out", "Fit Base"]) {
        const { left, top, right, bottom } = await boxOf(page.getByRole("button", { name }));
        expect(Math.min(right - left, bottom - top), name).toBeGreaterThanOrEqual(TAP_MIN_PX);
      }
      await press(page, page.getByRole("button", { name: "Zoom in" }));
      await expect(grid).not.toHaveAttribute("data-scale", String(fitted));
      await press(page, page.getByRole("button", { name: "Fit Base" }));
      await expect(grid).toHaveAttribute("data-scale", String(fitted));
    });

    test("a card of a seen hand and a revealed Influence open", async ({ page }) => {
      await openZoomHarness(page, "?cards");
      const hand = page.getByRole("dialog", { name: "Bea's hand" });
      await expectCardOpens(page, hand.getByRole("button", { name: "Depot" }), "Depot");
      await press(page, hand.getByRole("button", { name: "Close" }));
      await expect(hand).toHaveCount(0);
      const influence = page.getByRole("button", { name: "Quarantine" });
      await influence.scrollIntoViewIfNeeded();
      await expectCardOpens(page, influence, "Quarantine");
    });

    if (!device.options.hasTouch) return;

    test("a pinch on a Base changes its scale, opens nothing, and Fit restores it", async ({
      page,
    }) => {
      await openZoomHarness(page, "?base");
      const grid = page.getByTestId("base-viewport");
      const scale = async () => Number(await grid.getAttribute("data-scale"));
      const fitted = await scale();
      const module = grid.getByRole("img", { name: "Depot" });
      const { left, top, right, bottom } = await boxOf(module);
      const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
      await pinch(page, middle, 60, 120);
      await expect.poll(scale).toBeCloseTo(fitted * 2, 1);
      const grown = await boxOf(module);
      expect((grown.left + grown.right) / 2, "it stays between the fingers").toBeCloseTo(
        middle.x,
        0,
      );
      expect((grown.top + grown.bottom) / 2).toBeCloseTo(middle.y, 0);
      await waitForTwoFrames(page);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(await page.evaluate(() => window.visualViewport?.scale), "not the page").toBe(1);
      await press(page, page.getByRole("button", { name: "Fit Base" }));
      await expect.poll(scale).toBe(fitted);
    });

    test("the notch and the home bar cover nothing of the view", async ({ page }) => {
      await setSafeArea(page, { left: 47, top: 47, right: 13, bottom: 34 });
      const { view, close } = await partsOf(await openFromLog(page));
      const { width, height } = device.options.viewport;
      expect(view.left).toBeGreaterThanOrEqual(47);
      expect(view.top).toBeGreaterThanOrEqual(47);
      expect(view.right).toBeLessThanOrEqual(width - 13);
      expect(close.bottom).toBeLessThanOrEqual(height - 34);
    });

    test("a tap on the card shows it at full width, and another tap the whole of it", async ({
      page,
    }) => {
      const view = await openFromLog(page);
      const whole = await partsOf(view);
      const image = view.locator("img");
      await image.tap();
      const large = await boxOf(image);
      expect(large.right - large.left).toBeGreaterThan(
        (whole.image.right - whole.image.left) * 1.1,
      );
      expect(large.left).toBeGreaterThanOrEqual(0);
      expect(large.right).toBeLessThanOrEqual(device.options.viewport.width);
      const close = view.getByRole("button", { name: "Close" });
      expect(outsideWindow(page, { view: await boxOf(view), close: await boxOf(close) })).toEqual(
        [],
      );
      const { bottom } = await boxOf(view);
      const reached = await image.evaluate((img, edge) => {
        img.scrollIntoView({ block: "end" });
        return img.getBoundingClientRect().bottom <= edge;
      }, bottom);
      expect(reached, "it scrolls to its lower edge").toBe(true);
      await image.tap();
      expect(await boxOf(image)).toEqual(whole.image);
    });
  });
}

// The longest that the engine names an option of a card, for Supply, the hand and a Base, and a
// short one, which has room beside Close.
const LABELS = {
  resell: "Resell Depot",
  draft: "Draft Underground Headquarters, pay 12",
  steal_module: "Steal Underground Headquarters at -1,-1 from Player 6",
};

for (const device of DEVICES.filter(({ class: of }) => of !== "wide")) {
  test.describe(`a card that answers, at full width at ${device.name}`, () => {
    test.use(device.options);

    test("is larger than before beside the longest label, and whole again after", async ({
      page,
    }) => {
      const { socket } = await showTable(page, tableView(2));
      await showPane(page, "Supply");
      const cards = page.getByRole("region", { name: "Supply" }).locator("[data-card]");
      for (const [i, [kind, label]] of Object.entries(LABELS).entries()) {
        const options = [{ id: "s0", label, card: "s0" }];
        // As a Draft: the length of the label is what is measured.
        const pending = { id: kind, seat: 0, kind: "draft", options };
        update(socket, i + 2, tableView(2, { pending }));
        await expect(cards.first()).toHaveAccessibleName(label);
        await cards.first().tap();
        const view = page.getByRole("dialog", { name: "Depot", exact: true });
        const image = view.locator("img");
        const whole = await boxOf(image);
        const width = whole.right - whole.left;
        const buttons = () => ({
          send: view.getByRole("button", { name: label }),
          close: view.getByRole("button", { name: "Close" }),
        });

        /** The card stops answering and answers again: Close stays where the finger goes. */
        const expectCloseStays = async (at: string) => {
          const before = await boxOf(buttons().close);
          update(socket, i + 2, tableView(2, { pending: null }));
          await expect(buttons().send).toHaveCount(0);
          expect.soft(await boxOf(buttons().close), `${kind}, ${at}: gone`).toEqual(before);
          update(socket, i + 2, tableView(2, { pending }));
          await expect(buttons().send).toBeVisible();
          expect.soft(await boxOf(buttons().close), `${kind}, ${at}: back`).toEqual(before);
        };
        await expectCloseStays("whole");

        await image.tap();
        await expectCloseStays("at full width");
        const large = await boxOf(image);
        // On a tall phone the whole card can be as wide as the view already.
        const room = await view.evaluate((element) => {
          const { paddingLeft, paddingRight } = getComputedStyle(element);
          return (
            element.clientWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight)
          );
        });
        const least = Math.min(width * 1.05, room - 1);
        expect.soft(large.right - large.left, kind).toBeGreaterThan(least);
        const frame = await boxOf(
          view
            .locator("div")
            .filter({ has: page.locator("img") })
            .last(),
        );
        expect.soft(frame.bottom - frame.top, "what is seen of it").toBeGreaterThan(150);
        for (const [name, button] of Object.entries(buttons())) {
          const box = await boxOf(button);
          expect.soft(outsideWindow(page, { [name]: box }), kind).toEqual([]);
          expect.soft(box.bottom - box.top, name).toBeGreaterThanOrEqual(TAP_MIN_PX);
          expect.soft(box.right - box.left, name).toBeGreaterThanOrEqual(TAP_MIN_PX);
          expect.soft(await partsOutOfReach(button, 3), name).toEqual([]);
        }

        await image.tap();
        expect.soft(await boxOf(image), kind).toEqual(whole);
        await buttons().close.tap();
        await expect(view).toHaveCount(0);
      }
    });
  });
}

const LABEL = "Discard Depot";

for (const device of DEVICES.filter(({ name }) => ["390x844", "768x1024"].includes(name))) {
  test.describe(`a touch on the table at ${device.name}`, () => {
    test.use(device.options);

    const view = (page: Page) => page.getByRole("dialog", { name: "Depot" });

    const showHand = async (page: Page, asked: boolean) => {
      const pending = {
        id: "d5",
        seat: 0,
        kind: "discard",
        options: ["h0", "h1", "h2"].map((card) => ({ id: card, label: LABEL, card })),
      };
      const { sent } = await showTable(page, tableView(2, asked ? { pending } : {}));
      const cards = page.getByRole("region", { name: "Your hand" }).getByRole("button");
      const point = await firstReachablePoint(cards);
      if (point === null) throw new Error("no card of the hand can be reached");
      const decided = () => sent.filter(({ type }) => type === "game.decide");
      return { point, decided };
    };

    test("a tap opens a card of the hand, and Close or a tap outside closes it", async ({
      page,
    }) => {
      const { point } = await showHand(page, false);
      await page.touchscreen.tap(point.x, point.y);
      await expect(view(page).getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
      await view(page).getByRole("button", { name: "Close" }).tap();
      await expect(view(page)).toHaveCount(0);
      await page.touchscreen.tap(point.x, point.y);
      await expect(view(page)).toBeVisible();
      await page.touchscreen.tap(4, 4);
      await expect(view(page)).toHaveCount(0);
    });

    test("a tap on a card that answers sends nothing; the button sends it once", async ({
      page,
    }) => {
      const { point, decided } = await showHand(page, true);
      await page.touchscreen.tap(point.x, point.y);
      const send = view(page).getByRole("button", { name: LABEL });
      const box = await boxOf(send);
      expect(outsideWindow(page, { send: box })).toEqual([]);
      expect(box.bottom - box.top).toBeGreaterThanOrEqual(TAP_MIN_PX);
      expect(decided()).toEqual([]);
      await tapAnswer(page, LABEL);
      await expect.poll(decided).toHaveLength(1);
    });

    test("a double tap opens the view and sends nothing, also when it ends on the button", async ({
      page,
    }) => {
      const { point, decided } = await showHand(page, true);
      await page.touchscreen.tap(point.x, point.y);
      const { left, top, right, bottom } = await boxOf(
        view(page).getByRole("button", { name: LABEL }),
      );
      await view(page).getByRole("button", { name: "Close" }).tap();
      await expect(view(page)).toHaveCount(0);

      await page.touchscreen.tap(point.x, point.y);
      await page.touchscreen.tap((left + right) / 2, (top + bottom) / 2);
      await waitForTwoFrames(page);
      await expect(view(page).getByRole("button", { name: LABEL })).toBeVisible();
      expect(decided()).toEqual([]);
    });

    test("a held card that answers stays open and sends nothing when the finger lifts", async ({
      page,
    }) => {
      const { point, decided } = await showHand(page, true);
      const lift = await touchAndHold(page, point);
      await expect(view(page)).toBeVisible();
      await lift();
      await waitForTwoFrames(page);
      await expect(view(page).getByRole("button", { name: LABEL })).toBeVisible();
      expect(decided()).toEqual([]);
    });

    test("a mouse click on the same card sends at once", async ({ page }) => {
      const { point, decided } = await showHand(page, true);
      await page.mouse.click(point.x, point.y);
      await expect.poll(decided).toHaveLength(1);
      await expect(view(page)).toHaveCount(0);
    });

    test("a touch that scrolls the Discard pile opens no card, and a tap there does", async ({
      page,
    }) => {
      const discard = Array.from({ length: 60 }, (_, i) => ({
        instance: `x${String(i)}`,
        cardId: "mod-depot",
      }));
      await showTable(page, tableView(2, { discard, discardCount: discard.length }));
      await showPane(page, "Supply");
      await page.getByRole("button", { name: "View Discard pile" }).dispatchEvent("click");
      const pile = page.getByRole("dialog", { name: "Discard pile" });
      const { left, right } = await boxOf(pile);
      const { height } = device.options.viewport;
      const from = { x: (left + right) / 2, y: height * 0.7 };
      // The way into the table left a mouse here, which would hover over a card.
      await page.mouse.move(0, 0);
      await dragTouch(page, from, { x: from.x, y: height * 0.3 });
      // It glides on after the finger lifts, and a tap then only stops it.
      let last = 0;
      await expect
        .poll(async () => {
          const before = last;
          last = await pile.evaluate((dialog) =>
            Math.max(...[...dialog.children].map((part) => part.scrollTop)),
          );
          return last > 100 && last === before;
        })
        .toBe(true);
      await expect(view(page)).toHaveCount(0);
      const card = await firstReachablePoint(pile.getByRole("button", { name: "Depot" }));
      if (card === null) throw new Error("no card of the pile can be reached");
      await page.touchscreen.tap(card.x, card.y);
      await expect(view(page)).toBeVisible();
      await page.touchscreen.tap(4, 4);
      await expect(view(page)).toHaveCount(0);
      await expect(pile).toBeVisible();
    });
  });
}

for (const device of DEVICES.filter(({ name }) => ["768x1024", "1280x800"].includes(name))) {
  test.describe(`a Base on the table at ${device.name}`, () => {
    test.use(device.options);

    const STEAL = "Steal Depot at 1,0 from Player 2";

    /** Two seats with a Module each; Bea's answers the decision. */
    const showBases = async (page: Page, asked: boolean) => {
      const players = ["Ann", "Bea"].map((name, seat) => {
        const { base } = player(seat);
        const module = {
          instance: `m${String(seat)}`,
          cardId: "mod-depot",
          x: 1,
          y: 0,
          q: 0 as const,
        };
        return player(seat, { name, base: { ...base, modules: [module] } });
      });
      const options = [{ id: "m1", label: STEAL, card: "m1", target: 1 }];
      const pending = asked ? { id: "d11", seat: 0, kind: "steal_module", options } : null;
      const { sent } = await showTable(page, tableView(2, { players, pending }));
      const base = page.getByRole("region", { name: "Base", exact: true });
      await base.scrollIntoViewIfNeeded();
      return { base, decided: () => sent.filter(({ type }) => type === "game.decide") };
    };

    const press = async (page: Page, card: Locator) => {
      const point = await firstReachablePoint(card);
      if (point === null) throw new Error("the card cannot be reached");
      if (device.options.hasTouch) await page.touchscreen.tap(point.x, point.y);
      else await page.mouse.click(point.x, point.y);
    };

    test("a press opens a Module of your Base and of an opponent's", async ({ page }) => {
      const { base, decided } = await showBases(page, false);
      const view = page.getByRole("dialog", { name: "Depot" });
      await press(page, base.getByRole("img", { name: "Depot" }));
      await press(page, view.getByRole("button", { name: "Close" }));
      await expect(view).toHaveCount(0);
      await press(page, page.getByRole("button", { name: "View Bea's Base" }));
      await expect(base.getByRole("heading", { name: "Bea's Base" })).toBeVisible();
      await press(page, base.getByRole("img", { name: "Depot" }));
      await expect(view).toBeVisible();
      expect(decided()).toEqual([]);
    });

    test("a Steal Module option is sent from the view by touch, from the card by mouse", async ({
      page,
    }) => {
      const { base, decided } = await showBases(page, true);
      await press(page, base.getByRole("button", { name: STEAL }));
      const view = page.getByRole("dialog", { name: "Depot" });
      if (device.options.hasTouch) {
        await expect(view).toBeVisible();
        expect(decided()).toEqual([]);
        await tapAnswer(page, STEAL);
      }
      await expect.poll(decided).toHaveLength(1);
      expect(decided()[0].option).toBe("m1");
      await expect(view).toHaveCount(0);
    });
  });
}
