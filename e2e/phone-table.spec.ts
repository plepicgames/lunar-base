import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { early, late, openTable, six, waitingOn, type Moment } from "./phone/games.ts";
import { Touch, stageCentre } from "./phone/touch.ts";

// Row P1 of docs/working/mobile-take2/plan.md: the phone table shows a game.
// What a tap, a swipe and a pinch do, and that none of them sends.

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

const title = (page: Page) => page.getByRole("heading", { level: 2 });

let moment: Moment;
test.beforeAll(async () => {
  moment = await late();
});

test.describe("on a phone", () => {
  test.use(PHONE);

  test("the phone table is drawn: tabs, one Base, the prompt and the hand", async ({ page }) => {
    await openTable(page, moment);
    await expect(page.locator('[data-layout="phone"]')).toBeVisible();
    await expect(page.locator('[data-layout="picture"]')).toHaveCount(0);
    const tabs = page.getByRole("tablist", { name: "Players" }).getByRole("tab");
    await expect(tabs).toHaveCount(4);
    await expect(tabs.first()).toHaveAccessibleName(
      /^Ann you 2 Credits, 9 colonists, 2 achievements, deciding$/,
    );
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    await expect(title(page)).toHaveText("Your Base");
    await expect(page.getByRole("region", { name: "Your decision" })).toContainText(
      "Your turn: main action",
    );
    const hand = page.getByRole("list", { name: "Your hand" }).getByRole("listitem");
    await expect(hand).toHaveCount(5);
    await expect(hand.first()).toContainText("Runaway Bureaucracy");
  });

  for (const [seats, width, height] of [
    [6, 360, 640],
    [6, 390, 844],
    [6, 844, 390],
    [6, 720, 340],
    [6, 640, 360],
    [6, 568, 320],
    [5, 568, 320],
    [4, 568, 320],
  ] as const) {
    test(`${String(seats)} tabs mark each number by more than its colour at ${String(width)}x${String(height)}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const game = await six();
      const achievements = [...new Set(game.view.players.flatMap((one) => one.achievements))];
      const players = game.view.players.slice(0, seats).map((one) => ({
        ...one,
        credits: 24,
        colonists: 12,
        achievements: achievements.slice(0, 4),
      }));
      expect(players[0].achievements).toHaveLength(4);
      await openTable(page, {
        ...game,
        view: { ...game.view, players, pending: { seat: 1, kind: "main_action" } },
      });
      const tabs = page.getByRole("tab");
      await expect(tabs).toHaveCount(seats);
      await expect(tabs.first()).toHaveAccessibleName(
        "Ann you 24 Credits, 12 colonists, 4 achievements",
      );
      const drawn = await tabs.evaluateAll((all) =>
        all.map((tab) => {
          const box = tab.getBoundingClientRect();
          const counters = [...tab.querySelectorAll("[data-counter]")];
          const boxes = counters.map((counter) => counter.getBoundingClientRect());
          return {
            height: box.height,
            // The badge or its sign, whichever the width has room for, and never both.
            marks: counters.map(
              (counter) =>
                [...counter.querySelectorAll("svg, img")].filter((one) => one.clientWidth > 0)
                  .length,
            ),
            inside: boxes.every(
              ({ left, right, bottom }) =>
                left >= box.left && right <= box.right && bottom <= box.bottom,
            ),
            apart: boxes.every((one, at) => at === 0 || one.left >= boxes[at - 1].right + 1),
          };
        }),
      );
      const [shown, other] = width > height ? [48, 44] : [58, 52];
      expect(drawn).toEqual(
        drawn.map((_, at) => ({
          height: at === 0 ? shown : other,
          marks: [1, 1, 1],
          inside: true,
          apart: true,
        })),
      );
      // What lies under or beside the tabs keeps clear of them and of each other.
      const parts = [
        page.getByRole("tablist"),
        page.getByRole("region", { name: "Decision" }),
        page.getByRole("list", { name: "Your hand" }),
        page.getByRole("navigation", { name: "Table" }),
      ];
      const boxes = await Promise.all(parts.map((part) => part.boundingBox()));
      for (const [at, below] of boxes.entries()) {
        const above = boxes[at - 1];
        if (below === null) throw new Error("not drawn");
        expect(below.y + below.height).toBeLessThanOrEqual(height);
        if (above == null || above.x + above.width <= below.x) continue;
        expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
      }
    });
  }

  test("a tab shows that player's Base, and Your Base returns", async ({ page }) => {
    await openTable(page, moment);
    await page.getByRole("tab", { name: /^Cy/ }).tap();
    await expect(title(page)).toHaveText("Cy’s Base");
    await expect(page.getByRole("tab", { name: /^Cy/ })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Your Base" }).tap();
    await expect(title(page)).toHaveText("Your Base");
    await expect(page.getByRole("button", { name: "Your Base" })).toHaveCount(0);
  });

  test("a swipe on the stage turns to the next player and back", async ({ page }) => {
    await openTable(page, moment);
    const touch = await Touch.on(page);
    const centre = await stageCentre(page);
    await touch.dragStage({ ...centre, id: 1 }, { x: centre.x - 150, y: centre.y + 10 });
    await expect(title(page)).toHaveText("Bea’s Base");
    await touch.dragStage({ ...centre, id: 1 }, { x: centre.x - 150, y: centre.y });
    await expect(title(page)).toHaveText("Cy’s Base");
    await touch.dragStage({ ...centre, id: 1 }, { x: centre.x + 150, y: centre.y });
    await expect(title(page)).toHaveText("Bea’s Base");
  });

  test("a short drag or an up and down drag turns nothing", async ({ page }) => {
    await openTable(page, moment);
    const touch = await Touch.on(page);
    const centre = await stageCentre(page);
    await touch.dragStage({ ...centre, id: 1 }, { x: centre.x - 40, y: centre.y });
    await touch.dragStage({ ...centre, id: 1 }, { x: centre.x + 10, y: centre.y - 150 });
    await expect(title(page)).toHaveText("Your Base");
  });

  test("a pinch zooms, a drag while zoomed pans and keeps the player, Fit returns", async ({
    page,
  }) => {
    await openTable(page, moment);
    const stage = page.getByTestId("phone-stage");
    const touch = await Touch.on(page);
    const centre = await stageCentre(page);
    await expect(page.getByRole("button", { name: "Fit" })).toHaveCount(0);
    await touch.pinch(centre, 60, 160);
    await expect(page.getByRole("button", { name: "Fit" })).toBeVisible();
    const scale = Number(await stage.getAttribute("data-scale"));
    expect(scale).toBeGreaterThan(2);
    const before = await stage.getAttribute("data-pan");
    await touch.drag({ ...centre, id: 1 }, { x: centre.x - 150, y: centre.y });
    await expect(title(page)).toHaveText("Your Base");
    await expect(stage).not.toHaveAttribute("data-pan", before ?? "");
    await page.getByRole("button", { name: "Fit" }).tap();
    await expect(stage).toHaveAttribute("data-scale", "1");
    await expect(page.getByRole("button", { name: "Fit" })).toHaveCount(0);
  });

  test("a new view during a drag does not end the drag", async ({ page }) => {
    const server = await openTable(page, moment);
    const touch = await Touch.on(page);
    const centre = await stageCentre(page);
    const finger = { ...centre, id: 1 };
    await touch.drag(finger, { x: centre.x - 40, y: centre.y }, true);
    server.update(waitingOn(moment, 2));
    await expect(page.getByRole("region", { name: "Decision" })).toContainText(
      "Cy is choosing a main action",
    );
    await touch.send("touchMove", [{ ...finger, x: centre.x - 150 }]);
    await touch.letGo();
    await expect(title(page)).toHaveText("Bea’s Base");
  });

  for (const [how, to] of [
    ["as a tap", 0],
    ["after a short drag", -30],
  ] as const) {
    test(`a Base that grows under a resting finger is fitted again when it lifts ${how}`, async ({
      page,
    }) => {
      const server = await openTable(page, await early());
      const touch = await Touch.on(page);
      const centre = await stageCentre(page);
      const finger = { ...centre, id: 1 };
      await touch.send("touchStart", [finger]);
      if (to !== 0) await touch.send("touchMove", [{ ...finger, x: centre.x + to }]);
      server.update(moment);
      await expect(page.getByRole("list", { name: "Your hand" }).getByRole("listitem")).toHaveCount(
        5,
      );
      await touch.letGo();
      const inside = await page.getByTestId("phone-stage").evaluate((canvas) => {
        const room = canvas.getBoundingClientRect();
        const base = canvas.firstElementChild?.getBoundingClientRect();
        return (
          base !== undefined &&
          base.left >= room.left &&
          base.right <= room.right &&
          base.top >= room.top &&
          base.bottom <= room.bottom
        );
      });
      expect(inside).toBe(true);
    });
  }

  test("no tap anywhere sends a choice", async ({ page }) => {
    const server = await openTable(page, moment);
    for (const tab of await page.getByRole("tab").all()) await tab.tap();
    await page.getByRole("tab").first().tap();
    const stage = page.getByTestId("phone-stage");
    const closeReader = () =>
      page.getByRole("dialog").getByRole("button", { name: "Close" }).last();
    for (const card of await stage.locator("[data-instance]").all()) {
      await card.tap({ force: true });
      await closeReader().tap();
    }
    const hand = page.getByRole("list", { name: "Your hand" }).getByRole("button");
    for (const card of await hand.all()) {
      await card.tap();
      await page.getByRole("dialog").getByRole("button", { name: "Text" }).tap();
      await closeReader().tap();
    }
    // The bar takes no tap at first where the reader's Close was.
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /^Supply/ }).tap();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Discard/ })
      .tap();
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).tap();
    await page.getByRole("region", { name: "Your decision" }).tap();
    await expect(title(page)).toHaveText("Your Base");
    expect(server.sent.filter(({ type }) => type === "game.decide")).toEqual([]);
  });
});

test.describe("on a desktop window", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("the desktop table is drawn", async ({ page }) => {
    await openTable(page, moment);
    await expect(page.locator('[data-layout="picture"]')).toBeVisible();
    await expect(page.locator('[data-layout="phone"]')).toHaveCount(0);
  });

  test("?shell=phone draws the phone table in any window", async ({ page }) => {
    await openTable(page, moment, "?shell=phone");
    await expect(page.locator('[data-layout="phone"]')).toBeVisible();
  });
});
