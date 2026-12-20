import type { CDPSession, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { early, late, openTable, waitingOn, type Moment } from "./phone/games.ts";

// Row P1 of docs/working/mobile-take2/plan.md: the phone table shows a game.
// What a tap, a swipe and a pinch do, and that none of them sends.

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

interface Finger {
  readonly x: number;
  readonly y: number;
  readonly id: number;
}

/** Fingers on the screen through the browser's touch input, as a phone sends them. */
class Touch {
  private readonly cdp: CDPSession;
  private readonly page: Page;

  private constructor(page: Page, cdp: CDPSession) {
    this.page = page;
    this.cdp = cdp;
  }

  static async on(page: Page): Promise<Touch> {
    return new Touch(page, await page.context().newCDPSession(page));
  }

  /**
   * Fingers lift. Chromium takes a tap that comes at once after a fast drag for the end of a
   * fling and sends no click; a person's next tap comes later.
   */
  async lift() {
    // The fingers rest a moment first, so they lift with no speed to fling.
    await this.page.waitForTimeout(100);
    await this.send("touchEnd", []);
    await this.page.waitForTimeout(600);
  }

  async send(type: "touchStart" | "touchMove" | "touchEnd", fingers: readonly Finger[]) {
    await this.cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [...fingers] });
  }

  /** One finger from `from` to `to` in steps, lifted unless `hold`. */
  async drag(from: Finger, to: { x: number; y: number }, hold = false) {
    await this.send("touchStart", [from]);
    for (let step = 1; step <= 6; step += 1) {
      const x = from.x + ((to.x - from.x) * step) / 6;
      const y = from.y + ((to.y - from.y) * step) / 6;
      await this.send("touchMove", [{ ...from, x, y }]);
    }
    if (!hold) await this.lift();
  }

  /** Two fingers either side of `centre`, from `from` apart to `to` apart. */
  async pinch(centre: { x: number; y: number }, from: number, to: number) {
    const at = (gap: number): Finger[] => [
      { x: centre.x - gap / 2, y: centre.y, id: 1 },
      { x: centre.x + gap / 2, y: centre.y, id: 2 },
    ];
    await this.send("touchStart", at(from));
    for (let step = 1; step <= 8; step += 1) {
      await this.send("touchMove", at(from + ((to - from) * step) / 8));
    }
    await this.lift();
  }
}

async function stageCentre(page: Page) {
  const box = await page.getByTestId("phone-stage").boundingBox();
  if (box === null) throw new Error("the stage is not drawn");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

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
    await expect(tabs.first()).toHaveAccessibleName(/^Ann \(you\)/);
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    await expect(title(page)).toHaveText("Your Base");
    await expect(page.getByRole("region", { name: "Your decision" })).toContainText(
      "Your turn: main action",
    );
    const hand = page.getByRole("list", { name: "Your hand" }).getByRole("listitem");
    await expect(hand).toHaveCount(5);
    await expect(hand.first()).toContainText("Runaway Bureaucracy");
  });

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
    await touch.drag({ ...centre, id: 1 }, { x: centre.x - 150, y: centre.y + 10 });
    await expect(title(page)).toHaveText("Bea’s Base");
    await touch.drag({ ...centre, id: 1 }, { x: centre.x - 150, y: centre.y });
    await expect(title(page)).toHaveText("Cy’s Base");
    await touch.drag({ ...centre, id: 1 }, { x: centre.x + 150, y: centre.y });
    await expect(title(page)).toHaveText("Bea’s Base");
  });

  test("a short drag or an up and down drag turns nothing", async ({ page }) => {
    await openTable(page, moment);
    const touch = await Touch.on(page);
    const centre = await stageCentre(page);
    await touch.drag({ ...centre, id: 1 }, { x: centre.x - 40, y: centre.y });
    await touch.drag({ ...centre, id: 1 }, { x: centre.x + 10, y: centre.y - 150 });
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
    await touch.lift();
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
      await touch.lift();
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
    for (const card of await stage.locator("[data-instance]").all()) {
      await card.tap({ force: true });
    }
    for (const card of await page.getByRole("listitem").all()) await card.tap();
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
