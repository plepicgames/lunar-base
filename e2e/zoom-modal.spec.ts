import type { GameView } from "../src/protocol/messages.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES, TABLET_ON_ITS_SIDE } from "./mobile/devices.ts";
import {
  boxOf,
  firstReachablePoint,
  outsideWindow,
  showPane,
  showTable,
  tableView,
  update,
  waitForTwoFrames,
} from "./mobile/table.ts";

// Row M15 of docs/working/mobile/plan.md: what a modal zoom view keeps from the table and gives back.

const named = (name: string) => DEVICES.filter((each) => each.name === name)[0];
const decided = (sent: readonly { type: string }[]) =>
  sent.filter(({ type }) => type === "game.decide");

const DRAFT: GameView["pending"] = {
  id: "d4",
  seat: 0,
  kind: "draft",
  options: ["s0", "s1", "s2", "s3", "s4"].map((card) => ({
    id: card,
    label: "Draft Depot",
    card,
  })),
};

test.describe("a view opened by the space bar, and a mouse", () => {
  test.use(named("1280x800").options);

  test("no press goes through it, and only a press outside closes it", async ({ page }) => {
    const { sent } = await showTable(page, tableView(2, { pending: DRAFT }));
    const card = page.getByRole("region", { name: "Your hand" }).getByRole("button").first();
    await card.focus();
    await page.keyboard.press("Space");
    const view = page.getByRole("dialog", { name: "Depot" });
    await expect(view).toHaveAttribute("aria-modal", "true");

    const image = await boxOf(view.locator("img"));
    const middles = (await page.getByRole("button", { name: "Draft Depot" }).all()).map(
      async (each) => {
        const { left, top, right, bottom } = await boxOf(each);
        return { x: (left + right) / 2, y: (top + bottom) / 2 };
      },
    );
    const under = (await Promise.all(middles)).find(
      ({ x, y }) => x > image.left && x < image.right && y > image.top && y < image.bottom,
    );
    if (under === undefined) throw new Error("no card of Supply lies under the view");
    await page.mouse.click(under.x, under.y);
    await waitForTwoFrames(page);
    expect(decided(sent)).toEqual([]);
    await expect(view).toBeVisible();

    await page.mouse.click(4, 4);
    await expect(view).toHaveCount(0);
    expect(decided(sent)).toEqual([]);
    await expect(card).toBeFocused();
  });

  test("a mouse that rests on the card or leaves it changes nothing", async ({ page }) => {
    await showTable(page, tableView(2, { pending: DRAFT }));
    const card = page.getByRole("region", { name: "Your hand" }).getByRole("button").first();
    const view = page.getByRole("dialog", { name: "Depot" });
    const point = await firstReachablePoint(card);
    if (point === null) throw new Error("no card of the hand can be reached");

    await card.focus();
    await page.keyboard.press("Space");
    await page.mouse.move(point.x, point.y);
    await page.waitForTimeout(700);
    await expect(view).toHaveAttribute("aria-modal", "true");
    await page.mouse.move(4, 4);
    await waitForTwoFrames(page);
    await expect(view).toHaveAttribute("aria-modal", "true");
    await page.keyboard.press("Escape");
    await expect(view).toHaveCount(0);

    // The mouse still rests on the card when Escape closes the view.
    await page.mouse.move(point.x, point.y);
    await expect(view).toBeVisible();
    await card.focus();
    await page.keyboard.press("Space");
    await expect(view).toHaveAttribute("aria-modal", "true");
    await page.waitForTimeout(200);
    await expect(view).toHaveAttribute("aria-modal", "true");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(700);
    await expect(view).toHaveCount(0);
  });
});

