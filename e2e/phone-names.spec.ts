import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import * as choices from "./phone/choices.ts";
import { ended, six, type Moment } from "./phone/games.ts";
import { PHONES } from "./phone/touch.ts";
import { openTable, type FakeServer } from "./server.ts";

// Players may share a name: "Bot 3 (seat 2)" and "Bot 3 (seat 3)". Whatever is cut of such a name
// on a phone, its seat is drawn whole, and what
// stands behind it, also after the longest name of 20 letters.

let game: Moment;
test.beforeAll(async () => {
  game = await six();
});

const allNamed = (name: string, { view, events }: Moment): Moment => ({
  view: { ...view, players: view.players.map((player) => ({ ...player, name })) },
  events,
});

/**
 * What must stay of the names that are drawn: how many seats, and which of the words that are no
 * part of the name itself, such as "(seat 3)", "(you)" or "’s Base · Station", something cuts.
 */
const kept = (page: Page) =>
  page.locator("[data-run]").evaluateAll((all) => {
    const stays = all.filter(
      (run) =>
        run.checkVisibility() &&
        run.textContent !== "" &&
        (run.matches("[data-key]") || !run.parentElement?.matches("[data-short-name]")),
    );
    const cut = stays.filter((run) => {
      const { left, right } = run.getBoundingClientRect();
      for (let box = run.parentElement; box !== null; box = box.parentElement) {
        if (getComputedStyle(box).overflowX === "visible") continue;
        const around = box.getBoundingClientRect();
        if (left < around.left - 0.5 || right > around.right + 0.5) return true;
      }
      return left < 0 || right > window.innerWidth;
    });
    const seats = stays.filter((run) => run.matches("[data-key]")).length;
    return { seats, cut: cut.map((run) => run.textContent) };
  });

for (const [width, height] of PHONES) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    for (const name of ["Bot 3", "Commander Moonwalker"]) {
      test(`the seat behind "${name}" is never cut`, async ({ page }) => {
        const server: FakeServer = await openTable(page, allNamed(name, game));
        // Six tabs, then the header of another player's Base too.
        const table = async (more: number) => {
          await expect.poll(() => kept(page)).toEqual({ seats: 6 + more, cut: [] });
        };
        await table(0);
        await page.getByRole("tab").nth(3).tap();
        await expect(page.getByRole("heading", { level: 2 })).toHaveText(`${name} (seat 4)’s Base`);
        await table(1);
        await page.getByTestId("phone-stage").getByRole("button").first().press("Enter");
        const reader = page.getByRole("dialog").getByRole("banner").getByRole("paragraph");
        await expect(reader).toHaveText(`${name} (seat 4)’s Base · Station`);
        await expect.poll(async () => (await kept(page)).cut, "reader").toEqual([]);
        await page.keyboard.press("Escape");
        const sheets = [
          ["g2", choices.target(game), "Choose a player"],
          ["g3", choices.flip(game, 2), "Flip Stations"],
          ["g4", choices.exchange(game), "Exchange Stations"],
          ["g5", ended(game), `${name} (seat 2) wins`],
        ] as const;
        for (const [id, moment, title] of sheets) {
          server.update(allNamed(name, moment), id);
          const dialog = page.getByRole("dialog", { name: title });
          await expect(dialog).toBeVisible();
          await expect(dialog.locator("[data-key]").first()).toBeVisible();
          await expect.poll(async () => (await kept(page)).cut, title).toEqual([]);
          // The exchange has no row of your own.
          await expect(dialog.getByText("(you)", { exact: true })).toHaveCount(id === "g4" ? 0 : 1);
        }
      });
    }
  });
}
