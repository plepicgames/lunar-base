import type { Locator, Page, WebSocketRoute } from "@playwright/test";
import type { GameView } from "../src/protocol/messages.ts";
import { buildView } from "../src/client/testing/build-fixture.ts";
import { player } from "../src/client/testing/view-fixture.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import {
  TAP_MIN_PX,
  type Box,
  boxOf,
  outsideWindow,
  overlaps,
  setSafeArea,
  showPane,
  showTable,
  tableView,
  visibleRegions,
} from "./mobile/table.ts";

// Rows M6, M7 and M9 of docs/working/mobile/plan.md: one pane at a time, the tab bar, the players
// strip, the Players pane and Menu.

const PANES = {
  Base: ["Base"],
  Supply: ["Supply"],
  Players: ["Opponents"],
  Log: ["Log"],
  Menu: ["Menu"],
} as const;
const ALWAYS = ["Progress", "Your decision", "Your hand"];

/** Four Modules around the Station, one on each side: the tallest Base they make. */
function cross(seat: number): GameView["players"][number]["base"] {
  const places = [
    [-1, 0],
    [1, 0],
    [0, -2],
    [0, 2],
  ];
  return {
    ...player(seat).base,
    modules: places.map(([x, y], i) => ({
      instance: `b${String(seat)}-${String(i)}`,
      cardId: "mod-depot",
      x,
      y,
      q: 0 as const,
    })),
  };
}

function fullTable(seats: number, overrides: Partial<GameView> = {}): GameView {
  const state = tableView(seats, overrides);
  return {
    ...state,
    players: state.players.map((each) => ({ ...each, base: cross(each.seat) })),
  };
}

/** Six seats at the widest numbers, with names about as long as the lobby allows. */
function sixWithLongNames(overrides: Partial<GameView> = {}): GameView {
  const state = fullTable(6, overrides);
  return {
    ...state,
    players: state.players.map((each) => ({
      ...each,
      name: `${each.name} of Tranquillity`,
      credits: 20,
      colonists: 10,
      achievements: ["atom", "dog", "dna", "dome", "flag"],
      handSize: 12,
    })),
  };
}

function update(socket: WebSocketRoute, seq: number, state: GameView, events: object[] = []): void {
  socket.send(JSON.stringify({ type: "game.update", game: "g1", seq, view: state, events }));
}

const strip = (page: Page) => page.getByRole("region", { name: "Progress" });
const rail = (page: Page) => page.getByRole("region", { name: "Opponents" });

async function expectLargeEnoughToPress(button: Locator): Promise<void> {
  const { left, top, right, bottom } = await boxOf(button);
  expect(Math.min(right - left, bottom - top), String(button)).toBeGreaterThanOrEqual(TAP_MIN_PX);
}

const tabInView = (page: Page) => page.getByRole("tab", { selected: true });