test.describe("the keys of Help behind an open card", () => {
  test.use(named("1280x800").options);

  test("do nothing, and the card of the hand has the focus again", async ({ page }) => {
    const { socket } = await showTable(page, tableView(2));
    const card = page.getByRole("region", { name: "Your hand" }).getByRole("button").first();
    const help = page.getByRole("dialog", { name: "Rulebook help" });
    await card.focus();
    await page.keyboard.press("Space");
    await expect(page.getByRole("dialog", { name: "Depot" })).toBeVisible();
    await page.keyboard.press("?");
    await waitForTwoFrames(page);
    await expect.soft(help).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect.soft(card).toBeFocused();

    await card.focus();
    await page.keyboard.press("?");
    await expect(help).toBeVisible();
    socket.send(JSON.stringify({ type: "server.restart" }));
    await expect(page.getByRole("button", { name: "Start again" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await waitForTwoFrames(page);
    await expect(page.getByAltText("Rulebook page 4")).toBeVisible();
  });
});

test.describe("the cards of a dialog that asks", () => {
  test.use(named("390x844").options);

  test("each can be examined, and that sends nothing", async ({ page }) => {
    const ask = (kind: string) => ({
      pending: {
        id: kind,
        seat: 0,
        kind,
        options: ["Now", "Later"].map((label, i) => ({ id: String(i), label, card: "h0" })),
      },
      play: [{ instance: "p0", cardId: "mod-depot" }],
    });
    const { sent, socket } = await showTable(page, tableView(2));
    for (const [i, kind] of ["choose_one", "defer", "defence"].entries()) {
      update(socket, i + 2, tableView(2, ask(kind)));
      const asked = page.getByRole("dialog").filter({ hasText: "Now" });
      await expect(asked).toHaveAccessibleName(/: Depot$/);
      await expect(asked.getByRole("button", { name: "Now" }), kind).toBeFocused();
      const card = asked.getByRole("img", { name: "Depot" });
      await card.tap();
      const view = page.getByRole("dialog", { name: "Depot", exact: true });
      await expect(view.locator("img"), kind).toHaveAttribute("src", /w591/);
      await expect(view.getByRole("button", { name: "Now" })).toHaveCount(0);
      await view.getByRole("button", { name: "Close" }).tap();
      await expect(view).toHaveCount(0);
      await expect(asked.getByRole("button", { name: "Depot" })).toBeFocused();
      expect(decided(sent), kind).toEqual([]);
    }
  });
});

test.describe("a card at full width on a tablet that is turned", () => {
  test.use(named("768x1024").options);

  test("is the whole card beside its text again", async ({ page }) => {
    await showTable(page, tableView(2));
    await page.getByRole("region", { name: "Supply" }).getByRole("button").first().tap();
    const view = page.getByRole("dialog", { name: "Depot" });
    await view.locator("img").tap();
    await expect(view.getByRole("button", { pressed: true })).toBeVisible();
    await page.setViewportSize(TABLET_ON_ITS_SIDE.options.viewport);
    await expect(view).toHaveAttribute("data-viewport", "wide");
    await expect(view.locator("p").first()).toBeVisible();
    const image = await boxOf(view.locator("img"));
    expect(outsideWindow(page, { view: await boxOf(view), image })).toEqual([]);
  });
});

test.describe("a view whose card went out of view", () => {
  test.use(named("390x844").options);

  test("gives the focus to the decision that moved the pane", async ({ page }) => {
    const { socket } = await showTable(page, tableView(2, { pending: null }));
    await showPane(page, "Supply");
    await page.getByRole("region", { name: "Supply" }).getByRole("button").first().tap();
    const view = page.getByRole("dialog", { name: "Depot" });
    await expect(view).toBeVisible();
    update(socket, 2, tableView(2));
    await expect(page.getByRole("tab", { name: "Base", selected: true })).toBeAttached();
    await view.getByRole("button", { name: "Close" }).tap();
    await expect(view).toHaveCount(0);
    const bar = page.getByRole("region", { name: "Your decision" });
    await expect(bar.getByRole("button").first()).toBeFocused();
  });
});
