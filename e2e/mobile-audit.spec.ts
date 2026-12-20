import type { Page } from "@playwright/test";
import { buildView } from "../src/client/testing/build-fixture.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES, type Device } from "./mobile/devices.ts";
import {
  TAP_MIN,
  boxOf,
  hold,
  outside,
  overlaps,
  reach,
  regions,
  settle,
  showLobby,
  showTable,
  smallControls,
  tableView,
} from "./mobile/table.ts";

// The findings F1 to F7 and F11 of docs/working/mobile/plan.md, measured at
// the seven viewports of its matrix.

const PHONES = ["360x640", "375x667", "390x844", "412x915"];
const ON_ITS_SIDE = "844x390";
const TABLET = "768x1024";

function at(names: readonly string[], row: string): Record<string, string> {
  return Object.fromEntries(names.map((name) => [name, row]));
}

/**
 * What fails today: the finding, the viewport, the row of the plan that fixes
 * it. That row deletes its entry; a finding that has none holds.
 */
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

/**
 * Marks the rest of the test as failing until the row in OPEN lands. Called
 * once the table is drawn and measured: a harness that breaks before it fails
 * the test, and never counts as the failure that was expected.
 */
function finding(id: string, device: Device): void {
  const row = OPEN[id]?.[device.name];
  test.fail(row !== undefined, `${id} is open until row ${String(row)}`);
}

/** A point of a hand card at a table of two, where every viewport has one to touch. */
async function cardPoint(page: Page) {
  await showTable(page, tableView(2));
  const point = await reach(page.getByRole("region", { name: "Your hand" }).getByRole("button"));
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
        const found = await regions(page);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(wide, "nothing scrolls sideways").toBeLessThanOrEqual(device.options.viewport.width);
        finding(id, device);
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
      const reached = await reach(places);
      finding("F2", device);
      expect(Math.min(...sides)).toBeGreaterThanOrEqual(touch ? TAP_MIN : 24);
      expect(reached).not.toBeNull();
    });

    test("F3: the decision bar shows what is asked and a button", async ({ page }) => {
      await showTable(page, tableView(4));
      const bar = page.getByRole("region", { name: "Your decision" });
      await expect(bar.getByRole("button")).toHaveCount(3);
      finding("F3", device);
      await expect(bar.getByText("You decide:")).toBeInViewport({ ratio: 1, timeout: 500 });
      await expect(bar.getByRole("button").first()).toBeInViewport({ ratio: 1, timeout: 500 });
    });

    test("F4: the hand is in the window, its cards apart and nothing over it", async ({ page }) => {
      await showTable(page, tableView(4));
      const found = await regions(page);
      const lefts = await page
        .getByRole("region", { name: "Your hand" })
        .getByRole("button")
        .evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().left));
      expect(lefts).toHaveLength(3);
      finding("F4", device);
      expect(found["Your hand"]).toMatchObject({ cut: false });
      expect(overlaps(found).filter((pair) => pair.includes("Your hand"))).toEqual([]);
      expect(Math.min(lefts[1] - lefts[0], lefts[2] - lefts[1])).toBeGreaterThanOrEqual(24);
    });

    test("F6: the zoom view shows the whole card, its name and its text", async ({ page }) => {
      const point = await cardPoint(page);
      if (touch) await hold(page, point);
      else await page.mouse.move(point.x, point.y);
      await expect(zoomView(page)).toBeAttached();
      const image = await boxOf(zoomView(page).locator("img"));
      const name = await boxOf(zoomView(page).getByRole("heading"));
      finding("F6", device);
      expect(outside(page, { image, name })).toEqual([]);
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
      finding("F7", device);
      expect(outside(page, { close })).toEqual([]);
    });

    // The rest is about a finger, and the desktop has none.
    if (!touch) return;

    test("F5: a tap on a card opens its zoom view", async ({ page }) => {
      const point = await cardPoint(page);
      await page.touchscreen.tap(point.x, point.y);
      finding("F5", device);
      await expect(zoomView(page)).toBeVisible({ timeout: 1000 });
    });

    test("F5: the zoom view of a held card stays when the finger lifts", async ({ page }) => {
      const lift = await hold(page, await cardPoint(page));
      await expect(zoomView(page)).toBeAttached();
      await lift();
      await settle(page);
      const open = await zoomView(page).count();
      finding("F5", device);
      expect(open).toBe(1);
    });

    for (const [id, show] of [
      ["F11", (page: Page) => showTable(page, tableView(4))],
      ["F11 plain table", (page: Page) => showTable(page, tableView(4), "?plain=1")],
      ["F11 lobby", showLobby],
    ] as const) {
      test(`${id}: each control is large enough to press`, async ({ page }) => {
        await show(page);
        const small = await smallControls(page);
        finding(id, device);
        expect(small).toEqual([]);
      });
    }
  });
}
