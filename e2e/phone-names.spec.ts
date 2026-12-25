import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import * as choices from "./phone/choices.ts";
import { ended, openTable, six, type FakeServer, type Moment } from "./phone/games.ts";
import { PHONES } from "./phone/touch.ts";

// Players may share a name: "Bot 3 (seat 2)" and "Bot 3 (seat 3)". Whatever is cut of such a name
// on a phone, its seat is drawn whole, also behind the longest name of 20 letters.

let game: Moment;
test.beforeAll(async () => {
  game = await six();
});

const allNamed = (name: string, { view, events }: Moment): Moment => ({
  view: { ...view, players: view.players.map((player) => ({ ...player, name })) },
  events,
});

/** The seats of names that are drawn, and which of them something cuts at a side. */
const seats = (page: Page) =>
  page.locator("[data-name-seat]").evaluateAll((all) => {
    const drawn = all.filter((seat) => seat.checkVisibility());
    const cut = drawn.filter((seat) => {
      const { left, right } = seat.getBoundingClientRect();
      for (let box = seat.parentElement; box !== null; box = box.parentElement) {
        if (getComputedStyle(box).overflowX === "visible") continue;
        const around = box.getBoundingClientRect();
        if (left < around.left - 0.5 || right > around.right + 0.5) return true;
      }
      return left < 0 || right > window.innerWidth;
    });
    return { drawn: drawn.length, cut: cut.map((seat) => seat.parentElement?.textContent) };
  });

for (const [width, height] of PHONES) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    for (const name of ["Bot 3", "Commander Moonwalker"]) {
      test(`the seat behind "${name}" is never cut`, async ({ page }) => {
        const server: FakeServer = await openTable(page, allNamed(name, game));
        // Six tabs, then the header of another player's Base too.
        const table = async (more: number) => {
          await expect.poll(() => seats(page)).toEqual({ drawn: 6 + more, cut: [] });
        };
        await table(0);
        await page.getByRole("tab").nth(3).tap();
        await expect(page.getByRole("heading", { level: 2 })).toHaveText(`${name} (seat 4)’s Base`);
        await table(1);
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
          await expect(dialog.locator("[data-name-seat]").first()).toBeVisible();
          await expect.poll(async () => (await seats(page)).cut, title).toEqual([]);
        }
      });
    }
  });
}
