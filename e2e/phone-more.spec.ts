import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import * as choices from "./phone/choices.ts";
import { everyKind } from "./phone/decisions.ts";
import { late, openHeld, over, six, waitingOn, type Moment } from "./phone/games.ts";
import { PHONES, clock, middles, tapOutside } from "./phone/touch.ts";

// The bar, Log, More, Leave game and the result on the phone table, pressed by touch. In all but
// the last group the page's clock is held still, so the time between two taps is exact.

let four: Moment;
let ended: Moment;
let agent: Moment;
test.beforeAll(async () => {
  four = await late();
  ended = await over();
  const asked = everyKind(four).find(({ kind }) => kind === "agent");
  if (asked === undefined) throw new Error("no Agent to play");
  agent = asked.moment;
});

const dialog = (page: Page) => page.getByRole("dialog").last();
const title = (page: Page) => dialog(page).getByRole("heading", { level: 2 });
const bar = (page: Page) => page.getByRole("navigation", { name: "Table" });
const button = (page: Page, name: string | RegExp) =>
  dialog(page).getByRole("button", { name, exact: true });

/** Opens More. Nothing moves with the clock held, so the tap need not wait until all is still. */
const more = async (page: Page) => {
  await bar(page).getByRole("button", { name: "More" }).tap({ force: true });
  await expect(title(page)).toHaveText("Game");
  await clock.wait(page, 700);
};

