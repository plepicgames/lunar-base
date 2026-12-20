import type { Page, WebSocketRoute } from "@playwright/test";
import type { GameView } from "../src/protocol/messages.ts";
import { buildView } from "../src/client/testing/build-fixture.ts";
import { player } from "../src/client/testing/view-fixture.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import {
  TAP_MIN_PX,
  boxOf,
  outsideWindow,
  overlaps,
  setSafeArea,
  showPane,
  showTable,
  tableView,
  visibleRegions,
} from "./mobile/table.ts";

// Row M6 of docs/working/mobile/plan.md: one pane at a time and the tab bar.

const PANES = {
  Base: ["Base"],
  Supply: ["Supply"],
  Players: ["Opponents", "Ann (you)"],
  Log: ["Log"],
} as const;
const ALWAYS = ["Your decision", "Your hand"];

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

function update(socket: WebSocketRoute, seq: number, state: GameView, events: object[] = []): void {
  socket.send(JSON.stringify({ type: "game.update", game: "g1", seq, view: state, events }));
}

const tabInView = (page: Page) => page.getByRole("tab", { selected: true });

for (const device of DEVICES.filter((each) => each.class === "compact")) {
  test.describe(device.name, () => {
    test.use(device.options);

    for (const seats of [2, 4, 6]) {
      test(`${String(seats)} seats: each tab shows its pane, whole and apart from the rest`, async ({
        page,
      }) => {
        await showTable(page, fullTable(seats));
        for (const [name, regions] of Object.entries(PANES)) {
          await showPane(page, name);
          const found: Record<string, { cut?: boolean }> = await visibleRegions(page);
          expect(Object.keys(found).sort(), name).toEqual([...regions, ...ALWAYS].sort());
          expect(
            Object.keys(found).filter((region) => found[region].cut),
            `${name}: cut`,
          ).toEqual([]);
          const boxes = {
            ...(await visibleRegions(page)),
            tabs: await boxOf(page.getByRole("tablist")),
            help: await boxOf(page.getByRole("button", { name: "Help" })),
            leave: await boxOf(page.getByRole("button", { name: "Leave game" })),
          };
          expect(overlaps(boxes), name).toEqual([]);
          expect(outsideWindow(page, boxes), name).toEqual([]);
        }
        const content = await page.evaluate(() => ({
          width: document.documentElement.scrollWidth,
          height: document.documentElement.scrollHeight,
        }));
        expect(content, "the page does not scroll").toEqual(device.options.viewport);
      });
    }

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
