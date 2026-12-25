import type { Page } from "@playwright/test";
import { cardName } from "../src/client/cards.ts";
import { expect, test } from "./fixtures.ts";
import { asking } from "./phone/decisions.ts";
import { building, late, openTable, six, threeOrbs, type Moment } from "./phone/games.ts";
import { baseCut, wideBase } from "./phone/supply.ts";

// The sizes that follow the window (src/client/table/sizing.ts): a card of the hand, the text of the
// table, and the Base, which gets what they leave. The tags of the hand hang over the cards.

/**
 * The width of a hand card and the size of the text, then the least short side of a card of the
 * Base: the late game, six players, nine cells by three, and the places of a Build. It is what the
 * Base had when Supply became a column, less 2 px.
 */
const WINDOWS = [
  { width: 1024, height: 768, card: 73, text: 16, least: [75, 57, 49, 64] },
  { width: 1280, height: 720, card: 64, text: 16, least: [96, 54, 69, 76] },
  { width: 1366, height: 768, card: 73, text: 16, least: [108, 61, 78, 86] },
  { width: 1440, height: 900, card: 100, text: 16, least: [114, 64, 78, 91] },
  { width: 1920, height: 1080, card: 126, text: 18, least: [133, 89.8, 124.4, 126.5] },
  { width: 2560, height: 1440, card: 156, text: 20, least: [133, 133, 133, 133] },
  { width: 1180, height: 820, card: 80, text: 16, least: [90, 50, 62, 71], touch: true },
  { width: 820, height: 1180, card: 80, text: 16, least: [74, 37, 49, 63], touch: true },
];

const handOf = (page: Page) => page.getByRole("region", { name: "Your hand" });
const cell = (page: Page) =>
  page
    .locator('section[aria-label="Base"] [data-testid="base-card"]')
    .first()
    .evaluate((card) => {
      const { width, height } = card.getBoundingClientRect();
      return Math.min(width, height);
    });

/** Ten cards of the hand that answer. The third and the last cost 12. */
function ten({ view, events }: Moment, kind: "agent" | "discard"): Moment {
  const ids = ["agt-kim-the-mech-pilot", "agt-spybot-py", "agt-investor", "agt-double-agent"];
  const hand = Array.from({ length: 10 }, (_, at) => ({
    instance: `t${String(at)}`,
    cardId: ids[at % ids.length],
  }));
  const options = hand.map(({ instance, cardId }, at) => ({
    id: instance,
    card: instance,
    label: `${cardName(cardId)} ${String(at)}`,
    ...(kind === "agent" ? { price: at === 2 || at === 9 ? 12 : at } : {}),
  }));
  return asking({ view: { ...view, hand }, events }, kind, options);
}

/** For each tag of the hand: its shape and its words, and where they lie. */
const tagsOf = (page: Page) =>
  handOf(page).evaluate((hand) => {
    const cards = [...hand.querySelectorAll("[data-decision-option]")];
    return cards.map((card, at) => {
      const tag = card.querySelector("[data-tag]");
      if (tag === null) throw new Error("no tag");
      const own = card.getBoundingClientRect();
      const box = tag.getBoundingClientRect();
      const next = cards.at(at + 1);
      const ring = 3;
      const edge = next === undefined ? Infinity : next.getBoundingClientRect().left - ring;
      const words = [...tag.children]
        .filter((part) => part.textContent.trim() !== "·")
        .map((part) => part.getBoundingClientRect());
      return {
        text: tag.textContent,
        shape: tag.getAttribute("data-tag"),
        // How far the words reach under the next card, or out of the tag.
        hidden: Math.max(...words.map(({ right }) => right - Math.min(edge, box.right + 0.5))),
        lines: new Set(words.map(({ top }) => Math.round(top))).size,
        over: own.top - box.top,
        // The printed name begins at about a tenth of the card's height.
        covers: (box.bottom - own.top) / own.height,
        type: Number.parseFloat(getComputedStyle(tag).fontSize),
      };
    });
  });