for (const device of DEVICES.filter((each) => each.class === "compact")) {
  test.describe(device.name, () => {
    test.use(device.options);

    test("2, 4 and 6 seats: each tab shows its pane, whole and apart from the rest", async ({
      page,
    }) => {
      // One page for the three tables: a load costs more than what is measured.
      const { socket } = await showTable(page, fullTable(2));
      for (const [i, seats] of [2, 4, 6].entries()) {
        if (i > 0) update(socket, i + 1, fullTable(seats));
        await expect(strip(page).getByRole("button")).toHaveCount(seats);
        for (const [name, regions] of Object.entries(PANES)) {
          const at = `${String(seats)} seats, ${name}`;
          await showPane(page, name);
          const found = await visibleRegions(page);
          expect(Object.keys(found).sort(), at).toEqual([...regions, ...ALWAYS].sort());
          expect(
            Object.keys(found).filter((region) => found[region].cut),
            `${at}: cut`,
          ).toEqual([]);
          const boxes = { ...found, tabs: await boxOf(page.getByRole("tablist")) };
          expect(overlaps(boxes), at).toEqual([]);
          expect(outsideWindow(page, boxes), at).toEqual([]);
        }
        const content = await page.evaluate(() => ({
          width: document.documentElement.scrollWidth,
          height: document.documentElement.scrollHeight,
        }));
        expect(content, "the page does not scroll").toEqual(device.options.viewport);
      }
    });

    test("six seats: the strip is one low row that shows each player whole", async ({ page }) => {
      await showTable(page, sixWithLongNames());
      const row = await boxOf(strip(page));
      expect(row.bottom - row.top).toBeLessThanOrEqual(64);
      const chips = strip(page).getByRole("button");
      await expect(chips).toHaveCount(6);
      await expect(chips.first()).toHaveText("You20/2010/105/512");
      expect(row.right - row.left, "as wide as the pane").toBe(
        device.options.viewport.width - 2 * 12,
      );
      await expect(chips.nth(1), "two whole chips at the widest numbers").toBeInViewport({
        ratio: 1,
      });
      for (const chip of await chips.all()) {
        await chip.scrollIntoViewIfNeeded();
        await expectLargeEnoughToPress(chip);
        const box = await boxOf(chip);
        expect(box.left).toBeGreaterThanOrEqual(row.left - 0.5);
        expect(box.right).toBeLessThanOrEqual(row.right + 0.5);
        expect([box.top, box.bottom], "one row").toEqual([
          (await boxOf(chips.first())).top,
          (await boxOf(chips.first())).bottom,
        ]);
        const cut = await chip.evaluate((button) =>
          [...button.querySelectorAll("span")].flatMap((each) =>
            each.childElementCount === 0 &&
            each.scrollWidth > each.clientWidth &&
            /\d/.test(each.textContent)
              ? [each.textContent]
              : [],
          ),
        );
        expect(cut, "no number is cut").toEqual([]);
      }
    });

    test("the Base has room for a Station with four Modules", async ({ page }) => {
      await showTable(page, fullTable(4));
      const base = page.getByRole("region", { name: "Base", exact: true });
      const { left, top, right, bottom } = await boxOf(base);
      expect(right - left).toBeGreaterThanOrEqual(300);
      expect(bottom - top).toBeGreaterThanOrEqual(200);
      const scale = await base.getByTestId("base-viewport").getAttribute("data-scale");
      expect(Number(scale)).toBeGreaterThanOrEqual(0.3);
    });

    test("each tab is large enough to press, above the home bar", async ({ page }) => {
      await showTable(page, tableView(4));
      await setSafeArea(page, { left: 0, top: 0, right: 0, bottom: 34 });
      const { height } = device.options.viewport;
      for (const each of await page.getByRole("tab").all()) {
        const box = await boxOf(each);
        expect(box.right - box.left).toBeGreaterThanOrEqual(TAP_MIN_PX);
        expect(box.bottom - box.top).toBeGreaterThanOrEqual(TAP_MIN_PX);
        expect(box.bottom).toBeLessThanOrEqual(height - 34);
      }
      await expect(page.getByRole("contentinfo")).toBeHidden();
    });
  });
}

for (const device of DEVICES.filter((each) => ["compact", "short"].includes(each.class))) {
  test.describe(`Menu at ${device.name}`, () => {
    test.use(device.options);

    const menu = (page: Page) => page.getByRole("region", { name: "Menu" });

    /** Menu and its controls lie in the window, and nothing lies over them. */
    async function expectMenuWhole(page: Page, names: readonly string[]): Promise<void> {
      const regions = await visibleRegions(page);
      const tabs = await boxOf(page.getByRole("tablist"));
      expect(Object.keys(regions).sort()).toEqual(["Menu", ...ALWAYS].sort());
      expect(overlaps({ ...regions, tabs })).toEqual([]);
      expect(outsideWindow(page, { ...regions, tabs })).toEqual([]);
      const controls = menu(page).locator("button, a");
      await expect(controls).toHaveText([...names, "Report a problem", "Suggest a change"]);
      const boxes: Record<string, Box> = {};
      for (const control of await controls.all()) {
        await expect(control).toBeInViewport({ ratio: 1 });
        await expectLargeEnoughToPress(control);
        boxes[await control.innerText()] = await boxOf(control);
      }
      for (const last of [
        menu(page).getByText("Version dev"),
        menu(page).getByRole("img", { name: "Plepic Games" }),
      ]) {
        await expect(last).toBeInViewport({ ratio: 1 });
        boxes[String(last)] = await boxOf(last);
      }
      expect(overlaps(boxes)).toEqual([]);
    }

    test("it holds Help, Leave game and the footer, and both dialogs work", async ({ page }) => {
      const { sent } = await showTable(page, sixWithLongNames());
      await expect(page.getByRole("button", { name: /^(Help|Leave game)$/ })).toHaveCount(0);
      await expect(page.getByRole("contentinfo")).toBeHidden();
      await showPane(page, "Menu");
      await expectMenuWhole(page, ["Leave game", "Help"]);

      await menu(page).getByRole("button", { name: "Help" }).tap();
      const help = page.getByRole("dialog", { name: "Rulebook help" });
      await help.getByRole("button", { name: "Close" }).tap();
      await expect(help).toHaveCount(0);

      const left = () => sent.filter(({ type }) => type === "game.leave").length;
      await menu(page).getByRole("button", { name: "Leave game" }).tap();
      const leave = page.getByRole("dialog", { name: "Leave game?" });
      await leave.getByRole("button", { name: "Stay" }).tap();
      await expect(leave).toHaveCount(0);
      expect(left()).toBe(0);
      await menu(page).getByRole("button", { name: "Leave game" }).tap();
      await leave.getByRole("button", { name: "Leave game" }).tap();
      await expect(menu(page).getByRole("button", { name: "Leave game" })).toBeDisabled();
      expect(left()).toBe(1);
    });

    test("after the game it holds Show result and Back to lobby", async ({ page }) => {
      const result = { reason: "victory", winners: [1], scores: [0, 1, 0, 0, 0, 0] } as const;
      const { sent, socket } = await showTable(page, sixWithLongNames());
      update(socket, 2, sixWithLongNames({ result, pending: null } as Partial<GameView>));
      await page.getByRole("button", { name: "Explore the table" }).tap();
      await showPane(page, "Menu");
      await expect(page.getByRole("region", { name: "Decision", exact: true })).toBeVisible();
      await menu(page).getByRole("button", { name: "Show result" }).tap();
      await page.getByRole("button", { name: "Explore the table" }).tap();
      await menu(page).getByRole("button", { name: "Back to lobby" }).tap();
      await expect.poll(() => sent.at(-1)?.type).toBe("game.leave");
    });
  });
}

