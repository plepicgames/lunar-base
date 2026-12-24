import { mkdirSync, writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { asking, everyKind } from "./phone/decisions.ts";
import { target } from "./phone/choices.ts";
import {
  building,
  early,
  late,
  openTable,
  over,
  six,
  waitingOn,
  type Moment,
} from "./phone/games.ts";
import type { GameView } from "../src/protocol/messages.ts";
import { cardName } from "../src/client/cards.ts";

// The desktop table's pictures and measures at the windows of
// docs/working/desktop-from-phone/plan.md, for a reviewer: `npm run shots:desk`. They are evidence
// for one review, not a baseline. They are written to test-results/desk-shots/.

const FOLDER = "test-results/desk-shots";

/** The windows a row is judged at. The last two are a tablet, which gets the desktop table. */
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

/** Every decision kind is drawn at these widths only. */
const KINDS_AT = new Set([1024, 1280, 1440]);

/** Six players choose a target with names as long as a name can be at these widths only. */
const LONG_NAMES_AT = new Set([1024, 820]);

const AGENTS = ["agt-kim-the-mech-pilot", "agt-spybot-py", "agt-investor", "agt-double-agent"];
const INFLUENCES = ["inf-quarantine", "inf-terran-embargo"];

/** Hand cards and Supply cards whose price the player must read before the press that pays it. */
function priced(moment: Moment): readonly (readonly [name: string, moment: Moment])[] {
  const { view, events } = moment;
  // Rich enough for every price below.
  const players = view.players.map((player) =>
    player.seat === 0 ? { ...player, credits: 14 } : player,
  );
  const cards = (ids: readonly string[], prefix: string) =>
    ids.map((cardId, at) => ({ instance: `${prefix}${String(at)}`, cardId }));
  const options = (
    of: GameView["hand"],
    label: (name: string, at: number) => string,
    price?: (at: number) => number,
  ) =>
    of.map(({ instance, cardId }, at) => ({
      id: instance,
      card: instance,
      label: label(cardName(cardId), at),
      ...(price === undefined ? {} : { price: price(at) }),
    }));
  const play = (hand: GameView["hand"], price: (at: number) => number) =>
    asking({ view: { ...view, players, hand }, events }, "agent", [
      ...options(
        hand.filter(({ cardId }) => cardId.startsWith("agt-")),
        (name, at) => `Play ${name}, pay ${String(price(at))}`,
        price,
      ),
      { id: "go_on", label: "Go on to the Main Action" },
    ]);
  const paid = play([...cards(AGENTS.slice(0, 2), "a"), ...view.hand], (at) => 2 - 2 * at);
  const ten = Array.from({ length: 10 }, (_, at) => AGENTS[at % AGENTS.length]);
  const influences = cards(INFLUENCES, "i");
  const supply = [...influences, ...view.supply];
  const draft = asking({ view: { ...view, players, supply }, events }, "draft", [
    ...options(
      influences,
      (name, at) => `Draft ${name}, pay ${String(3 * at)}`,
      (at) => 3 * at,
    ),
    ...options(view.supply, (name) => `Draft ${name}`),
  ]);
  const crowd = [...view.hand, ...view.supply].slice(0, 10).map((card, at) => ({
    ...card,
    instance: `t${String(at)}`,
  }));
  const discard = asking(
    { view: { ...view, players, hand: crowd }, events },
    "discard",
    options(crowd, (name) => `Discard ${name}`),
  );
  return [
    ["paid-agent", paid],
    ["priced-draft", draft],
    ["ten-agents", play(cards(ten, "a"), (at) => (at === 9 ? 12 : at % 4))],
    ["ten-discard", discard],
  ];
}

/** What a picture cannot be compared by: sizes in CSS pixels, and what does not fit. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => {
      const found = document.querySelector(selector)?.getBoundingClientRect();
      return found === undefined
        ? null
        : [found.x, found.y, found.width, found.height].map(Math.round);
    };
    const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
    return {
      pageOverflow: [scrollWidth - clientWidth, scrollHeight - clientHeight],
      base: box('section[aria-label="Base"]'),
      baseCard: box('[data-testid="base-card"]'),
      decision: box('section[aria-label="Your decision"], section[aria-label="Decision"]'),
      hand: box('section[aria-label="Your hand"]'),
      opponents: box('section[aria-label="Opponents"]'),
      log: box('section[aria-label="Log"]'),
    };
  });

test.describe.configure({ mode: "parallel" });
test.beforeAll(() => {
  mkdirSync(FOLDER, { recursive: true });
});

for (const { width, height, touch = false } of WINDOWS) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(size, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });

    test(`the desktop table at ${size}`, async ({ page }) => {
      const measures: Record<string, Awaited<ReturnType<typeof measure>>> = {};
      const shoot = async (name: string) => {
        // The cards move to their places for up to half a second.
        await page.waitForTimeout(600);
        await page.waitForFunction(() => [...document.images].every((image) => image.complete));
        await page.screenshot({ path: `${FOLDER}/${name}-${size}.png` });
        measures[name] = await measure(page);
      };
      const lateGame = await late();
      const server = await openTable(page, await early());
      await shoot("early");
      server.update(lateGame);
      await shoot("late");
      await page.getByRole("button", { name: "View Cy's Base" }).click();
      await shoot("opponent");
      server.update(waitingOn(lateGame, 2));
      await shoot("waiting");
      server.update(await six());
      await shoot("six");
      if (LONG_NAMES_AT.has(width)) {
        const asked = target(await six());
        const players = asked.view.players.map((player) => ({
          ...player,
          name: `${player.name} `.padEnd(20, "Moonwalker of Tycho"),
        }));
        server.update({ ...asked, view: { ...asked.view, players } });
        await shoot("six-target-long-names");
        server.update(asked);
        await shoot("six-target");
        // Two of the six share a name.
        const twins = asked.view.players.map((player) =>
          player.seat === 1 || player.seat === 2 ? { ...player, name: "Bot 3" } : player,
        );
        server.update({ ...asked, view: { ...asked.view, players: twins } });
        await shoot("six-target-one-name");
      }
      server.update(await building());
      await shoot("build-1-pick");
      await page.locator('section[aria-label="Your hand"] [data-decision-option]').first().click();
      await shoot("build-2-places");
      await page
        .getByRole("button", { name: /^Place / })
        .first()
        .click();
      await shoot("build-3-preview");
      // The last click left the mouse on the table, where a card under it opens its zoom view.
      await page.mouse.move(1, 1);
      for (const [name, moment] of priced(lateGame)) {
        server.update(moment);
        await shoot(name);
      }
      if (KINDS_AT.has(width)) {
        for (const { kind, moment } of everyKind(lateGame)) {
          server.update(moment);
          await shoot(`kind-${kind}`);
        }
      }
      server.update(await over());
      await expect(page.getByRole("dialog")).toBeVisible();
      await shoot("result");
      writeFileSync(`${FOLDER}/measures-${size}.json`, `${JSON.stringify(measures, null, 1)}\n`);
    });
  });
}
