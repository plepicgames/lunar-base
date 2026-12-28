import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { player, view } from "../src/client/testing/view-fixture.ts";
import { early, type Moment } from "./phone/games.ts";
import { openHeld } from "./server.ts";
import { strip } from "./strip.ts";

// The moments of the table as strips of frames (docs/working/visuals/plan.md), for a reviewer:
// `npm run shots:motion`. They are evidence for one review, not a baseline.

const DESK = { width: 1440, height: 900 };

/** The box around the counters of `seats`, with room for what rises and falls from them. */
async function around(page: Page, seats: readonly number[], room = 60) {
  const boxes = await Promise.all(
    seats.map(async (seat) => {
      const box = await page
        .locator(`[data-seat="${String(seat)}"]`)
        .first()
        .boundingBox();
      if (box === null) throw new Error(`no counters of seat ${String(seat)}`);
      return box;
    }),
  );
  const left = Math.max(0, Math.min(...boxes.map(({ x }) => x)) - room);
  const top = Math.max(0, Math.min(...boxes.map(({ y }) => y)) - room);
  const right = Math.max(...boxes.map(({ x, width }) => x + width)) + room;
  const bottom = Math.max(...boxes.map(({ y, height }) => y + height)) + room;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The player of this browser has switched the fancy visuals on. */
const fancy = (page: Page) =>
  page.addInitScript(() => {
    window.localStorage.setItem("lunar-base.fancy", "on");
  });

/** `moment` once more, with `events` as its news. */
const then = ({ view }: Moment, events: Moment["events"]): Moment => ({ view, events });

test("credits fall from the player who pays and rise to the one who gains", async ({ page }) => {
  await page.setViewportSize(DESK);
  await fancy(page);
  const moment = await early();
  const server = await openHeld(page, moment);
  const file = await strip(page, "credits", {
    clip: await around(page, [1, 2]),
    frames: 11,
    every: 140,
    start: () => {
      server.update(
        then(moment, [
          { type: "credits_changed", seat: 1, delta: -2, credits: 1, text: "Bea lost 2 credits." },
          { type: "credits_changed", seat: 2, delta: 1, credits: 4, text: "Cy gained 1 credit." },
        ]),
      );
    },
  });
  expect(file).toContain("credits-1440.png");
  // The last frame is the table at rest again.
  await expect(page.locator("[data-credit-float]")).toHaveCount(0);
});

const WHOLE = { x: 0, y: 0, ...DESK };
const depot = { instance: "c-1", cardId: "mod-depot" };
const two = [player(0), player(1)];

test("a Module rises from the hand, lands in the Base, and a ring opens around it", async ({
  page,
}) => {
  await page.setViewportSize(DESK);
  await fancy(page);
  const { station, orbs } = player(0).base;
  const server = await openHeld(page, {
    view: view({ players: two, hand: [depot], supply: [], deck: 40 }),
    events: [],
  });
  await strip(page, "build", {
    clip: WHOLE,
    shrink: 3,
    frames: 11,
    every: 80,
    start: () => {
      server.update({
        view: view({
          players: [
            player(0, {
              base: { station, modules: [{ ...depot, x: 1, y: 0, q: 0 }], orbs },
            }),
            player(1),
          ],
          hand: [],
          supply: [],
          deck: 40,
        }),
        events: [
          {
            type: "module_built",
            seat: 0,
            card: depot,
            x: 1,
            y: 0,
            q: 0,
            cost: 1,
            text: "Ann built Depot.",
          },
        ],
      });
    },
  });
  await expect(page.locator("[data-motion-ghost], [data-landing]")).toHaveCount(0);
});

test("a card of the Deck turns its face up on its way to the hand", async ({ page }) => {
  await page.setViewportSize(DESK);
  await fancy(page);
  const server = await openHeld(page, {
    view: view({ players: two, hand: [], supply: [], deck: 40 }),
    events: [],
  });
  await strip(page, "draw", {
    clip: WHOLE,
    shrink: 3,
    frames: 8,
    every: 80,
    start: () => {
      server.update({
        view: view({ players: two, hand: [depot], supply: [], deck: 39 }),
        events: [{ type: "card_drawn", seat: 0, card: depot, text: "Ann drew Depot." }],
      });
    },
  });
  await expect(page.locator('[data-card="c-1"]')).toBeVisible();
});

test("stolen credits fly from the victim to the thief", async ({ page }) => {
  await page.setViewportSize(DESK);
  await fancy(page);
  const moment = await early();
  const server = await openHeld(page, moment);
  await strip(page, "stolen", {
    clip: await around(page, [1, 2]),
    frames: 14,
    every: 110,
    start: () => {
      server.update(
        then(moment, [
          {
            type: "credits_stolen",
            thief: 2,
            victim: 1,
            amount: 3,
            text: "Cy stole 3 credits from Bea.",
          },
        ]),
      );
    },
  });
  await expect(page.locator("[data-coin], [data-credit-float]")).toHaveCount(0);
});

test("a stolen Module flies from the victim to the thief", async ({ page }) => {
  await page.setViewportSize(DESK);
  await fancy(page);
  const moment = await early();
  const server = await openHeld(page, moment);
  await strip(page, "module-stolen", {
    clip: await around(page, [1, 2]),
    frames: 11,
    every: 110,
    start: () => {
      server.update(
        then(moment, [
          {
            type: "module_stolen",
            thief: 2,
            victim: 1,
            card: { instance: "x-1", cardId: "mod-depot" },
            text: "Cy stole Depot from Bea.",
          },
        ]),
      );
    },
  });
  await expect(page.locator("[data-stamp], [data-stolen]")).toHaveCount(0);
});

test("a blocked action bounces off the Influence in the Supply", async ({ page }) => {
  await page.setViewportSize(DESK);
  await fancy(page);
  const moment = await early();
  const guard = moment.view.supply[0];
  if (guard === undefined) throw new Error("the Supply is empty");
  const server = await openHeld(page, moment);
  await strip(page, "blocked", {
    // The upper half: from the player whose action it was to the Supply.
    clip: { ...WHOLE, height: 300 },
    shrink: 2,
    frames: 12,
    every: 130,
    start: () => {
      server.update(
        then(moment, [
          {
            type: "action_blocked",
            seat: 1,
            action: "steal_module",
            card: guard,
            text: "Bea's Steal Module action did nothing.",
          },
        ]),
      );
    },
  });
  await expect(page.locator("[data-stamp]")).toHaveCount(0);
});

test("a turn starts, the shuttles arrive and the Supply is dealt", async ({ page }) => {
  await page.setViewportSize(DESK);
  await fancy(page);
  const moment = await early();
  const server = await openHeld(page, moment);
  await strip(page, "turn", {
    clip: { ...WHOLE, height: 320 },
    shrink: 2,
    frames: 12,
    every: 130,
    start: () => {
      server.update(
        then(moment, [
          { type: "turn_started", seat: 1, turn: 6, text: "Turn 6 started." },
          {
            type: "shuttles_arrived",
            seat: 1,
            turn: 6,
            gains: [{ seat: 1, delta: 2, credits: 5 }],
            text: "Shuttles arrived.",
          },
          { type: "supply_dealt", cards: moment.view.supply, text: "Cards were dealt." },
        ]),
      );
    },
  });
  await expect(page.locator("[data-sweep]")).toHaveCount(0);
});

test("the Deck is reshuffled, and somebody wins", async ({ page }) => {
  await page.setViewportSize(DESK);
  await fancy(page);
  const moment = await early();
  const server = await openHeld(page, moment);
  await strip(page, "end", {
    clip: WHOLE,
    shrink: 3,
    frames: 12,
    every: 180,
    start: () => {
      server.update(
        then(moment, [
          { type: "deck_reshuffled", count: 30, text: "The Deck was reshuffled." },
          { type: "game_ended", reason: "victory", winners: [2], scores: [0, 0, 1, 0], text: "" },
        ]),
      );
    },
  });
  await expect(page.locator("[data-stamp]")).toHaveCount(0);
});

test.describe("on a phone", () => {
  const PHONE = { width: 390, height: 844 };
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  test("a card is drafted, credits are stolen and somebody wins", async ({ page }) => {
    await fancy(page);
    const moment = await early();
    const [card, ...supply] = moment.view.supply;
    if (card === undefined) throw new Error("the Supply is empty");
    const server = await openHeld(page, moment);
    await strip(page, "phone", {
      clip: { x: 0, y: 0, ...PHONE },
      shrink: 2,
      frames: 13,
      every: 150,
      start: () => {
        server.update({
          view: { ...moment.view, supply, hand: [...moment.view.hand, card] },
          events: [
            { type: "card_drafted", seat: 0, card, text: "Ann drafted a card." },
            { type: "turn_started", seat: 1, turn: 6, text: "Turn 6 started." },
            { type: "credits_stolen", thief: 2, victim: 1, amount: 2, text: "Cy stole 2." },
            {
              type: "game_ended",
              reason: "victory",
              winners: [0],
              scores: [1, 0, 0, 0],
              text: "Ann won.",
            },
          ],
        } as unknown as Moment);
      },
    });
    await expect(page.locator("[data-motion-ghost]")).toHaveCount(0);
  });
});
