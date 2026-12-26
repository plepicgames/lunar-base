import { mkdirSync, writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { asking, everyKind } from "./phone/decisions.ts";
import { defence, flip, order, sinceChoice, target } from "./phone/choices.ts";
import {
  building,
  early,
  ended,
  late,
  longNames,
  openLobby,
  openTable,
  six,
  threeOrbs,
  twoPlayers,
  waitingOn,
  wideNames,
  type Moment,
} from "./phone/games.ts";
import { baseCut, nineInSupply, tenModules, wideBase } from "./phone/supply.ts";
import type { GameView } from "../src/protocol/messages.ts";
import { priceOf } from "../src/engine/index.ts";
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

/** Six players choose a target, with short, long and shared names, at these widths only. */
const LONG_NAMES_AT = new Set([1024, 1280, 820]);

const AGENTS = ["agt-kim-the-mech-pilot", "agt-spybot-py", "agt-investor", "agt-double-agent"];
/** Two more Influences to defend with. */
const FOUR = ["inf-runaway-bureaucracy", "inf-terran-embargo"];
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
    ["ten-agents", play(cards(ten, "a"), (at) => (at === 9 ? 12 : at % 4))],
    ["ten-discard", discard],
  ];
}

/**
 * A Draft while Welfare is in Supply: every Influence costs the same, what Welfare's three blue
 * Orbs come to on your Base (R12.6), and the other cards are free.
 */
function pricedDraft({ view, events }: Moment): Moment {
  const price = priceOf(["blue", "blue", "blue"], view.players[0].base.orbs);
  if (price === 0) throw new Error("this Base pays for Welfare");
  const influences = ["ks-inf-welfare", "ks-inf-moonstone-cops"].map((cardId) => ({
    instance: `i-${cardId}`,
    cardId,
  }));
  const supply = [...influences, ...view.supply];
  const names = influences.map(({ cardId }) => cardName(cardId));
  return asking(
    {
      view: {
        ...view,
        supply,
        players: view.players.map((player) =>
          player.seat === 0 ? { ...player, credits: 5 } : player,
        ),
        config: { ...view.config, kickstarter: true },
        targets: { ...view.targets, achievements: 6 },
        influencesInGame: [...names, ...view.influencesInGame.slice(names.length)],
      },
      events,
    },
    "draft",
    supply.map(({ instance, cardId }) => {
      const priced = instance.startsWith("i-");
      return {
        id: instance,
        card: instance,
        label: `Draft ${cardName(cardId)}${priced ? `, pay ${String(price)}` : ""}`,
        ...(priced ? { price } : {}),
      };
    }),
  );
}

/** The same choice as another decision: one that was set aside stays aside. */
function anew({ view, events }: Moment, id: string): Moment {
  const { pending } = view;
  return { view: { ...view, pending: pending === null ? null : { ...pending, id } }, events };
}

/** Bea's Spybot.py looks at your hand: unlike Double Agent's Flip, its action has you as target. */
function spied(moment: Moment): Moment {
  const { view, events } = defence(moment);
  const { pending } = view;
  if (pending === null || !("options" in pending)) throw new Error("no defence");
  const action = { op: "look_at_opponent_hand" };
  const options = pending.options.map((option) => ({ ...option, action }));
  const play = [{ instance: "p1", cardId: "agt-spybot-py" }];
  return { view: { ...view, play, pending: { ...pending, id: "d921", options } }, events };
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
    const rail = document.querySelector('section[aria-label="Opponents"]');
    const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement;
    return {
      pageOverflow: [scrollWidth - clientWidth, scrollHeight - clientHeight],
      base: box('section[aria-label="Base"]'),
      baseCard: box('[data-testid="base-card"]'),
      // By how much the rail scrolls.
      railScrolls: rail === null ? 0 : rail.scrollHeight - rail.clientHeight,
      decision: box('section[aria-label="Your decision"], section[aria-label="Decision"]'),
      supply: box('section[aria-label="Supply"]'),
      supplyCard: box('section[aria-label="Supply"] [data-card]'),
      hand: box('section[aria-label="Your hand"]'),
      opponents: box('section[aria-label="Opponents"]'),
      influences: box('section[aria-label="Influences in this game"]'),
      log: box('section[aria-label="Log"]'),
    };
  });

