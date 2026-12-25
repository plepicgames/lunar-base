import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { naming, sinceChoice } from "./phone/choices.ts";
import { late, longNames, openTable, type Moment } from "./phone/games.ts";

// The log of the desktop table is narrow in every window. No stop stands alone on a line, a long
// name wraps, and the divider of your last choice moves nobody who reads older lines.

const WINDOWS = [
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
  { width: 1180, height: 820, touch: true },
  { width: 820, height: 1180, touch: true },
];

const logOf = (page: Page) => page.getByRole("region", { name: "Log" });
const divider = (page: Page) => logOf(page).getByText("Since your last choice");

/** Every stop and comma that is not on the line of the letter before it, with its sentence. */
const alone = (page: Page) =>
  logOf(page).evaluate((log) => {
    const faults: string[] = [];
    let stops = 0;
    for (const line of log.querySelectorAll("li")) {
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      let before: DOMRect | null = null;
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const text = node.textContent ?? "";
        for (let at = 0; at < text.length; at += 1) {
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + 1);
          const box = range.getBoundingClientRect();
          if (/[.,]/.test(text[at]) && before !== null) {
            stops += 1;
            if (Math.abs(box.bottom - before.bottom) > 1) faults.push(line.textContent);
          }
          before = box;
        }
      }
    }
    return { faults, stops };
  });

/** The late game with sentences that end at every width: `words` grow the line before a card. */
function sentences(game: Moment): Moment {
  const cards = ["mod-oort-dome", "mod-underground-headquarters", "agt-kim-the-mech-pilot"];
  const words = ["drew", "drafted", "built and then", "looked for a", "went on with a certain"];
  return {
    view: game.view,
    events: [
      ...cards.flatMap((card) => words.map((does) => naming(0, does, card))),
      naming(1, "revealed 3 Influences:", ...cards),
    ],
  };
}

for (const { width, height, touch = false } of WINDOWS) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });

    test("a stop stays with its card's name, and nothing is wider than the log", async ({
      page,
    }) => {
      const game = await late();
      const server = await openTable(page, sentences(game));
      for (const moment of [sentences(game), longNames(sentences(game))]) {
        server.update(moment);
        await expect(logOf(page)).toContainText(`${moment.view.players[0].name} drew Oort Dome.`);
        const { faults, stops } = await alone(page);
        expect(stops).toBeGreaterThan(15);
        expect(faults).toEqual([]);
        expect(await logOf(page).evaluate((log) => log.scrollWidth - log.clientWidth)).toBe(0);
      }
    });
  });
}

test.describe("Since your last choice", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  const answer = (page: Page) =>
    page
      .getByRole("region", { name: "Your decision" })
      .getByRole("button", { name: "Shackleton: Draft" })
      .click();

  test("comes with the events after a choice, in view, and goes with the connection", async ({
    page,
  }) => {
    const game = await late();
    const server = await openTable(page, game);
    await answer(page);
    await expect(divider(page)).toHaveCount(0);
    server.update(sinceChoice(game));
    await expect(divider(page)).toBeInViewport({ ratio: 1 });
    await expect(
      logOf(page).getByRole("listitem").filter({ hasText: "Since your last choice" }),
    ).toHaveText("Since your last choiceAnn drafted Oort Dome.");
    server.drop();
    await expect(divider(page)).toHaveCount(0);
  });

  test("a reader of older lines stays at the same line", async ({ page }) => {
    const game = await late();
    const server = await openTable(page, game);
    await answer(page);
    server.update(sinceChoice(game));
    await expect(divider(page)).toBeVisible();
    await expect(page.locator("[data-arming]")).toHaveCount(0);
    await answer(page);
    // Below the divider, which goes away above the reader.
    const line = logOf(page).getByRole("listitem").nth(-2);
    await logOf(page).evaluate((log) => {
      log.style.height = "120px";
      log.scrollTop = log.scrollHeight - log.clientHeight - 30;
    });
    await page.waitForTimeout(100);
    const before = await line.elementHandle();
    const top = async () => (await before?.boundingBox())?.y ?? NaN;
    const at = await top();
    server.update(sinceChoice(game, "d931"));
    await expect(logOf(page).getByRole("listitem").last()).toBeAttached();
    await expect(logOf(page).getByRole("listitem")).toHaveCount(game.events.length + 8);
    await expect(divider(page)).toHaveCount(1);
    expect(Math.abs((await top()) - at)).toBeLessThanOrEqual(1);
  });

  test("a link that takes the focus is clear of the fade at the top of a scrolled log", async ({
    page,
  }) => {
    await openTable(page, sentences(await late()));
    const links = logOf(page).getByRole("button");
    await links.last().focus();
    for (let press = 0; press < 12; press += 1) {
      await page.keyboard.press("Shift+Tab");
      const [link, log] = await Promise.all([
        page.locator(":focus").boundingBox(),
        logOf(page).boundingBox(),
      ]);
      expect((link?.y ?? 0) - (log?.y ?? 0)).toBeGreaterThanOrEqual(19);
    }
  });
});
