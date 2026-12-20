import type { Locator, Page } from "@playwright/test";
import type { GameView } from "../src/protocol/messages.ts";
import { buildView } from "../src/client/testing/build-fixture.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import {
  TAP_MIN_PX,
  type VisibleRegion,
  boxOf,
  rulesAsTallAsVh,
  touchAndHold,
  outsideWindow,
  overlaps,
  firstReachablePoint,
  visibleRegions,
  waitForTwoFrames,
  setSafeArea,
  showLobby,
  showPane,
  showTable,
  controlsTooSmallToPress,
  tableView,
  tapAnswer,
  update,
} from "./mobile/table.ts";

// F1 to F12 are the findings of docs/working/mobile/plan.md, and the cells its verification matrix.

type Pending = NonNullable<GameView["pending"]>;

/** Two seats with a Module each, a Discard pile, and the log that `showTable` writes. */
function cardsEverywhere(): GameView {
  const state = tableView(2, {
    discard: [{ instance: "x", cardId: "mod-depot" }],
    discardCount: 1,
  });
  return {
    ...state,
    players: state.players.map((each) => ({
      ...each,
      base: {
        ...each.base,
        modules: [{ instance: `m${String(each.seat)}`, cardId: "mod-depot", x: 1, y: 0, q: 0 }],
      },
    })),
  };
}

/**
 * Each kind that is answered on the table, the pane it brings into view on a phone and a
 * control that answers it. `mobile-screens.spec.ts` holds the kinds asked in a dialog.
 */
const KINDS = (
  [
    ["draft", "Supply", { label: "Draft Depot", card: "s0" }],
    ["discard", null, { label: "Discard Depot", card: "h0" }],
    ["agent", null, { label: "Go on to the Main Action" }],
    ["target", "Players", { label: "Rob Player 2", target: 1 }],
    ["exchange_station", "Players", { label: "Exchange with Player 2", target: 1 }],
    ["flip", "Players", { label: "Flip Player 2's Station", seats: [1] }],
    ["steal_module", "Base", { label: "Steal Depot from Player 2", card: "m1", target: 1 }],
  ] as const
).map(([kind, pane, option]) => ({
  pane,
  control: option.label,
  // A finger reads the card first, and answers with the button of its view.
  onACard: "card" in option,
  pending: { id: kind, seat: 0, kind, options: [{ id: "it", ...option }] } as Pending,
}));

async function reachableHandCardPoint(page: Page) {
  // Two seats, because at 844x390 with four no hand card can be reached.
  await showTable(page, tableView(2));
  const point = await firstReachablePoint(
    page.getByRole("region", { name: "Your hand" }).getByRole("button"),
  );
  if (point === null) throw new Error("no card of the hand can be reached");
  return point;
}

const NO_FAULTS = { missing: [], cut: [], overlaps: [] };

function faultsOf(found: Record<string, VisibleRegion>) {
  const names = Object.keys(found);
  return {
    missing: ["Your decision", "Your hand"].filter((name) => !names.includes(name)),
    cut: names.filter((name) => found[name].cut),
    overlaps: overlaps(found),
  };
}

function zoomView(page: Page) {
  return page.getByRole("dialog", { name: "Depot" });
}