for (const [width, height] of PHONES) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    /** What a double tap may fall on: how the screen opens, its controls, and the fewest there are. */
    const screens: Record<string, (page: Page) => readonly [() => Promise<void>, Locator, number]> =
      {
        "the bar and the prompt": (page) => [
          async () => {},
          page.locator("nav button").or(page.getByRole("region").getByRole("button")),
          5,
        ],
        "the Log": (page) => [
          async () => {
            await bar(page).getByRole("button", { name: "Log" }).tap({ force: true });
            await expect(title(page)).toHaveText("Log");
            await clock.wait(page, 700);
          },
          dialog(page).getByRole("button"),
          3,
        ],
        More: (page) => [() => more(page), dialog(page).getByRole("button"), 3],
        "the report links": (page) => [() => more(page), dialog(page).getByRole("link"), 2],
      };
    for (const [where, screen] of Object.entries(screens)) {
      test(`a double tap on any control of ${where} sends and leaves nothing`, async ({ page }) => {
        const server = await openHeld(page, waitingOn(four, 1));
        const quiet = server.sent.length;
        // A report link opens another site in a tab of its own, which takes long. The app has the
        // press before this listener does; only the tab stays away.
        await page.evaluate(() => {
          window.addEventListener("click", (event) => {
            if ((event.target as Element).closest("a[target=_blank]") === null) return;
            event.preventDefault();
            document.body.dataset["links"] = String(
              Number(document.body.dataset["links"] ?? 0) + 1,
            );
          });
        });
        const closeAll = async () => {
          while ((await page.getByRole("dialog").count()) > 0) await page.keyboard.press("Escape");
          await clock.wait(page, 700);
        };
        const [opens, controls, least] = screen(page);
        await opens();
        const all = await middles(controls, true);
        expect(all.length).toBeGreaterThanOrEqual(least);
        // The lines of the Log are alike: Close, the first in view and the last.
        const spots = where === "the Log" ? [...all.slice(0, 2), ...all.slice(-1)] : all;
        await closeAll();
        for (const wait of [60, 450, 640]) {
          for (const { x, y } of spots) {
            await opens();
            await page.touchscreen.tap(x, y);
            await clock.wait(page, wait);
            await page.touchscreen.tap(x, y);
            await clock.wait(page, 700);
            await expect(page.locator('[data-layout="phone"]')).toBeAttached();
            await closeAll();
          }
        }
        expect(server.sent.length).toBe(quiet);
        const links = await page.evaluate(() => Number(document.body.dataset["links"] ?? 0));
        if (where === "the report links") expect(links).toBeGreaterThanOrEqual(spots.length * 3);
      });
    }

    test("a second tap where a sheet opened or closed never reaches Leave game or Help", async ({
      page,
    }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      const quiet = server.sent.length;
      const [button0] = await middles(bar(page).getByRole("button", { name: "More" }));
      for (const at of [60, 350, 640]) {
        await page.touchscreen.tap(button0.x, button0.y);
        await clock.wait(page, at);
        await page.touchscreen.tap(button0.x, button0.y);
        await expect(page.getByRole("dialog"), `${String(at)} ms`).toHaveCount(1);
        await expect(title(page)).toHaveText("Game");
        // The reader over More closes under a finger that taps again on every place of the foot.
        await clock.wait(page, 700);
        const foot = await middles(
          dialog(page).getByRole("button", { name: /^(Leave game|Rules help)$/ }),
        );
        expect(foot).toHaveLength(2);
        for (const { x, y } of foot) {
          await dialog(page)
            .getByRole("region", { name: "Influences in this game" })
            .getByRole("button")
            .first()
            .tap();
          await expect(page.getByRole("dialog")).toHaveCount(2);
          await page.keyboard.press("Escape");
          await clock.wait(page, at);
          await page.touchscreen.tap(x, y);
          await expect(page.getByRole("dialog")).toHaveCount(1);
          await clock.wait(page, 700);
        }
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }
      expect(server.sent.length).toBe(quiet);
    });

    test("a second tap where the reader closed opens nothing from the bar", async ({ page }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      const quiet = server.sent.length;
      const cards = page.getByRole("list", { name: "Your hand" }).getByRole("button");
      for (const at of [30, 120, 390]) {
        await cards.first().tap();
        await expect(page.getByRole("dialog")).toHaveCount(1);
        const [{ x, y }] = (await middles(button(page, "Close"))).slice(-1);
        // Where the finger was, and on each button of the bar.
        const spots = [{ x, y }, ...(await middles(bar(page).getByRole("button")))];
        await page.touchscreen.tap(x, y);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await clock.wait(page, at);
        const under = await page.evaluate(
          (spot) => document.elementFromPoint(spot.x, spot.y)?.closest("nav") !== null,
          { x, y },
        );
        for (const spot of under ? spots : spots.slice(1)) {
          await page.touchscreen.tap(spot.x, spot.y);
        }
        await page.waitForTimeout(40);
        await expect(page.getByRole("dialog"), `${String(at)} ms`).toHaveCount(0);
        await clock.wait(page, 400);
      }
      await bar(page)
        .getByRole("button", { name: /^Discard/ })
        .tap();
      await expect(title(page)).toHaveText(/^Discard/);
      expect(server.sent.length).toBe(quiet);
    });

    test("Leave game asks in another place, and sends game.leave once", async ({ page }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      const leaves = () => server.sent.filter(({ type }) => type === "game.leave");
      await more(page);
      const first = await button(page, "Leave game").boundingBox();
      await button(page, "Leave game").tap();
      await expect(title(page)).toHaveText("Leave game?");
      const second = await button(page, "Leave game").boundingBox();
      const stay = await button(page, "Stay").boundingBox();
      if (first === null || second === null || stay === null) throw new Error("not drawn");
      // Above the first press, or beside it on a phone on its side.
      for (const { x, y, width: wide, height: high } of [second, stay]) {
        expect(Math.max(first.x - x - wide, first.y - y - high)).toBeGreaterThan(48);
      }
      await clock.wait(page, 690);
      await page.touchscreen.tap(second.x + second.width / 2, second.y + second.height / 2);
      expect(leaves()).toEqual([]);
      await button(page, "Stay").tap();
      await expect(title(page)).toHaveText("Game");
      await button(page, "Leave game").tap();
      await clock.wait(page, 700);
      await button(page, "Leave game").tap();
      await clock.wait(page, 700);
      expect(leaves()).toHaveLength(1);
      await expect(button(page, "Leave game")).toBeDisabled();
    });

    test("Help opens and closes by touch, and turns its pages", async ({ page }) => {
      await openHeld(page, waitingOn(four, 1));
      await more(page);
      await button(page, "Rules help").tap();
      await expect(title(page)).toHaveText("Rulebook help");
      for (const control of await dialog(page).getByRole("button").all()) {
        const box = await control.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      await button(page, "Next").tap();
      await expect(dialog(page).getByText(/2 of \d/)).toBeVisible();
      await button(page, "Close").tap();
      await expect(title(page)).toHaveText("Game");
    });

    test("the Log shows its newest line, and a card's name in it opens the reader", async ({
      page,
    }) => {
      await openHeld(page, waitingOn(four, 1));
      await clock.wait(page, 700);
      await page.getByRole("region", { name: "Decision" }).getByRole("button").first().tap();
      await expect(title(page)).toHaveText("Log");
      await clock.wait(page, 700);
      const lines = dialog(page).getByRole("listitem");
      await expect(lines.last()).toBeInViewport({ ratio: 1 });
      const named = dialog(page).locator("[data-named]").last();
      const name = await named.innerText();
      await named.tap();
      await expect(title(page)).toHaveText(name);
      await expect(page.locator("[data-commit]")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(title(page)).toHaveText("Log");
      await expect(lines.last()).toBeInViewport({ ratio: 1 });
    });

    // Twenty-three events are a round of the table; six fit every sheet.
    for (const count of [23, 6]) {
      test(`the Log opens where the ${String(count)} events since your last choice begin`, async ({
        page,
      }) => {
        const [before, after] = choices.lately(agent, count);
        const server = await openHeld(page, before);
        await clock.wait(page, 700);
        await page.getByRole("button", { name: "Go on to the Main Action" }).tap();
        server.update(after);
        await expect(page.getByRole("region", { name: "Decision", exact: true })).toBeVisible();
        await clock.wait(page, 700);
        await bar(page).getByRole("button", { name: "Log" }).tap();
        await expect(title(page)).toHaveText("Log");
        const divider = dialog(page).getByText("Since your last choice");
        await expect(divider).toBeInViewport({ ratio: 1 });
        const lines = dialog(page).getByRole("listitem");
        const heading = await dialog(page).locator("header").boundingBox();
        const top = (await divider.boundingBox())?.y ?? NaN;
        const under = top - (heading?.y ?? NaN) - (heading?.height ?? NaN);
        // The label "more above" lies there, 24 px high.
        expect(under).toBeGreaterThanOrEqual(23);
        const end = await lines.last().evaluate((line) => {
          const body = line.closest("ol")?.parentElement;
          return body == null ? NaN : body.scrollHeight - body.scrollTop - body.clientHeight;
        });
        // At the top of the sheet, or the sheet is at its end.
        if (end > 1) expect(under).toBeLessThanOrEqual(25);
        else await expect(lines.last()).toBeInViewport({ ratio: 1 });
        // An update without a new line moves nothing.
        server.update({ ...after, view: { ...after.view, deck: 7 }, events: [] });
        await expect(page.locator("nav")).toBeAttached();
        await clock.wait(page, 100);
        expect((await divider.boundingBox())?.y).toBe(top);
        // The label says that more lies below, and is empty at the end.
        const below = dialog(page).getByText("Swipe up for more ↓");
        await expect(below).toBeVisible({ visible: end > 20 });
        await lines.last().evaluate((line) => {
          const body = line.closest("ol")?.parentElement;
          if (body != null) body.scrollTop = body.scrollHeight;
        });
        await expect(below).toHaveCount(0);
        await expect(lines.last()).toBeInViewport({ ratio: 1 });
      });
    }

    test("a Log that fitted when it opened follows its newest line as it grows", async ({
      page,
    }) => {
      const [before, after] = choices.lately(agent, 23);
      const server = await openHeld(page, { ...before, events: before.events.slice(0, 1) });
      await clock.wait(page, 700);
      await page.getByRole("button", { name: "Go on to the Main Action" }).tap();
      server.update({ ...after, events: after.events.slice(0, 1) });
      await expect(page.getByRole("region", { name: "Decision", exact: true })).toBeVisible();
      await clock.wait(page, 700);
      await bar(page).getByRole("button", { name: "Log" }).tap();
      await expect(dialog(page).getByText("Since your last choice")).toBeInViewport({ ratio: 1 });
      const lines = dialog(page).getByRole("listitem");
      await expect(lines).toHaveCount(2);
      server.update({ ...after, events: after.events.slice(1) });
      await expect(lines).toHaveCount(24);
      await expect(lines.last()).toBeInViewport({ ratio: 1 });
    });

    test("a Log 10 px above its end follows a new line, and one further up does not", async ({
      page,
    }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      await clock.wait(page, 700);
      await bar(page).getByRole("button", { name: "Log" }).tap();
      const lines = dialog(page).getByRole("listitem");
      const count = await lines.count();
      const rise = (px: number) =>
        lines.last().evaluate(async (line, by) => {
          const body = line.closest("ol")?.parentElement;
          if (body == null) return;
          body.scrollTop = body.scrollHeight - body.clientHeight - by;
          // The sheet hears of the scroll in the next frame.
          await new Promise((done) => {
            body.addEventListener("scroll", done, { once: true });
          });
        }, px);
      const more = { ...waitingOn(four, 1), events: [choices.naming(1, "drafted", "mod-depot")] };
      await rise(10);
      server.update(more);
      await expect(lines).toHaveCount(count + 1);
      await expect(lines.last()).toBeInViewport({ ratio: 1 });
      await rise(60);
      server.update(more);
      await expect(lines).toHaveCount(count + 2);
      await expect(lines.last()).not.toBeInViewport();
    });

    test("a full Log at its end follows each new line, as its oldest one goes", async ({
      page,
    }) => {
      const drafted = (cardId: string) => choices.naming(1, "drafted", cardId);
      const rows = Array.from({ length: 200 }, () => drafted("mod-depot"));
      const server = await openHeld(page, { ...waitingOn(four, 1), events: rows });
      await clock.wait(page, 700);
      await bar(page).getByRole("button", { name: "Log" }).tap();
      const lines = dialog(page).getByRole("listitem");
      await expect(lines.last()).toBeInViewport({ ratio: 1 });
      for (const [cardId, name] of [
        ["mod-oort-dome", "Oort Dome"],
        ["mod-bacon-printer", "Bacon Printer"],
        ["mod-struve-dome", "Struve Dome"],
        ["mod-oort-dome", "Oort Dome"],
      ]) {
        server.update({ ...waitingOn(four, 1), events: [drafted(cardId)] });
        await expect(lines.last()).toHaveText(`Bea drafted ${name}.`);
        await expect(lines).toHaveCount(200);
        // The browser may hold a place of its own choice in the frame after. The page's clock is still.
        await page.waitForTimeout(100);
        await expect(lines.last()).toBeInViewport({ ratio: 1 });
      }
    });

    test("an opponent's Influences never show before the result", async ({ page }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      const [yours, ...others] = four.view.players;
      const secret = /Influences? \d/;
      const words = async () => (await page.locator("body").innerText()).replaceAll("\n", " ");
      for (const player of others) {
        await page.getByRole("tab", { name: new RegExp(`^${player.name}`) }).tap();
        expect(await words(), player.name).not.toMatch(secret);
      }
      await bar(page).getByRole("button", { name: "Log" }).tap();
      expect(await words()).not.toMatch(/revealed/);
      await page.keyboard.press("Escape");
      await more(page);
      const rows = dialog(page).getByRole("list", { name: "Players" }).getByRole("listitem");
      await expect(rows).toHaveCount(4);
      await expect(rows.filter({ hasText: yours.name })).toContainText(/Influences \d\/4/);
      for (const player of others) {
        await expect(rows.filter({ hasText: player.name })).not.toContainText(secret);
      }
      await page.keyboard.press("Escape");
      server.update(ended);
      await expect(dialog(page).getByRole("region", { name: "Revealed Influences" })).toBeVisible();
    });

    test("the result is read, closed, opened again and left for the lobby", async ({ page }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      const leaves = () => server.sent.filter(({ type }) => type === "game.leave");
      server.update(ended);
      await expect(title(page)).toHaveText("Bea wins");
      // It came by itself: a tap already on its way neither closes it nor leaves.
      const spots = await middles(dialog(page).getByRole("button"));
      for (const wait of [60, 600]) {
        await clock.wait(page, wait);
        for (const { x, y } of spots) await page.touchscreen.tap(x, y);
      }
      await expect(title(page)).toHaveText("Bea wins");
      await clock.wait(page, 700);
      await button(page, "Explore the table").tap();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      // The prompt's own Back to lobby waits too.
      const decision = page.getByRole("region", { name: "Decision" });
      const [back] = await middles(decision.getByRole("button", { name: "Back to lobby" }));
      await clock.wait(page, 640);
      await page.touchscreen.tap(back.x, back.y);
      expect(leaves()).toEqual([]);
      await decision.getByRole("button", { name: "Show result" }).tap();
      await expect(title(page)).toHaveText("Bea wins");
      await clock.wait(page, 700);
      await button(page, "Back to lobby").tap();
      expect(leaves()).toHaveLength(1);
    });
  });
}