for (const { width, height, card, text, least, touch = false } of WINDOWS) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(size, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });

    test(`the hand is ${String(card)} px and the Base keeps its size at ${size}`, async ({
      page,
    }) => {
      const server = await openTable(page, await late());
      const first = await handOf(page).locator("[data-card]").first().boundingBox();
      expect([first?.width, first?.height]).toEqual([card, 2 * card]);
      const log = page.getByRole("region", { name: "Log" }).locator("li").first();
      expect(await log.evaluate((line) => getComputedStyle(line).fontSize)).toBe(
        `${String(text)}px`,
      );
      const holds = async (what: string, floor: number) => {
        await expect.poll(() => cell(page), what).toBeGreaterThanOrEqual(floor);
        expect(await baseCut(page), what).toBe(0);
      };
      await holds("late", least[0]);
      server.update(await six());
      await expect(page.getByRole("group", { name: "Flo", exact: true })).toBeVisible();
      await holds("six", least[1]);
      server.update(wideBase(await late()));
      await expect(page.locator('[data-card="w8"]')).toBeVisible();
      await holds("wide", least[2]);
      server.update(await building());
      await handOf(page).locator("[data-decision-option]").first().click();
      await expect(page.getByRole("button", { name: /^Place / }).first()).toBeVisible();
      await holds("places", least[3]);
    });

    test(`ten tags hang over their cards on one line at ${size}`, async ({ page }) => {
      const server = await openTable(page, ten(await late(), "agent"));
      const paid = await tagsOf(page);
      expect(paid.map((tag) => tag.text)).toEqual(
        [0, 1, 12, 3, 4, 5, 6, 7, 8, 12].map((price) => `Play · ${String(price)}`),
      );
      server.update(ten(await late(), "discard"));
      await expect(handOf(page).getByText("Discard").first()).toBeVisible();
      for (const tag of [...paid, ...(await tagsOf(page))]) {
        expect(tag.lines, tag.text).toBe(1);
        expect(tag.hidden, tag.text).toBeLessThanOrEqual(0.5);
        expect(tag.over, tag.text).toBeCloseTo(8, 0);
        expect(tag.covers, tag.text).toBeLessThan(0.1);
        expect(tag.type, tag.text).toBeGreaterThanOrEqual(tag.shape === "tight" ? 11 : 12);
      }
      // Only the narrowest hand needs the shorter line, and only for the longest words.
      expect(paid.map(({ shape }) => shape).filter((shape) => shape !== "line")).toEqual(
        width === 820 ? ["tight"] : [],
      );
    });

    test(`the tag of a risen card stays clear of the bar's buttons at ${size}`, async ({
      page,
    }) => {
      await openTable(page, ten(await late(), "agent"));
      const card = handOf(page).locator("[data-card]").nth(2);
      const rest = await card.boundingBox();
      await card.focus();
      await page.keyboard.press("Shift");
      await expect
        .poll(async () => (rest?.y ?? 0) - ((await card.boundingBox())?.y ?? 0))
        .toBeCloseTo(8, 0);
      const tag = await card.locator("[data-tag]").boundingBox();
      const bar = await page.getByRole("region", { name: "Your decision" }).boundingBox();
      expect(tag?.y).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0) - 0.5);
    });

    test(`no line of a Build's status begins or ends with a point at ${size}`, async ({ page }) => {
      const wordy = threeOrbs(await building());
      const hand = wordy.view.hand.map((one) =>
        one.cardId.startsWith("mod-") ? { ...one, cardId: "mod-underground-headquarters" } : one,
      );
      await openTable(page, { ...wordy, view: { ...wordy.view, hand } });
      await handOf(page).locator("[data-decision-option]").first().click();
      await page
        .getByRole("button", { name: /^Place / })
        .first()
        .click();
      const status = page.getByRole("status").filter({ hasText: "Turn 1 of" });
      await expect(status).toBeVisible();
      const { points, lines } = await status.evaluate((line) => {
        const { left } = line.getBoundingClientRect();
        const parts = [...line.querySelectorAll(":scope > span > span")].map((part) => ({
          box: part.getBoundingClientRect(),
          point: part.querySelector("i")?.getBoundingClientRect(),
        }));
        return {
          lines: new Set(parts.map(({ box }) => Math.round(box.top))).size,
          // A point belongs to the part after it: it shows only when a part lies before it.
          points: parts.flatMap(({ box, point }, at) => {
            if (point === undefined) return [];
            const begins = parts[at - 1].box.top < box.top - 1;
            return [{ begins, shows: point.right > left + 0.5 }];
          }),
        };
      });
      expect(points).toHaveLength(3);
      for (const { begins, shows } of points) expect(shows).toBe(!begins);
      if (width === 2560) expect(lines).toBe(1);
    });
  });
}

// What the log showed with 16 px: whole sentences and turns, and how many take one line.
for (const { width, height, whole, single } of [
  { width: 1920, height: 1080, whole: 17, single: 61 },
  { width: 2560, height: 1440, whole: 28, single: 61 },
]) {
  test(`the larger text costs the log no line at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openTable(page, await late());
    const found = await page.getByRole("region", { name: "Log" }).evaluate((log) => {
      const edges = log.getBoundingClientRect();
      const lines = [...log.querySelectorAll("li, h3, h4")].map((line) => ({
        box: line.getBoundingClientRect(),
        type: Number.parseFloat(getComputedStyle(line).fontSize),
      }));
      return {
        whole: lines.filter(({ box }) => box.top >= edges.top && box.bottom <= edges.bottom).length,
        single: lines.filter(({ box, type }) => box.height < 2 * type).length,
      };
    });
    expect(found.whole).toBeGreaterThanOrEqual(whole);
    expect(found.single).toBeGreaterThanOrEqual(single);
  });

  test(`a card read from the table keeps its type at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openTable(page, await late());
    const influences = page.getByRole("region", { name: "Influences in this game" });
    await influences.getByRole("button", { name: "Lunar Alliance" }).click();
    const close = page.getByRole("dialog").getByRole("button", { name: "Close" });
    expect(await close.evaluate((button) => getComputedStyle(button).fontSize)).toBe("16px");
  });
}
