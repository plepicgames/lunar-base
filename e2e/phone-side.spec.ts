import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import * as choices from "./phone/choices.ts";
import { everyKind } from "./phone/decisions.ts";
import { late, openLobby, openTable, over, waitingOn, type Moment } from "./phone/games.ts";
import { SIDES, clock, middles } from "./phone/touch.ts";

// A phone on its side: the Base on the left, all that is pressed on the right. The prompt's
// buttons lie where a sheet has its title there, so each control that opens or closes something
// is tapped twice with a prompt that sends under it. The places alone keep those taps apart; the
// waits of the buttons are tested where places do meet (phone-decide, phone-choices).

let four: Moment;
let ended: Moment;
test.beforeAll(async () => {
  four = await late();
  ended = await over();
});

const kind = (name: string) => {
  const found = everyKind(four).find((asking) => asking.kind === name);
  if (found === undefined) throw new Error(name);
  return found.moment;
};

const dialog = (page: Page) => page.getByRole("dialog");
const stage = (page: Page) => page.getByTestId("phone-stage");
const bar = (page: Page) => page.getByRole("navigation", { name: "Table" });
const hand = (page: Page) => page.getByRole("list", { name: "Your hand" });
const prompt = (page: Page) => page.getByRole("region", { name: /decision/i });

async function boxOf(target: Locator) {
  const box = await target.boundingBox();
  if (box === null) throw new Error("not drawn");
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}

/** What leaves the game or answers a decision. */
const sent = (server: { readonly sent: readonly { readonly type: string }[] }) =>
  server.sent.filter(({ type }) => type === "game.decide" || type === "game.leave");

for (const [width, height] of SIDES) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("the Base is on the left, the prompt, the hand, the bar and each sheet on the right", async ({
      page,
    }) => {
      const server = await openTable(page, four);
      const base = await boxOf(stage(page));
      const table = await boxOf(bar(page));
      expect(table.bottom).toBeLessThanOrEqual(height);
      for (const target of [prompt(page), hand(page), bar(page)]) {
        expect((await boxOf(target)).x).toBeGreaterThanOrEqual(base.right);
      }
      // Whose Base it is, in one line above the cards.
      expect((await boxOf(page.getByRole("heading", { level: 2 }))).height).toBeLessThan(30);
      // Each card of the hand is whole: it can be read, not only recognised.
      await expect(hand(page).getByRole("button").first()).toBeInViewport({ ratio: 1 });
      await bar(page).getByRole("button", { name: "More" }).tap();
      expect((await boxOf(dialog(page))).x).toBeGreaterThanOrEqual(base.right - 8);
      await dialog(page).getByRole("button", { name: "Close" }).tap();
      server.update(kind("build"));
      await hand(page)
        .getByRole("button", { name: /^J. Lagg Telescope/ })
        .tap();
      await dialog(page).getByRole("button", { name: "Build this Module" }).tap();
      const build = await boxOf(page.getByRole("region", { name: "Build" }));
      expect(build.x).toBeGreaterThanOrEqual(base.right);
      expect(table.y - build.bottom).toBeLessThan(12);
      const scrolls = await page.evaluate(() => [
        document.documentElement.scrollHeight - innerHeight,
        document.documentElement.scrollWidth - innerWidth,
      ]);
      expect(scrolls).toEqual([0, 0]);
    });

    test("a double tap on what opens or closes a sheet or the reader never sends", async ({
      page,
    }) => {
      test.slow();
      await clock.hold(page);
      const server = await openTable(page, waitingOn(four, 1));
      await clock.still(page);
      const clear = async () => {
        while ((await dialog(page).count()) > 0) await page.keyboard.press("Escape");
        await clock.wait(page, 700);
      };
      const openers: Record<string, Locator> = {
        Supply: bar(page).getByRole("button", { name: /Supply/ }),
        Discard: bar(page).getByRole("button", { name: /Discard/ }),
        Log: bar(page).getByRole("button", { name: "Log" }),
        More: bar(page).getByRole("button", { name: "More" }),
        "a card of the hand": hand(page).getByRole("button").nth(2),
        "a card of the Base": stage(page).locator('[data-instance="c1"]'),
      };
      for (const [asked, moment] of [
        ["Do not Build", kind("build")],
        ["Choose…", choices.order(four)],
        ["Back to lobby", ended],
      ] as const) {
        await clear();
        server.update(moment);
        await expect(prompt(page), asked).toContainText(asked);
        for (const [name, opener] of Object.entries(openers)) {
          await clear();
          const [spot] = await middles(opener);
          await opener.tap({ force: true });
          await expect(dialog(page), name).toHaveCount(1);
          const closes = await middles(dialog(page).getByRole("button", { name: "Close" }));
          expect(closes.length, name).toBeGreaterThan(0);
          for (const wait of [250, 640]) {
            const what = `${asked}, ${name}, ${String(wait)} ms`;
            await clear();
            await page.touchscreen.tap(spot.x, spot.y);
            await clock.wait(page, wait);
            await page.touchscreen.tap(spot.x, spot.y);
            expect(sent(server), `${what}, opens`).toEqual([]);
            for (const { x, y } of closes) {
              await clear();
              await opener.tap({ force: true });
              await expect(dialog(page), what).toHaveCount(1);
              await clock.wait(page, 700);
              await page.touchscreen.tap(x, y);
              await expect(dialog(page), what).toHaveCount(0);
              await clock.wait(page, wait);
              await page.touchscreen.tap(x, y);
              await clock.wait(page, 30);
              expect(sent(server), `${what}, closes`).toEqual([]);
            }
          }
        }
      }
    });

    test("nothing to press lies under the notch or the home bar", async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      const insets = { left: 47, right: 47, bottom: 21, top: 0 };
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
      const clear = async (where: string, scrolls = false) => {
        const controls = page.locator("button:visible, input:visible, a:visible, [role=tab]");
        const outside = await controls.evaluateAll(
          (all, [right, bottom, scrolls]) =>
            all.flatMap((one) => {
              const box = one.getBoundingClientRect();
              const x = box.x + box.width / 2;
              const y = box.y + box.height / 2;
              // A card of the hand, of a sheet or of a Base beyond the edge is swiped into view.
              if (one.closest("ul, ol, [data-testid=phone-stage]") !== null) return [];
              const below = !(scrolls as boolean) && box.bottom > (bottom as number) + 0.5;
              const out = box.x < 46.5 || box.right > (right as number) + 0.5 || below;
              return out ? [`${one.textContent} ${String(x)},${String(y)}`] : [];
            }),
          [width - 47, height - 21, scrolls] as const,
        );
        expect(outside, where).toEqual([]);
      };
      const server = await openLobby(page, []);
      await clear("Name", true);
      await page.getByRole("textbox", { name: "Name" }).fill("Ann");
      await page.getByRole("button", { name: "Enter the lobby" }).click();
      await expect(page.getByRole("button", { name: "Create game" })).toBeAttached();
      await clear("Lobby", true);
      server.update(kind("build"));
      await expect(prompt(page)).toContainText("Do not Build");
      await clear("the table");
      await bar(page).getByRole("button", { name: "More" }).tap();
      await clear("More");
      await dialog(page).getByRole("button", { name: "Close" }).tap();
      await hand(page).getByRole("button").first().tap();
      await clear("the reader");
    });
  });
}