test.describe("a decision and the table's own sheets", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test("a tap 8 px under Confirm or the last option does not close the sheet", async ({ page }) => {
    const server = await openHeld(page, waitingOn(four, 1));
    for (const moment of [choices.flip(four, "any"), choices.target(four)]) {
      await clock.wait(page, 700);
      server.update(moment);
      // The sheet's wait starts when it is drawn.
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await clock.wait(page, 700);
      for (const by of [4, 8, 12]) {
        await tapOutside(page, dialog(page).locator("[data-commit]").last(), "below", by);
      }
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await button(page, "Hide and look at the table").tap();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      server.update(waitingOn(four, 1));
    }
    expect(server.sent.filter(({ type }) => type === "game.decide")).toEqual([]);
  });

  test("one that comes while More is open waits for its tap", async ({ page }) => {
    const server = await openHeld(page, waitingOn(four, 1));
    await more(page);
    server.update(choices.target(four));
    await clock.wait(page, 700);
    await expect(title(page)).toHaveText("Game");
    await button(page, "Close").tap();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Choose…" }).tap();
    await expect(title(page)).toHaveText("Choose a player");
  });

  test("the card a choice is about is read at full size, without a button that sends", async ({
    page,
  }) => {
    const server = await openHeld(page, waitingOn(four, 1));
    server.update(choices.chooseOne(four));
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await clock.wait(page, 700);
    const card = dialog(page).getByRole("button", { name: /^Read / });
    const name = ((await card.getAttribute("aria-label")) ?? "").slice("Read ".length);
    await card.tap();
    await expect(title(page)).toHaveText(name);
    await expect(dialog(page).locator("[data-commit]")).toHaveCount(0);
  });

  test("six players and the Influences fit in More without a sideways scroll", async ({ page }) => {
    await openHeld(page, await six());
    await more(page);
    await expect(
      dialog(page).getByRole("list", { name: "Players" }).getByRole("listitem"),
    ).toHaveCount(6);
    const wide = await dialog(page).evaluate((sheet) => sheet.scrollWidth - sheet.clientWidth);
    expect(wide).toBe(0);
  });
});
