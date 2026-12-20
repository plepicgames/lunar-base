import type { Page } from "@playwright/test";
import { buildView } from "../src/client/testing/build-fixture.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES, type Device } from "./mobile/devices.ts";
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
} from "./mobile/table.ts";

// F1 to F12 are the findings of docs/working/mobile/plan.md, M11 the row that fixes what is open.

const OPEN: Readonly<Record<string, Readonly<Record<string, string>>>> = {};

// Call it after the table is drawn and measured: a harness that breaks earlier
// must fail the test, not count as the expected failure.
function expectFailureWhileOpen(id: string, device: Device): void {
  const row = OPEN[id]?.[device.name];
  test.fail(row !== undefined, `${id} is open until row ${String(row)}`);
}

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

    // Five findings that only measure share one table: a load costs more than they do.
    // Every one is checked and reported, and none of them can be marked as open.
    test("F1, F3, F4, F10, F12: what a table with four seats shows", async ({ page }) => {
      await showTable(page, tableView(4));
      const found = await visibleRegions(page);
      await test.step("F1: each region is in the window and covers no other", async () => {
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        expect
          .soft(wide, "nothing scrolls sideways")
          .toBeLessThanOrEqual(device.options.viewport.width);
        expect.soft(faultsOf(found)).toEqual(NO_FAULTS);
      });

      await test.step("F3: the decision bar shows what is asked and a button", async () => {
        const bar = page.getByRole("region", { name: "Your decision" });
        const whole = { ratio: 1, timeout: 500 };
        await expect.soft(bar.getByRole("button")).toHaveCount(3);
        await expect.soft(bar.getByText("You decide:")).toBeInViewport(whole);
        await expect.soft(bar.getByRole("button").first()).toBeInViewport(whole);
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

      if (!touch) return;
      await test.step("F10: a touch on the table neither zooms nor reloads the page", async () => {
        await expect.soft(page.locator(".shell")).toHaveCSS("touch-action", "manipulation");
        await expect.soft(page.locator("html")).toHaveCSS("overscroll-behavior-y", "none");
      });
    });

    test("F1 six seats: each region of the table is in the window and covers no other", async ({
      page,
    }) => {
      await showTable(page, tableView(6));
      const found = await visibleRegions(page);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide, "nothing scrolls sideways").toBeLessThanOrEqual(device.options.viewport.width);
      expectFailureWhileOpen("F1 six seats", device);
      expect(faultsOf(found)).toEqual(NO_FAULTS);
    });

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

    test("F6: the zoom view shows the whole card, its name and its text", async ({ page }) => {
      const point = await reachableHandCardPoint(page);
      if (touch) await touchAndHold(page, point);
      else await page.mouse.move(point.x, point.y);
      await expect(zoomView(page)).toBeAttached();
      const image = await boxOf(zoomView(page).locator("img"));
      const name = await boxOf(zoomView(page).getByRole("heading"));
      expect(outsideWindow(page, { image, name })).toEqual([]);
      expect(name.right - name.left, "room for the text").toBeGreaterThan(150);
    });

    test("F7: a zoom view opened from the log has its Close button in the window", async ({
      page,
    }) => {
      await showTable(page, tableView(4));
      await showPane(page, "Log");
      await page
        .getByRole("region", { name: "Log" })
        .getByRole("button", { name: "Depot" })
        .first()
        .dispatchEvent("click");
      const close = await boxOf(zoomView(page).getByRole("button", { name: "Close" }));
      expect(outsideWindow(page, { close })).toEqual([]);
    });

    if (!touch) return;

    test("F12: the notch and the home bar cover nothing of the table", async ({ page }) => {
      await showTable(page, tableView(4));
      await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
        "content",
        /viewport-fit=cover/,
      );
      await setSafeArea(page, { left: 21, top: 47, right: 13, bottom: 34 });
      const { width, height } = device.options.viewport;
      const main = await boxOf(page.getByRole("main"));
      expect(main.left).toBeGreaterThanOrEqual(21);
      expect(main.top).toBeGreaterThanOrEqual(47);
      expect(main.right).toBeLessThanOrEqual(width - 13);
      const phone = device.class === "compact" || device.class === "short";
      const last = page.getByRole(phone ? "tablist" : "contentinfo");
      expect((await boxOf(last)).bottom).toBeLessThanOrEqual(height - 34);
    });

    test("F10: a card of the hand does not stay raised after a tap", async ({ page }) => {
      const point = await reachableHandCardPoint(page);
      await page.addStyleTag({ content: "* { transition: none !important }" });
      const tops = () =>
        page
          .getByRole("region", { name: "Your hand" })
          .getByRole("listitem")
          .evaluateAll((slots) => slots.map((slot) => slot.getBoundingClientRect().top));
      const rest = await tops();
      await page.touchscreen.tap(point.x, point.y);
      await waitForTwoFrames(page);
      expect(await tops()).toEqual(rest);
      await zoomView(page).getByRole("button", { name: "Close" }).tap();
      await expect(zoomView(page)).toHaveCount(0);
      expect(await tops(), "nor when its view has closed").toEqual(rest);
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      expect(Math.min(...(await tops())), "the keyboard raises it").toBeLessThan(rest[0]);
    });

    test("F5: a tap on a card opens its zoom view", async ({ page }) => {
      const point = await reachableHandCardPoint(page);
      await page.touchscreen.tap(point.x, point.y);
      await expect(zoomView(page)).toBeVisible({ timeout: 1000 });
    });

    test("F5: the zoom view of a held card stays when the finger lifts", async ({ page }) => {
      const lift = await touchAndHold(page, await reachableHandCardPoint(page));
      await expect(zoomView(page)).toBeAttached();
      await lift();
      await waitForTwoFrames(page);
      await expect(zoomView(page)).toHaveCount(1);
    });

    for (const [id, show] of [
      ["F11", (page: Page) => showTable(page, tableView(4))],
      ["F11 plain table", (page: Page) => showTable(page, tableView(4), "?plain=1")],
      ["F11 lobby", showLobby],
    ] as const) {
      test(`${id}: each control is large enough to press`, async ({ page }) => {
        await show(page);
        const small = await controlsTooSmallToPress(page);
        for (const tab of await page.getByRole("tab").all()) {
          await tab.tap();
          small.push(...(await controlsTooSmallToPress(page)));
        }
        expectFailureWhileOpen(id, device);
        expect(small).toEqual([]);
      });
    }
  });
}
