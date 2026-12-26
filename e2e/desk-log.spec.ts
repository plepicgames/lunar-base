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

/** The letters at the top of the log that are cut by its edge and not hidden by the cover. */
const cutAtTop = (page: Page) =>
  logOf(page).evaluate((log) => {
    const edge = log.getBoundingClientRect().top;
    const cover = parseFloat(log.style.getPropertyValue("--cut") || "0");
    const faults: string[] = [];
    const walker = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const { top, bottom } of range.getClientRects()) {
        const [from, to] = [top - edge, bottom - edge];
        if (to <= 0 || from > 30) continue;
        // The letters keep 3 px clear of the top of their line.
        const whole = from >= Math.max(cover, 1) - 4;
        const hidden = to <= cover + 1;
        if (whole === hidden) faults.push(`${String(from)} to ${String(to)}, cover ${cover}`);
      }
    }
    return faults;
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

for (const { width, height, touch = false } of WINDOWS) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });

    test("no line at the top of the log is half hidden, whatever its height", async ({ page }) => {
      const server = await openTable(page, await late());
      const faults: string[] = [];
      for (let less = 0; less < 24; less += 1) {
        await logOf(page).evaluate((log, px) => {
          log.style.marginBottom = `${String(px)}px`;
        }, less);
        server.update({ ...(await late()), events: [naming(0, "drew", "mod-oort-dome")] });
        await page.waitForTimeout(60);
        faults.push(...(await cutAtTop(page)));
      }
      expect(faults).toEqual([]);
    });
  });
}

for (const { width, height, touch = false, least = 28 } of [
  { width: 1440, height: 900 },
  { width: 1180, height: 820, touch: true, least: 44 },
  // The column of a zoomed window.
  { width: 720, height: 450 },
]) {
  test.describe(`Newest at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });

    test("scrolled up, a button takes no room, goes to the end and hides nothing there", async ({
      page,
    }) => {
      const game = sentences(await late());
      const server = await openTable(page, game);
      const newest = logOf(page).getByRole("button", { name: "Newest" });
      const lines = logOf(page).getByRole("listitem");
      const below = () =>
        logOf(page).evaluate((log) => log.scrollHeight - log.scrollTop - log.clientHeight);
      await expect.poll(below).toBeLessThanOrEqual(1);
      await expect(newest).toHaveCount(0);
      const tall = await logOf(page).evaluate((log) => log.scrollHeight);
      await logOf(page).evaluate((log) => {
        log.scrollTop -= 200;
      });
      // The column of a zoomed window scrolls too.
      await logOf(page).evaluate((log) => {
        log.scrollIntoView({ block: "nearest" });
      });
      await expect(newest).toBeInViewport({ ratio: 1 });
      expect(await logOf(page).evaluate((log) => log.scrollHeight)).toBe(tall);
      const [button, log] = await Promise.all([newest.boundingBox(), logOf(page).boundingBox()]);
      if (button === null || log === null) throw new Error("no box");
      expect(button.height).toBeGreaterThanOrEqual(least);
      expect(button.x).toBeGreaterThanOrEqual(log.x);
      expect(button.y + button.height).toBeLessThanOrEqual(log.y + log.height);
      // A new line leaves the reader and the button where they are.
      const away = await below();
      await newest.focus();
      expect(await below()).toBe(away);
      server.update({ view: game.view, events: [naming(0, "drew", "mod-oort-dome")] });
      await expect(lines).toHaveCount(game.events.length + 1);
      expect(await below()).toBeGreaterThan(away);
      await newest.click();
      await expect(newest).toHaveCount(0);
      expect(await below()).toBeLessThanOrEqual(1);
      await expect(logOf(page)).toBeFocused();
      server.update({ view: game.view, events: [naming(0, "drew", "mod-oort-dome")] });
      await expect(lines).toHaveCount(game.events.length + 2);
      await expect.poll(below).toBeLessThanOrEqual(1);
      await expect(newest).toHaveCount(0);
      expect(server.sent.filter(({ type }) => type === "game.decide")).toEqual([]);
    });
  });
}

for (const scale of [1, 1.1, 1.25, 1.5]) {
  test.describe(`The end of the log at a scale of ${String(scale)}`, () => {
    // A browser zoom leaves such a window, whose heights are parts of a pixel.
    test.use({
      viewport: { width: Math.floor(1440 / scale), height: Math.floor(900 / scale) },
      deviceScaleFactor: scale,
    });

    test("a reader a little above it stays there, and one at it follows", async ({ page }) => {
      const game = sentences(await late());
      const server = await openTable(page, game);
      const newest = logOf(page).getByRole("button", { name: "Newest" });
      const lines = logOf(page).getByRole("listitem");
      const line = { view: game.view, events: [naming(0, "drew", "mod-oort-dome")] };
      const below = () =>
        logOf(page).evaluate((log) => log.scrollHeight - log.scrollTop - log.clientHeight);
      // As far down as a wheel goes.
      await logOf(page).hover();
      await page.mouse.wheel(0, 5000);
      await page.waitForTimeout(300);
      await expect(newest).toHaveCount(0);
      server.update(line);
      await expect(lines).toHaveCount(game.events.length + 1);
      await expect.poll(below).toBeLessThan(2);
      const top = await logOf(page).evaluate((log) => {
        log.scrollTop -= 10;
        return log.scrollTop;
      });
      await expect(newest).toBeVisible();
      server.update(line);
      await expect(lines).toHaveCount(game.events.length + 2);
      await page.waitForTimeout(100);
      const now = await logOf(page).evaluate((log) => log.scrollTop);
      expect(Math.abs(now - top)).toBeLessThanOrEqual(1);
      await expect(newest).toBeVisible();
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

  // Not every browser holds the place of a reader by itself.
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
      log.style.maxHeight = "120px";
      log.style.overflowAnchor = "none";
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

  test("a log at its end stays there when its height or its text changes, as when a font arrives", async ({
    page,
  }) => {
    await openTable(page, await late());
    const below = () =>
      logOf(page).evaluate((log) => log.scrollHeight - log.scrollTop - log.clientHeight);
    await expect.poll(below).toBeLessThanOrEqual(1);
    for (const [property, value] of [
      ["margin-bottom", "90px"],
      ["letter-spacing", "1.5px"],
    ]) {
      await logOf(page).evaluate(
        (log, [name, to]) => {
          log.style.setProperty(name, to);
        },
        [property, value],
      );
      await page.waitForTimeout(100);
      expect(await below(), property).toBeLessThanOrEqual(1);
      expect(await cutAtTop(page), property).toEqual([]);
    }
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
