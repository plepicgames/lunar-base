import type { Page } from "@playwright/test";
import type { GameView } from "../src/protocol/messages.ts";
import { player } from "../src/client/testing/view-fixture.ts";
import { cardName } from "../src/client/cards.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import { engineSupplyChange } from "./mobile/engine-game.ts";
import {
  boxOf,
  firstReachablePoint,
  showPane,
  showTable,
  tableView,
  touchAndHold,
  update,
  waitForTwoFrames,
} from "./mobile/table.ts";

// Row M17 of docs/working/mobile/plan.md: the table changes while a finger is down.

const decided = (sent: readonly { type: string }[]) =>
  sent.filter(({ type }) => type === "game.decide");

/** Longer than a held touch needs to open a card. */
const HELD_MS = 600;

const middleOf = async (page: Page, instance: string) => {
  const { left, top, right, bottom } = await boxOf(page.locator(`[data-card="${instance}"]`));
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
};

/** The card that a press at this point is on. */
const cardAt = async (page: Page, at: { x: number; y: number }) =>
  await page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-card]")?.dataset.card,
    at,
  );

for (const device of DEVICES.filter(({ name }) =>
  ["390x844", "568x320", "768x1024"].includes(name),
)) {
  test.describe(`a card of Supply that goes under the finger at ${device.name}`, () => {
    test.use(device.options);

    test("the card that takes its place neither answers nor opens", async ({ page }) => {
      const { before, after, events, place } = engineSupplyChange();
      const [gone, next] = [before.supply[place], after.supply[place]];
      const { sent, socket } = await showTable(page, before);
      await showPane(page, "Supply");
      const supply = page.getByRole("region", { name: "Supply" });
      const cards = supply.locator("[data-card]");
      let seq = 1;
      const draw = async (state: GameView, with_: readonly object[] = []) => {
        seq += 1;
        update(socket, seq, state, [...with_]);
        await expect(cards).toHaveCount(state.supply.length);
        await waitForTwoFrames(page);
      };

      for (const held of [false, true]) {
        await draw(before);
        const point = await middleOf(page, gone.instance);
        expect(await cardAt(page, point)).toBe(gone.instance);
        const lift = await touchAndHold(page, point);
        await draw(after, events);
        expect(await cardAt(page, point), "it lies under the finger").toBe(next.instance);
        if (held) await page.waitForTimeout(HELD_MS);
        await lift();
        await waitForTwoFrames(page);
        expect(decided(sent), held ? "held" : "a tap").toEqual([]);
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }

      // The next touch is a new one: it opens the card that is there now.
      const now = await middleOf(page, next.instance);
      await page.touchscreen.tap(now.x, now.y);
      const view = page.getByRole("dialog", { name: cardName(next.cardId), exact: true });
      await expect(view).toBeVisible();
      expect(decided(sent)).toEqual([]);
    });
  });
}

test.describe("what else changes under the finger", () => {
  test.use(DEVICES.filter(({ name }) => name === "768x1024")[0].options);

  const ask = (id: string, kind: string, options: object[]): GameView["pending"] =>
    ({ id, seat: 0, kind, options }) as GameView["pending"];

  test("a card of the hand, a Module, the top of a pile and a choice", async ({ page }) => {
    const { sent, socket } = await showTable(page, tableView(2, { pending: null }));
    let seq = 1;
    const draw = async (state: Partial<GameView>) => {
      seq += 1;
      update(socket, seq, tableView(2, { pending: null, ...state }));
      await waitForTwoFrames(page);
    };
    /** Puts a finger down, changes the table under it and lifts it. */
    const change = async (
      at: { x: number; y: number } | null,
      state: Partial<GameView>,
      what: string,
      held = false,
    ) => {
      if (at === null) throw new Error(`${what} cannot be reached`);
      const lift = await touchAndHold(page, at);
      await draw(state);
      if (held) await page.waitForTimeout(HELD_MS);
      await lift();
      await waitForTwoFrames(page);
      expect.soft(decided(sent), what).toEqual([]);
      sent.length = 0;
    };
    const dialogs = page.getByRole("dialog");

    const hand = (instance: string, cardId: string) => ({ hand: [{ instance, cardId }] });
    await draw(hand("h0", "mod-depot"));
    await change(
      await middleOf(page, "h0"),
      {
        ...hand("h9", "mod-fusion-reactor"),
        pending: ask("d5", "discard", [{ id: "h9", label: "Discard Fusion Reactor", card: "h9" }]),
      },
      "the hand",
    );
    await expect.soft(dialogs, "the hand").toHaveCount(0);

    const withModule = (instance: string, cardId: string) => {
      const module = { instance, cardId, x: 1, y: 0, q: 0 as const };
      const { base } = player(1);
      return {
        players: [player(0), player(1, { base: { ...base, modules: [module] } })],
        pending: ask(`steal-${instance}`, "steal_module", [
          { id: instance, label: `Steal ${cardId}`, card: instance, target: 1 },
        ]),
      };
    };
    await draw(withModule("m1", "mod-depot"));
    const module = page.getByRole("region", { name: "Base", exact: true });
    await module.getByRole("button", { name: "Steal mod-depot" }).scrollIntoViewIfNeeded();
    await change(
      await firstReachablePoint(module.getByRole("button", { name: "Steal mod-depot" })),
      withModule("m2", "mod-fusion-reactor"),
      "a Module",
    );
    await expect.soft(dialogs, "a Module").toHaveCount(0);

    const choice = (id: string) => ({
      pending: ask(
        id,
        "choose_one",
        ["Now", "Later"].map((label, i) => ({ id: String(i), label, card: "h0" })),
      ),
    });
    // The same buttons ask the next question.
    await draw(choice("d7"));
    const now = page.getByRole("button", { name: "Now" });
    const at = await firstReachablePoint(now);
    await change(at, choice("d8"), "a choice that becomes the next one");
    await draw({});
    await expect(dialogs).toHaveCount(0);
    await change(at, choice("d9"), "a choice that opens under the finger");
    await expect(now).toBeVisible();
    await now.tap();
    await expect.poll(() => decided(sent), "a new touch answers").toHaveLength(1);
    sent.length = 0;

    // One element shows whatever card is on top.
    const deckTop = (cardId: string) => ({ deckTop: { instance: cardId, cardId } });
    for (const held of [false, true]) {
      await draw(deckTop("mod-depot"));
      const top = page.locator('[data-pile="deck"]').getByRole("button");
      await change(await firstReachablePoint(top), deckTop("mod-fusion-reactor"), "a pile", held);
      await expect.soft(dialogs, "the top of the Deck").toHaveCount(0);
    }
  });
});