test.describe("the panes at 390x844", () => {
  test.use(DEVICES.filter(({ name }) => name === "390x844")[0].options);

  const drafting = tableView(4, {
    pending: {
      id: "d3",
      seat: 0,
      kind: "draft",
      options: [{ id: "s0", label: "Draft Depot", card: "s0" }],
    },
  });

  test("a Draft shows Supply, its card flies to the hand, and a Build shows the Base", async ({
    page,
  }) => {
    const { socket } = await showTable(page, tableView(4));
    await expect(tabInView(page)).toHaveText("Base");
    update(socket, 2, drafting);
    await expect(tabInView(page)).toHaveText("Supply Pick");
    await expect(page.getByRole("button", { name: "Draft Depot" })).toBeInViewport({ ratio: 1 });

    const { hand, pending } = buildView();
    const card = { instance: "s0", cardId: "mod-depot" };
    const moved = watchMotion(page, "s0");
    await moved.start();
    const building = tableView(4, {
      hand: [...hand, card],
      supply: drafting.supply.slice(1),
      pending,
    });
    update(socket, 3, building, [{ type: "card_drafted", seat: 0, card, text: "Ann drafts." }]);
    await expect(tabInView(page)).toHaveText("Base Pick");
    const { from, travelled } = await moved.result();
    expect(from.width, "it starts as a card, not as a point").toBeGreaterThan(20);
    expect(travelled).toBeGreaterThan(50);
    await expect(page.getByRole("region", { name: "Supply" })).toBeHidden();
  });

  test("an opponent's Draft with Supply and Players hidden moves no card", async ({ page }) => {
    const { socket } = await showTable(page, tableView(4));
    const card = { instance: "s0", cardId: "mod-depot" };
    await page.evaluate(() => {
      new MutationObserver((changes) => {
        for (const change of changes)
          for (const node of change.addedNodes)
            if (node instanceof HTMLElement && node.dataset.motionGhost !== undefined)
              document.body.dataset.flown = node.style.cssText;
      }).observe(document.body, { childList: true });
    });
    update(socket, 2, tableView(4, { supply: drafting.supply.slice(1) }), [
      { type: "card_drafted", seat: 1, card, text: "Bea drafts." },
    ]);
    await showPane(page, "Log");
    await expect(page.getByText("Bea drafts.")).toBeVisible();
    expect(await page.evaluate(() => document.body.dataset.flown)).toBeUndefined();
  });

  test("a Module built while Supply was in view flies to the Base", async ({ page }) => {
    const { hand, pending } = buildView();
    const { socket } = await showTable(page, tableView(4, { hand, pending }));
    await showPane(page, "Supply");
    await page.getByRole("button", { name: "Build Depot" }).dispatchEvent("click");
    await expect(tabInView(page)).toHaveText("Base Pick");
    const start = await boxOf(page.locator('[data-card="c-1"]'));
    const built = tableView(4, { hand: hand.slice(1), pending: null });
    const [ann, ...others] = built.players;
    const module = { instance: "c-1", cardId: "mod-depot", x: 1, y: 0, q: 0 as const };
    const players = [{ ...ann, base: { ...ann.base, modules: [module] } }, ...others];
    const ghost = page.locator("[data-motion-ghost]");
    await page.evaluate(() => {
      new MutationObserver((changes) => {
        for (const change of changes)
          for (const node of change.addedNodes)
            if (node instanceof HTMLElement && node.dataset.motionGhost !== undefined)
              document.body.dataset.flown = node.style.left;
      }).observe(document.body, { childList: true });
    });
    update(socket, 2, { ...built, players }, [
      { type: "module_built", seat: 0, card: module, x: 1, y: 0, q: 0, cost: 1, text: "Built." },
    ]);
    const base = page.getByRole("region", { name: "Base", exact: true });
    await expect(base.locator('[data-card="c-1"]')).toBeVisible();
    await expect(ghost).toHaveCount(0);
    const left = await page.evaluate(() => document.body.dataset.flown);
    expect(Number.parseFloat(left ?? "NaN")).toBeCloseTo(start.left, 0);
  });

  test("the Discard pile stays open when a decision moves the pane", async ({ page }) => {
    const pile = { discard: [{ instance: "x", cardId: "mod-depot" }], discardCount: 1 };
    const { socket } = await showTable(page, tableView(2, pile));
    await showPane(page, "Supply");
    await page.getByRole("button", { name: "View Discard pile" }).dispatchEvent("click");
    const { hand, pending } = buildView();
    update(socket, 2, tableView(2, { ...pile, hand, pending }));
    await expect(tabInView(page)).toHaveText("Base Pick");
    await expect(page.getByRole("dialog", { name: "Discard pile" })).toBeVisible();
  });

  test("200 events: the Log opens at the newest, and keeps the place of a reader", async ({
    page,
  }) => {
    const { socket } = await showTable(page, tableView(4));
    const events = Array.from({ length: 200 }, (_, i) => ({
      type: "credits_changed",
      seat: 0,
      text: `Line ${String(i)}.`,
    }));
    update(socket, 2, tableView(4), events);
    const log = page.getByRole("region", { name: "Log" });
    await showPane(page, "Log");
    await expect(page.getByText("Line 199.")).toBeInViewport({ ratio: 1 });
    await log.evaluate((element) => {
      element.scrollTop = 300;
    });
    await showPane(page, "Base");
    await showPane(page, "Log");
    expect(await log.evaluate((element) => element.scrollTop)).toBe(300);
  });
});

