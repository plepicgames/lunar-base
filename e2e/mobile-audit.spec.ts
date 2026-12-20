import type { Page } from "@playwright/test";
import { buildView } from "../src/client/testing/build-fixture.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES, type Device } from "./mobile/devices.ts";
import {
  TAP_MIN_PX,
  boxOf,
  touchAndHold,
  outsideWindow,
  overlaps,
  firstReachablePoint,
  visibleRegions,
  waitForTwoFrames,
  showLobby,
  showTable,
  controlsTooSmallToPress,
  tableView,
} from "./mobile/table.ts";

// F1 to F11 are the findings of docs/working/mobile/plan.md, M3 to M11 its rows.

const PHONES = ["360x640", "375x667", "390x844", "412x915"];
const ON_ITS_SIDE = "844x390";
const TABLET = "768x1024";

function at(names: readonly string[], row: string): Record<string, string> {
  return Object.fromEntries(names.map((name) => [name, row]));
}

const OPEN: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  F1: { ...at(PHONES, "M6"), ...at([ON_ITS_SIDE, TABLET], "M11") },
  "F1 six seats": { ...at(PHONES, "M7"), ...at([ON_ITS_SIDE, TABLET], "M11") },
  F2: { ...at(PHONES, "M8"), [ON_ITS_SIDE]: "M11" },
  F3: { ...at(PHONES, "M8"), [ON_ITS_SIDE]: "M11" },
  F4: { ...at(PHONES, "M6"), [ON_ITS_SIDE]: "M11" },
  F5: at([...PHONES, ON_ITS_SIDE, TABLET], "M4"),
  F6: at(PHONES, "M3"),
  F7: at(PHONES, "M3"),
  F11: { ...at(PHONES, "M10"), ...at([ON_ITS_SIDE, TABLET], "M11") },
  "F11 plain table": at([...PHONES, ON_ITS_SIDE, TABLET], "M10"),
  "F11 lobby": at([...PHONES, ON_ITS_SIDE, TABLET], "M10"),
};

// Call it after the table is drawn and measured: a harness that breaks earlier
// must fail the test, not count as the expected failure.
function expectFailureWhileOpen(id: string, device: Device): void {
  const row = OPEN[id]?.[device.name];
  test.fail(row !== undefined, `${id} is open until row ${String(row)}`);
}

async function reachableHandCardPoint(page: Page) {
  // Two seats, because at 360x640 with four no hand card can be reached.
  await showTable(page, tableView(2));
  const point = await firstReachablePoint(
    page.getByRole("region", { name: "Your hand" }).getByRole("button"),
  );
  if (point === null) throw new Error("no card of the hand can be reached");
  return point;
}

function zoomView(page: Page) {
  return page.getByRole("dialog", { name: "Depot" });
}

for (const device of DEVICES) {
  test.describe(device.name, () => {
    test.use(device.options);
    const touch = device.options.hasTouch;

    for (const [id, seats] of [
      ["F1", 4],
      ["F1 six seats", 6],
    ] as const) {
      test(`${id}: each region of the table is in the window and covers no other`, async ({
        page,
      }) => {
        await showTable(page, tableView(seats));
        const found = await visibleRegions(page);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(wide, "nothing scrolls sideways").toBeLessThanOrEqual(device.options.viewport.width);
        expectFailureWhileOpen(id, device);
        const names = Object.keys(found);
        expect({
          missing: ["Your decision", "Your hand"].filter((name) => !names.includes(name)),
          cut: names.filter((name) => found[name].cut),
          overlaps: overlaps(found),
        }).toEqual({ missing: [], cut: [], overlaps: [] });
      });
    }

    test("F2: each place of a Module is large enough to press, and one can be reached", async ({
      page,
    }) => {
      const { hand, pending } = buildView();
      await showTable(page, tableView(4, { hand, pending }));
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
      const reached = await firstReachablePoint(places);
      expectFailureWhileOpen("F2", device);
      expect(Math.min(...sides)).toBeGreaterThanOrEqual(touch ? TAP_MIN_PX : 24);
      expect(reached).not.toBeNull();
    });

    test("F3: the decision bar shows what is asked and a button", async ({ page }) => {
      await showTable(page, tableView(4));
      const bar = page.getByRole("region", { name: "Your decision" });
      await expect(bar.getByRole("button")).toHaveCount(3);
      expectFailureWhileOpen("F3", device);
      await expect(bar.getByText("You decide:")).toBeInViewport({ ratio: 1, timeout: 500 });
      await expect(bar.getByRole("button").first()).toBeInViewport({ ratio: 1, timeout: 500 });
    });

    test("F4: the hand is in the window, its cards apart and nothing over it", async ({ page }) => {
      await showTable(page, tableView(4));
      const found = await visibleRegions(page);
      const lefts = await page
        .getByRole("region", { name: "Your hand" })
        .getByRole("button")
        .evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().left));
      expect(lefts).toHaveLength(3);
      expectFailureWhileOpen("F4", device);
      expect(found["Your hand"]).toMatchObject({ cut: false });
      expect(overlaps(found).filter((pair) => pair.includes("Your hand"))).toEqual([]);
      expect(Math.min(lefts[1] - lefts[0], lefts[2] - lefts[1])).toBeGreaterThanOrEqual(24);
    });

    test("F6: the zoom view shows the whole card, its name and its text", async ({ page }) => {
      const point = await reachableHandCardPoint(page);
      if (touch) await touchAndHold(page, point);
      else await page.mouse.move(point.x, point.y);
      await expect(zoomView(page)).toBeAttached();
      const image = await boxOf(zoomView(page).locator("img"));
      const name = await boxOf(zoomView(page).getByRole("heading"));
      expectFailureWhileOpen("F6", device);
      expect(outsideWindow(page, { image, name })).toEqual([]);
      expect(name.right - name.left, "room for the text").toBeGreaterThan(150);
    });

    test("F7: a zoom view opened from the log has its Close button in the window", async ({
      page,
    }) => {
      await showTable(page, tableView(4));
      await page
        .getByRole("region", { name: "Log" })
        .getByRole("button", { name: "Depot" })
        .first()
        .dispatchEvent("click");
      const close = await boxOf(zoomView(page).getByRole("button", { name: "Close" }));
      expectFailureWhileOpen("F7", device);
      expect(outsideWindow(page, { close })).toEqual([]);
    });

    if (!touch) return;

    test("F5: a tap on a card opens its zoom view", async ({ page }) => {
      const point = await reachableHandCardPoint(page);
      await page.touchscreen.tap(point.x, point.y);
      expectFailureWhileOpen("F5", device);
      await expect(zoomView(page)).toBeVisible({ timeout: 1000 });
    });

    test("F5: the zoom view of a held card stays when the finger lifts", async ({ page }) => {
      const lift = await touchAndHold(page, await reachableHandCardPoint(page));
      await expect(zoomView(page)).toBeAttached();
      await lift();
      await waitForTwoFrames(page);
      const open = await zoomView(page).count();
      expectFailureWhileOpen("F5", device);
      expect(open).toBe(1);
    });

    for (const [id, show] of [
      ["F11", (page: Page) => showTable(page, tableView(4))],
      ["F11 plain table", (page: Page) => showTable(page, tableView(4), "?plain=1")],
      ["F11 lobby", showLobby],
    ] as const) {
      test(`${id}: each control is large enough to press`, async ({ page }) => {
        await show(page);
        const small = await controlsTooSmallToPress(page);
        expectFailureWhileOpen(id, device);
        expect(small).toEqual([]);
      });
    }
  });
}