test.describe.configure({ mode: "parallel" });
test.beforeAll(() => {
  mkdirSync(FOLDER, { recursive: true });
});

// A window of 1366x768 at 125 %, which has no layout of its own.
test("the desktop table at 1093x614", async ({ page }) => {
  await page.setViewportSize({ width: 1093, height: 614 });
  await openTable(page, await late());
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${FOLDER}/late-1093x614.png` });
});

// An iPad of 1180x820 whose browser keeps its bars.
test.describe("1180x750", () => {
  test.use({ viewport: { width: 1180, height: 750 }, hasTouch: true });

  test("the desktop table at 1180x750", async ({ page }) => {
    const game = await six();
    const server = await openTable(page, await late());
    const measures: Record<string, unknown> = {};
    for (const [name, moment] of [
      ["late", await late()],
      ["build-1-pick", await building()],
      ["six-target", target(game)],
      ["six-target-long-names", longNames(target(game))],
      ["flip-one", flip(game, 1)],
      ["flip-one-long-names", longNames(flip(game, 1))],
    ] as const) {
      server.update(moment);
      await page.waitForTimeout(600);
      await page.waitForFunction(() => [...document.images].every((image) => image.complete));
      await page.screenshot({ path: `${FOLDER}/${name}-1180x750.png` });
      measures[name] = await measure(page);
    }
    writeFileSync(`${FOLDER}/measures-1180x750.json`, `${JSON.stringify(measures, null, 1)}\n`);
  });
});

/** Windows of 1440x900 and 1280x1024 at a zoom of 200 % and of 400 %: the table is one column. */
const ZOOMED = [
  { width: 720, height: 450 },
  { width: 640, height: 512 },
  { width: 360, height: 225 },
  { width: 320, height: 256 },
];

for (const { width, height } of ZOOMED) {
  const size = `${String(width)}x${String(height)}`;
  test(`the zoomed game at ${size}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    /** The window as the player sees it, and with `whole` the page from its top to its foot too. */
    const shoot = async (name: string, whole = false) => {
      await page.mouse.move(1, 1);
      await page.waitForTimeout(600);
      await page.waitForFunction(() => [...document.images].every((image) => image.complete));
      await page.screenshot({ path: `${FOLDER}/zoomed-${name}-${size}.png` });
      if (!whole) return;
      const path = `${FOLDER}/zoomed-${name}-page-${size}.png`;
      await page.screenshot({ path, fullPage: true });
    };
    const table = async (moment: Moment) => {
      server.lobby([]);
      await expect(page.getByRole("heading", { name: "Create a game" })).toBeVisible();
      server.update(moment);
      await expect(page.locator("[data-column]")).toBeAttached();
      await page.evaluate(() => {
        scrollTo(0, 0);
      });
    };
    const server = await openLobby(page, []);
    await shoot("name", true);
    await page.getByRole("textbox", { name: "Name" }).fill("Ann");
    await page.getByRole("button", { name: "Enter the lobby" }).click();
    const listed = {
      id: "o1",
      creator: "Bea Moonwalker of Ty",
      seats: 4,
      humansWanted: 3,
      humans: ["Bea Moonwalker of Ty", "Cy"],
      bots: 1,
      options: { influences: true, kickstarter: false, botBrain: "builtin" as const },
    };
    server.lobby([listed]);
    await expect(page.getByRole("button", { name: "Join" })).toBeVisible();
    await shoot("lobby", true);
    server.lobby([{ ...listed, creator: "Ann", humans: ["Ann", "Cy"] }]);
    await expect(page.getByRole("heading", { name: "Waiting for players" })).toBeVisible();
    await shoot("waiting-room", true);

    const [lateGame, sixGame] = [await late(), await six()];
    await table(lateGame);
    await shoot("late", true);
    await page.getByRole("button", { name: "Help", exact: true }).click();
    await shoot("help");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Leave game" }).click();
    await shoot("leave");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "View Cy's Base" }).click();
    await shoot("opponent");
    await page
      .getByRole("region", { name: "Influences in this game" })
      .getByRole("button", { name: "Quarantine" })
      .click();
    await shoot("reader");
    await page.keyboard.press("Escape");
    await page.getByLabel("Your hand").getByRole("button").first().click();
    await shoot("card-reader");
    await page.keyboard.press("Escape");
    await table(await building());
    await page.locator('section[aria-label="Your hand"] [data-decision-option]').first().click();
    await shoot("build-places");
    await page
      .getByRole("button", { name: /^Place / })
      .first()
      .click();
    await shoot("build-preview", true);
    await table(longNames(target(sixGame)));
    await shoot("target", true);
    await page.getByRole("button", { name: "Go to the players" }).click();
    await shoot("target-players");
    await table(longNames(flip(sixGame, "any")));
    for (const name of ["Bea", "Cy", "Dee"])
      await page.getByRole("button", { name: new RegExp(`^${name} .*'s Station`) }).click();
    await shoot("flip", true);
    await table(longNames(defence(lateGame, FOUR)));
    await shoot("defence");
    await page.getByRole("dialog").getByRole("button").last().focus();
    await shoot("defence-end");
    await page.keyboard.press("Escape");
    await shoot("defence-aside");
    await page.getByRole("button", { name: "Show choices" }).click();
    await shoot("defence-again");
    await table(order(lateGame));
    await shoot("order");
    await table(ended(sixGame));
    await expect(page.getByRole("dialog")).toBeFocused();
    await shoot("result");
    await page.getByRole("button", { name: "Explore the table" }).focus();
    await shoot("result-end");
    await page.getByRole("button", { name: "Explore the table" }).press("Enter");
    await shoot("result-closed");
    await table(wideNames(ended(sixGame, true)));
    await shoot("result-shared");
  });
}