test.describe("the Players pane at 360x640 with six seats", () => {
  test.use(DEVICES.filter(({ name }) => name === "360x640")[0].options);

  const asked = (kind: string, options: readonly object[]) =>
    sixWithLongNames({ pending: { id: "d9", seat: 0, kind, options } as GameView["pending"] });
  const seats = [0, 1, 2, 3, 4, 5];
  const decided = (sent: readonly { type: string; option?: string }[]) =>
    sent.flatMap(({ type, option }) => (type === "game.decide" ? [option] : []));

  test("a chip opens that player, at the top of the pane when there is room", async ({ page }) => {
    await showTable(page, sixWithLongNames());
    for (const [chip, seat] of [
      [/^Dee /, 3],
      [/^Flo /, 5],
      [/^Ann .*\(you\)/, 0],
    ] as const) {
      await showPane(page, "Base");
      await strip(page).getByRole("button", { name: chip }).tap();
      await expect(tabInView(page)).toHaveText("Players");
      const counters = rail(page).locator(`section[data-seat="${String(seat)}"]`);
      await expect(counters).toBeInViewport({ ratio: 1 });
      const pane = await boxOf(rail(page));
      const { top } = await boxOf(counters);
      if (seat !== 5) expect(top - pane.top).toBeLessThanOrEqual(12);
      expect(top - pane.top, "room for the ring around it").toBeGreaterThanOrEqual(5);
    }
  });

  test("View Base shows that Base and Your Base returns", async ({ page }) => {
    await showTable(page, tableView(6));
    await strip(page).getByRole("button", { name: /^Cy:/ }).tap();
    const look = rail(page).getByRole("button", { name: "View Cy's Base" });
    await expectLargeEnoughToPress(look);
    await look.tap();
    await expect(tabInView(page)).toHaveText("Base");
    const base = page.getByRole("region", { name: "Base", exact: true });
    await expect(base.getByRole("heading", { name: "Cy's Base" })).toBeVisible();
    const back = base.getByRole("button", { name: "Your Base" });
    await expectLargeEnoughToPress(back);
    await back.tap();
    await expect(base.getByRole("heading", { name: "Your Base" })).toBeVisible();
  });

  test("a target and an Exchange are buttons on their players and send their option", async ({
    page,
  }) => {
    const on = (verb: string, targets: readonly number[]) =>
      targets.map((target) => ({
        id: `${verb}-${String(target)}`,
        label: `${verb} Player ${String(target + 1)}`,
        target,
      }));
    const { sent, socket } = await showTable(page, asked("target", on("Rob", seats)));
    await expect(tabInView(page)).toHaveText("Players Pick");
    const buttons = rail(page).getByRole("button", { name: /^Rob / });
    await expect(buttons).toHaveCount(6);
    for (const button of await buttons.all()) await expectLargeEnoughToPress(button);
    await buttons.last().tap();
    update(socket, 2, asked("exchange_station", on("Swap with", seats.slice(1))));
    const swap = rail(page).getByRole("button", { name: "Swap with Player 4" });
    await expectLargeEnoughToPress(swap);
    await swap.tap();
    expect(decided(sent)).toEqual(["Rob-5", "Swap with-3"]);
  });

  test("a Flip of two Stations is picked on the players and confirmed", async ({ page }) => {
    const options = seats.flatMap((one) =>
      seats
        .filter((other) => other > one)
        .map((other) => ({
          id: `${String(one)}+${String(other)}`,
          label: "Flip",
          seats: [one, other],
        })),
    );
    const { sent } = await showTable(page, asked("flip", options));
    for (const name of ["Player 1's Station", "Player 5's Station"]) {
      const station = rail(page).getByRole("button", { name });
      await expectLargeEnoughToPress(station);
      await station.tap();
      await expect(station).toHaveAttribute("aria-pressed", "true");
    }
    const confirm = page.getByRole("button", { name: "Confirm Stations" });
    await expectLargeEnoughToPress(confirm);
    await confirm.tap();
    expect(decided(sent)).toEqual(["0+4"]);
  });

  test("a card an opponent Drafts flies from Supply to their chip", async ({ page }) => {
    const { socket } = await showTable(page, tableView(6));
    await showPane(page, "Supply");
    const chip = await boxOf(strip(page).getByRole("button", { name: /^Bea:/ }));
    await page.evaluate(() => {
      new MutationObserver(() => {
        const ghost = document.querySelector("[data-motion-ghost]");
        if (ghost instanceof HTMLElement) document.body.dataset.flown = ghost.style.top;
      }).observe(document.body, { subtree: true, attributeFilter: ["style"] });
    });
    const card = { instance: "s0", cardId: "mod-depot" };
    update(socket, 2, tableView(6, { supply: tableView(6).supply.slice(1) }), [
      { type: "card_drafted", seat: 1, card, text: "Bea drafts." },
    ]);
    await expect
      .poll(async () =>
        Number.parseFloat((await page.evaluate(() => document.body.dataset.flown)) ?? "NaN"),
      )
      .toBeLessThan(chip.bottom);
  });
});

/** Follows, every frame, the card `instance` from the next update on. */
function watchMotion(page: Page, instance: string) {
  return {
    start: () =>
      page.evaluate((id) => {
        const inHand = `[aria-label="Your hand"] [data-card="${id}"]`;
        const seen: { left: number; top: number; width: number }[] = [];
        const sample = () => {
          const box = document.querySelector(inHand)?.getBoundingClientRect();
          if (box) seen.push({ left: box.left, top: box.top, width: box.width });
          if (seen.length < 30) requestAnimationFrame(sample);
        };
        (window as unknown as { seen: typeof seen }).seen = seen;
        requestAnimationFrame(sample);
      }, instance),
    result: async () => {
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { seen: object[] }).seen.length))
        .toBe(30);
      return await page.evaluate(() => {
        const { seen } = window as unknown as {
          seen: { left: number; top: number; width: number }[];
        };
        const from = seen[0];
        const to = seen[seen.length - 1];
        return { from, travelled: Math.hypot(to.left - from.left, to.top - from.top) };
      });
    },
  };
}