for (const device of DEVICES) {
  test.describe(device.name, () => {
    test.use(device.options);
    const touch = device.options.hasTouch;

    // The findings that only measure share one table: a load costs more than they do.
    // Every one is checked and reported.
    test("F1 to F4, F10 to F12: what a table with four seats shows, and F1 with six", async ({
      page,
    }) => {
      const { socket } = await showTable(page, tableView(4));
      const found = await visibleRegions(page);
      await test.step("F1: each region is in the window and covers no other", async () => {
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        expect
          .soft(wide, "nothing scrolls sideways")
          .toBeLessThanOrEqual(device.options.viewport.width);
        expect.soft(faultsOf(found)).toEqual(NO_FAULTS);
      });

      await test.step("F3: the decision bar shows what is asked and all three buttons", async () => {
        const bar = page.getByRole("region", { name: "Your decision" });
        const whole = { ratio: 1, timeout: 500 };
        await expect.soft(bar.getByRole("button")).toHaveCount(3);
        await expect.soft(bar.getByText("You decide:")).toBeInViewport(whole);
        for (const button of await bar.getByRole("button").all()) {
          await expect.soft(button).toBeInViewport(whole);
        }
      });

      await test.step("F4: the hand is in the window, its cards apart and nothing over it", async () => {
        const lefts = await page
          .getByRole("region", { name: "Your hand" })
          .getByRole("button")
          .evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().left));
        expect.soft(lefts).toHaveLength(3);
        expect.soft(found["Your hand"]).toMatchObject({ cut: false });
        expect.soft(overlaps(found).filter((pair) => pair.includes("Your hand"))).toEqual([]);
        expect.soft(Math.min(lefts[1] - lefts[0], lefts[2] - lefts[1])).toBeGreaterThanOrEqual(24);
      });

      await test.step("F12: the table is as tall as what can be seen", async () => {
        expect.soft(await rulesAsTallAsVh(page)).toEqual([]);
        const shell = await boxOf(page.locator(".shell"));
        expect.soft(shell).toMatchObject({ top: 0, bottom: device.options.viewport.height });
        const tall = await page.evaluate(() => document.documentElement.scrollHeight);
        expect.soft(tall, "the page does not scroll").toBe(device.options.viewport.height);
      });

      if (touch)
        await test.step("F10: a touch on the table neither zooms nor reloads the page", async () => {
          await expect.soft(page.locator(".shell")).toHaveCSS("touch-action", "manipulation");
          await expect.soft(page.locator("html")).toHaveCSS("overscroll-behavior-y", "none");
        });

      await test.step("F1 six seats: each region is in the window and covers no other", async () => {
        update(socket, 2, tableView(6));
        // Attached and not visible: on a phone it is in Players, which is out of view.
        await expect(page.locator('section[data-seat="5"]')).toBeAttached();
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        expect.soft(wide).toBeLessThanOrEqual(device.options.viewport.width);
        expect.soft(faultsOf(await visibleRegions(page))).toEqual(NO_FAULTS);
        const station = page.getByTestId("base-card").getByRole("img", { name: "Terran Outpost" });
        await expect.soft(station.first()).toBeInViewport({ ratio: 0.99, timeout: 500 });
      });

      await test.step("F11: nothing scrolls sideways, and a finger can press each control", async () => {
        update(socket, 3, tableView(4));
        await expect(page.locator('section[data-seat="5"]')).toHaveCount(0);
        const small = touch ? await controlsTooSmallToPress(page) : [];
        for (const tab of await page.getByRole("tab").all()) {
          await tab.tap();
          small.push(...(await controlsTooSmallToPress(page)));
        }
        expect.soft(small).toEqual([]);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        expect.soft(wide).toBeLessThanOrEqual(device.options.viewport.width);
      });

      await test.step("F2: each place of a Module is large enough to press, and one can be reached", async () => {
        const { hand, pending } = buildView();
        update(socket, 4, tableView(4, { hand, pending }));
        // Sent to the button: whether the hand can be pressed is F4's matter.
        await page.getByRole("button", { name: "Build Depot" }).dispatchEvent("click");
        const places = page.getByRole("button", { name: /^Place Depot at / });
        await expect(places).toHaveCount(8);
        const sides = await places.evaluateAll((cells) =>
          cells.map((cell) => {
            const { width, height } = cell.getBoundingClientRect();
            return Math.min(width, height);
          }),
        );
        const look = await boxOf(page.getByRole("button", { name: /^Look at the other side/ }));
        for (const place of await places.all()) {
          expect.soft(overlaps({ place: await boxOf(place), look })).toEqual([]);
        }
        expect.soft(Math.min(...sides)).toBeGreaterThanOrEqual(touch ? TAP_MIN_PX : 24);
        expect.soft(await firstReachablePoint(places)).not.toBeNull();
      });

      if (!touch) return;
      await test.step("F12: the notch and the home bar cover nothing of the table", async () => {
        await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
          "content",
          /viewport-fit=cover/,
        );
        await setSafeArea(page, { left: 21, top: 47, right: 13, bottom: 34 });
        const { width, height } = device.options.viewport;
        const main = await boxOf(page.getByRole("main"));
        expect.soft(main.left).toBeGreaterThanOrEqual(21);
        expect.soft(main.top).toBeGreaterThanOrEqual(47);
        expect.soft(main.right).toBeLessThanOrEqual(width - 13);
        const phone = device.class === "compact" || device.class === "short";
        const last = page.getByRole(phone ? "tablist" : "contentinfo");
        expect.soft((await boxOf(last)).bottom).toBeLessThanOrEqual(height - 34);
      });
    });

    test("F5, F6, F10: the zoom view of a hand card opens, shows all of it and leaves no card raised", async ({
      page,
    }) => {
      const point = await reachableHandCardPoint(page);
      const expectTheWholeCard = async () => {
        const image = await boxOf(zoomView(page).locator("img"));
        const name = await boxOf(zoomView(page).getByRole("heading"));
        expect(outsideWindow(page, { image, name })).toEqual([]);
        expect(name.right - name.left, "room for the text").toBeGreaterThan(150);
      };
      if (!touch) {
        await page.mouse.move(point.x, point.y);
        await expect(zoomView(page)).toBeAttached();
        return await expectTheWholeCard();
      }
      await page.addStyleTag({ content: "* { transition: none !important }" });
      const tops = () =>
        page
          .getByRole("region", { name: "Your hand" })
          .getByRole("listitem")
          .evaluateAll((slots) => slots.map((slot) => slot.getBoundingClientRect().top));
      const rest = await tops();
      const close = async () => {
        await zoomView(page).getByRole("button", { name: "Close" }).tap();
        await expect(zoomView(page)).toHaveCount(0);
      };

      await page.touchscreen.tap(point.x, point.y);
      await expect(zoomView(page), "F5: a tap opens it").toBeVisible({ timeout: 1000 });
      await expectTheWholeCard();
      expect(await tops(), "F10: no card stays raised").toEqual(rest);
      await close();
      expect(await tops(), "F10: nor when its view has closed").toEqual(rest);

      const lift = await touchAndHold(page, point);
      await expect(zoomView(page), "F5: a held touch opens it").toBeAttached();
      await expectTheWholeCard();
      await lift();
      await waitForTwoFrames(page);
      await expect(zoomView(page), "F5: it stays when the finger lifts").toHaveCount(1);
      await close();

      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      expect(Math.min(...(await tops())), "F10: the keyboard raises it").toBeLessThan(rest[0]);
    });

    const press = async (page: Page, target: Locator) => {
      await target.first().scrollIntoViewIfNeeded();
      // The log goes to its end in the first frame of its pane.
      await waitForTwoFrames(page);
      const point = await firstReachablePoint(target);
      if (point === null) throw new Error(`nothing reaches ${target.toString()}`);
      if (touch) await page.touchscreen.tap(point.x, point.y);
      else await page.mouse.click(point.x, point.y);
    };

    test("cells, F7: a card of each pane opens and closes, and a log of 200 events", async ({
      page,
    }) => {
      const state = cardsEverywhere();
      const { socket } = await showTable(page, state);
      const region = (name: string) => page.getByRole("region", { name, exact: true });
      const base = region("Base").getByTestId("base-card");
      const expectOpensAndCloses = async (card: Locator, where: string) => {
        await press(page, card);
        const view = page.getByRole("dialog", { name: "Depot" });
        const close = view.getByRole("button", { name: "Close" });
        await expect(close, where).toBeInViewport({ ratio: 1 });
        expect(outsideWindow(page, { close: await boxOf(close) }), where).toEqual([]);
        expect(outsideWindow(page, { image: await boxOf(view.locator("img")) }), where).toEqual([]);
        await press(page, close);
        await expect(view, where).toHaveCount(0);
        if (!touch) await page.mouse.move(0, 0);
      };
      // A mouse rests on a card of these, and a press on one that answers nothing does nothing.
      const expectCardOpens = async (card: Locator, where: string) => {
        if (touch) return await expectOpensAndCloses(card, where);
        await card.hover();
        await expect(page.getByRole("dialog", { name: "Depot" }), where).toBeVisible();
        await page.mouse.move(0, 0);
        await expect(page.getByRole("dialog", { name: "Depot" }), where).toHaveCount(0);
      };

      expect(faultsOf(await visibleRegions(page)), "two seats").toEqual(NO_FAULTS);
      await expectCardOpens(region("Your hand").getByRole("button").first(), "the hand");
      await expectOpensAndCloses(base.filter({ has: page.getByAltText("Depot") }), "your Base");

      await showPane(page, "Supply");
      await expectCardOpens(
        region("Supply").getByRole("button", { name: "Depot" }).first(),
        "Supply",
      );
      await press(page, page.getByRole("button", { name: "View Discard pile" }));
      if (touch) await tapAnswer(page, "View Discard pile");
      const pile = page.getByRole("dialog", { name: "Discard pile" });
      await expectCardOpens(pile.getByRole("button", { name: "Depot" }), "the Discard pile");
      await press(page, pile.getByRole("button", { name: "Close" }));

      await showPane(page, "Players");
      await press(page, page.getByRole("button", { name: "View Bea's Base" }));
      await expect(region("Base").getByRole("heading")).toHaveText("Bea's Base");
      await expectOpensAndCloses(base.filter({ has: page.getByAltText("Depot") }), "Bea's Base");

      await showPane(page, "Log");
      await expectOpensAndCloses(region("Log").getByRole("button", { name: "Depot" }), "the log");
      const events = Array.from({ length: 200 }, (_, i) => ({
        type: "credits_changed",
        seat: 0,
        text: `Line ${String(i)}.`,
      }));
      update(socket, 2, state, events);
      await expect(page.getByText("Line 199.")).toBeInViewport({ ratio: 1 });
      expect(faultsOf(await visibleRegions(page)), "200 events").toEqual(NO_FAULTS);
      const { width, height } = device.options.viewport;
      expect(
        await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.scrollHeight,
        ]),
        "the page does not scroll",
      ).toEqual([width, height]);
    });

    test("cells: each kind of decision can be read and answered, and a Build confirmed", async ({
      page,
    }) => {
      const state = cardsEverywhere();
      const { sent, socket } = await showTable(page, state);
      const bar = page.getByRole("region", { name: "Your decision" });
      const decided = () => sent.flatMap(({ option }) => (option === undefined ? [] : [option]));
      let seq = 1;
      const ask = async (overrides: Partial<GameView>, kind: string) => {
        seq += 1;
        update(socket, seq, { ...state, ...overrides });
        await expect(bar.getByText(`You decide: ${kind}`)).toBeInViewport({ ratio: 1 });
        expect(faultsOf(await visibleRegions(page)), kind).toEqual(NO_FAULTS);
        if (touch) expect(await controlsTooSmallToPress(page), kind).toEqual([]);
      };

      for (const { pending, pane, control, onACard } of KINDS) {
        await ask({ pending }, pending.kind);
        const tab = page.getByRole("tab", { selected: true });
        if (pane !== null && (await tab.count()) > 0) await expect(tab).toContainText(pane);
        const answer = page.getByRole("button", { name: control, exact: true });
        await press(page, answer);
        if (touch && onACard) await tapAnswer(page, control);
        await expect.poll(decided, pending.kind).toHaveLength(seq - 1);
      }

      const { hand, pending } = buildView();
      await ask({ hand, pending }, "build");
      await press(page, page.getByRole("button", { name: "Build Depot" }));
      if (touch) await tapAnswer(page, "Build Depot");
      await press(page, page.getByRole("button", { name: "Place Depot at 1,0" }));
      const preview = page.getByRole("button", { name: "Turn Depot" });
      await expect(preview).toHaveAttribute("data-turns", "0");
      // Not its middle: that is the border of two places, one of which lies over it.
      const { left, top } = await boxOf(preview);
      if (touch) await page.touchscreen.tap(left + 20, top + 20);
      else await page.mouse.click(left + 20, top + 20);
      await expect(preview).toHaveAttribute("data-turns", "2");
      expect(faultsOf(await visibleRegions(page)), "the turn of a Build").toEqual(NO_FAULTS);
      const confirm = bar.getByRole("button", { name: /^Confirm: / });
      await expect(confirm).toBeInViewport({ ratio: 1 });
      await press(page, confirm);
      await expect.poll(() => decided().at(-1)).toBe("c-1:1,0,2");
    });

    for (const [id, show] of [
      ["F11 plain table", (page: Page) => showTable(page, tableView(4), "?plain=1")],
      ["F11 lobby", showLobby],
    ] as const) {
      test(`${id}: nothing scrolls sideways, and a finger can press each control`, async ({
        page,
      }) => {
        await show(page);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(wide).toBeLessThanOrEqual(device.options.viewport.width);
        if (touch) expect(await controlsTooSmallToPress(page)).toEqual([]);
      });
    }
  });
}