for (const { width, height, touch = false } of WINDOWS) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(size, () => {
    test.use({ viewport: { width, height }, hasTouch: touch });

    test(`the desktop table at ${size}`, async ({ page }) => {
      const measures: Record<string, Awaited<ReturnType<typeof measure>> & { baseCut: number }> =
        {};
      const shoot = async (name: string) => {
        // The cards move to their places for up to half a second.
        await page.waitForTimeout(600);
        await page.waitForFunction(() => [...document.images].every((image) => image.complete));
        await page.screenshot({ path: `${FOLDER}/${name}-${size}.png` });
        measures[name] = { ...(await measure(page)), baseCut: await baseCut(page) };
      };
      const lateGame = await late();
      const server = await openTable(page, await early());
      await shoot("early");
      server.update(lateGame);
      await shoot("late");
      await page.getByRole("button", { name: "Help", exact: true }).click();
      await shoot("help");
      await page.keyboard.press("Escape");
      await page.mouse.move(1, 1);
      await page.getByRole("button", { name: "View Cy's Base" }).click();
      await shoot("opponent");
      server.update(waitingOn(lateGame, 2));
      await shoot("waiting");
      server.update(await six());
      await shoot("six");
      // A watcher has all six in the rail.
      const { view: seen, events } = await six();
      server.update({ view: { ...seen, you: null, hand: [] }, events });
      await shoot("six-watched");
      if (LONG_NAMES_AT.has(width)) {
        const asked = target(await six());
        server.update(longNames(asked));
        await shoot("six-target-long-names");
        server.update(asked);
        await shoot("six-target");
        const ordinary = ["Alice", "Martin", "Robert", "Sophie", "Daniel", "Thomas"];
        const named = asked.view.players.map((player, seat) => ({
          ...player,
          name: ordinary[seat],
        }));
        server.update({ ...asked, view: { ...asked.view, players: named } });
        await shoot("six-target-ordinary-names");
        // Two of the six share a name.
        const twins = asked.view.players.map((player) =>
          player.seat === 1 || player.seat === 2 ? { ...player, name: "Bot 3" } : player,
        );
        server.update({ ...asked, view: { ...asked.view, players: twins } });
        await shoot("six-target-one-name");
      }
      // Five players upright: the four opponents share one row.
      if (width === 820) {
        const { view, events } = await six();
        const players = view.players.slice(0, 5);
        const five = { view: { ...view, players, config: { ...view.config, seats: 5 } }, events };
        server.update(five);
        await shoot("five");
        server.update(longNames(target(five)));
        await shoot("five-target-long-names");
        server.update(longNames(flip(five, 1)));
        await shoot("five-flip-long-names");
      }
      // The three forms of a Flip: one Station, exactly two with a pair chosen, and any number.
      const sixGame = await six();
      server.update(flip(sixGame, 1));
      await shoot("flip-one");
      const opponents = page.getByRole("region", { name: "Opponents" });
      const choose = async (...names: string[]) => {
        for (const name of names)
          await page
            .getByRole("button", { name: new RegExp(`^(You: )?${name}'s Station`) })
            .click();
        await page.mouse.move(1, 1);
        // Back to the top of the rail, as a player who has not scrolled it sees it.
        await opponents.evaluate((rail) => {
          rail.scrollTop = 0;
        });
      };
      server.update(flip(sixGame, 2));
      await choose("Bea");
      await shoot("flip-two-half");
      await choose("Cy");
      await shoot("flip-two");
      server.update(flip(sixGame, "any"));
      await shoot("flip-any-none");
      await choose("Ann", "Cy", "Dee");
      await shoot("flip-any-three");
      server.update(await building());
      await shoot("build-1-pick");
      await page.locator('section[aria-label="Your hand"] [data-decision-option]').first().click();
      await shoot("build-2-places");
      await page
        .getByRole("button", { name: /^Place / })
        .first()
        .click();
      await shoot("build-3-preview");
      // The first place that more than one placement covers, after a press on Turn.
      const turn = page.getByRole("button", { name: "Turn", exact: true });
      const places = page.getByRole("button", { name: /^Place / });
      for (let at = 0; await turn.isDisabled(); at += 1) {
        await page.getByRole("button", { name: "Back", exact: true }).click();
        await places.nth(at).click();
      }
      await turn.click();
      await expect(page.getByRole("status").filter({ hasText: "Turn 2 of" })).toBeVisible();
      await shoot("build-3-turned");
      await page.getByRole("button", { name: "View Cy's Base" }).click();
      await shoot("build-4-away");
      // The longest status: 12 Credits, three colours and the longest name of a Module.
      const wordy = threeOrbs(await building());
      const hand = wordy.view.hand.map((card) =>
        card.cardId.startsWith("mod-") ? { ...card, cardId: "mod-underground-headquarters" } : card,
      );
      server.update({ ...wordy, view: { ...wordy.view, hand } });
      await page.locator('section[aria-label="Your hand"] [data-decision-option]').first().click();
      await page
        .getByRole("button", { name: /^Place / })
        .first()
        .click();
      await shoot("build-5-three-orbs");
      // The last click left the mouse on the table, where a card under it opens its zoom view.
      await page.mouse.move(1, 1);
      for (const [name, moment] of priced(lateGame)) {
        server.update(moment);
        await shoot(name);
      }
      server.update(tenModules(await building()));
      await page.locator('[data-card="b3"]').click({ position: { x: 10, y: 60 } });
      await expect(page.locator('[data-card="b3"]')).toHaveAttribute("aria-pressed", "true");
      await page.mouse.move(1, 1);
      await shoot("ten-modules-picked");
      server.update(nineInSupply(await early()));
      await shoot("supply-nine");
      server.update(nineInSupply(lateGame, 4));
      await shoot("supply-thirteen");
      // The strip does not scroll.
      const lastRule = page
        .locator('section[aria-label="Supply"] [data-supply="rules"] button')
        .last();
      if ((await lastRule.count()) > 0) {
        await lastRule.focus();
        await shoot("supply-thirteen-end");
      }
      server.update(wideBase(lateGame));
      await shoot("wide-base");
      server.update(pricedDraft(await early()));
      await shoot("priced-draft");
      await page.getByRole("button", { name: "View Discard pile" }).click();
      await page.mouse.move(1, 1);
      await shoot("discard-pile");
      await page.locator('[role="dialog"] [data-zoom-card]').first().focus();
      await page.keyboard.press("Space");
      await shoot("discard-reader");
      // The reader, then the pile.
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      const influences = page.getByRole("region", { name: "Influences in this game" });
      await influences.getByRole("button", { name: "Welfare" }).click();
      await shoot("read-influence");
      await page.keyboard.press("Escape");
      // The focus outline of a name that has another above it.
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await shoot("influence-focused");
      await page.mouse.move(1, 1);
      // What the pointer hides: the raised card, then its zoom view, which says the price too.
      server.update(priced(lateGame)[1][1]);
      await page.waitForTimeout(600);
      await page.locator('[data-card="a4"]').hover({ position: { x: 10, y: 60 } });
      await shoot("ten-agents-hover");
      await page.mouse.move(1, 1);
      const dialogs: readonly (readonly [string, Moment])[] = [
        ["kind-order", order(lateGame)],
        ["kind-defence", defence(lateGame)],
        ["defence-four", anew(longNames(defence(lateGame, FOUR)), "d920")],
        ["defence-target", spied(lateGame)],
      ];
      for (const [name, moment] of dialogs) {
        server.update(moment);
        await shoot(name);
        if (!name.startsWith("kind-")) continue;
        await page.getByRole("button", { name: "Hide and look at the table" }).click();
        await page.mouse.move(1, 1);
        await shoot(`${name}-aside`);
      }
      if (KINDS_AT.has(width)) {
        for (const { kind, moment } of everyKind(lateGame)) {
          if (kind === "order") continue;
          if (kind === "defence") {
            // This one lacks its Agent: the dialog says what is left.
            const { pending } = moment.view;
            const own = pending === null ? null : { ...pending, id: "d919" };
            server.update({ ...moment, view: { ...moment.view, pending: own } });
            await shoot("defence-no-agent");
            continue;
          }
          server.update(moment);
          await shoot(`kind-${kind}`);
        }
      }
      // The log after a choice: what the others did, then your turn again.
      server.update(lateGame);
      await page
        .getByRole("region", { name: "Your decision" })
        .getByRole("button", { name: "Shackleton: Draft" })
        .click();
      server.update(sinceChoice(lateGame));
      await page.mouse.move(1, 1);
      await shoot("log-since");
      const cards = [...lateGame.view.supply, ...lateGame.view.hand].slice(0, 10);
      const text = "Player 1 looked at Player 2's hand.";
      const look = { type: "hand_seen" as const, looker: 0, opponent: 1, cards, text };
      server.update({ ...lateGame, events: [look] });
      await shoot("hand-look");
      await page.getByRole("button", { name: "Close" }).click();
      server.update(ended(lateGame));
      await expect(page.getByRole("dialog")).toBeVisible();
      await shoot("result");
      // Each is another game, so that its result opens by itself.
      const results: readonly (readonly [string, Moment])[] = [
        ["result-two", ended(twoPlayers(lateGame))],
        ["result-six", ended(sixGame)],
        ["result-six-shared", ended(sixGame, true)],
        ["result-six-long-names", longNames(ended(sixGame, true))],
      ];
      for (const [name, moment] of results) {
        server.update(moment, name);
        await expect(page.getByRole("dialog")).toBeFocused();
        await shoot(name);
        if (name !== "result-two" && name !== "result-six") continue;
        await page.getByRole("button", { name: "Explore the table" }).click();
        if (name === "result-two") await shoot("result-closed");
        await page.getByRole("button", { name: "Show result" }).click();
        await shoot(`${name}-reopened`);
      }
      writeFileSync(`${FOLDER}/measures-${size}.json`, `${JSON.stringify(measures, null, 1)}\n`);
    });
  });
}
