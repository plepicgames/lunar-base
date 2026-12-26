import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import type { LobbyGame } from "../src/protocol/messages.ts";
import * as choices from "./phone/choices.ts";
import { asking, everyKind, type Asking } from "./phone/decisions.ts";
import {
  building,
  early,
  late,
  openTable,
  over,
  six,
  threeOrbs,
  waitingOn,
  widest,
  withPiles,
  openLobby,
  type Moment,
} from "./phone/games.ts";
import { PHONES } from "./phone/touch.ts";

// The pictures a reviewer judges each row of docs/working/mobile-take2/plan.md by. They are
// evidence for one review, not a baseline: nothing compares them. They are written to
// test-results/phone-shots/<game>-<screen>-<size>.png.

const SIZES = PHONES;

const FOLDER = "test-results/phone-shots";

interface Game {
  readonly name: string;
  readonly moment: Moment;
  /** The opponent whose Base the second picture shows. */
  readonly opponent: string;
}

let games: readonly Game[];
let kinds: readonly Asking[];
test.beforeAll(async () => {
  const lateGame = await late();
  kinds = everyKind(lateGame);
  games = [
    { name: "early", moment: await early(), opponent: "Bea" },
    { name: "late", moment: lateGame, opponent: "Cy" },
    { name: "six", moment: await six(), opponent: "Eve" },
  ];
  mkdirSync(FOLDER, { recursive: true });
});

/** Hides the decision's sheet; on its side a phone has no button for it, and Close does the same. */
const hide = (page: Page) =>
  page
    .getByRole("dialog")
    .getByRole("button", { name: /^(Hide and look at the table|Close)$/ })
    .last()
    .tap();

/** `moment` with its decision as a new one. */
function again({ view, events }: Moment): Moment {
  const { pending: asked } = view;
  if (asked === null || !("id" in asked)) throw new Error("nothing asked");
  const pending = { ...asked, id: `${asked.id}-2` };
  return { view: { ...view, pending }, events };
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  await page.screenshot({ path: `${FOLDER}/${name}.png`, animations: "disabled" });
}

for (const [width, height] of SIZES) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(size, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test(`the three games, your Base and an opponent's, at ${size}`, async ({ page }) => {
      const first = games[0];
      const server = await openTable(page, first.moment);
      for (const game of games) {
        const seat = game.moment.view.players.findIndex(({ name }) => name === game.opponent);
        server.update(game.moment);
        const yours = page.getByRole("tab", { name: /^Ann/ });
        await yours.tap();
        await expect(page.getByRole("tab")).toHaveCount(game.moment.view.players.length);
        await expect(page.getByRole("heading", { level: 2 })).toHaveText("Your Base");
        await shoot(page, `${game.name}-your-base-${size}`);
        server.update(waitingOn(game.moment, seat));
        await page.getByRole("tab", { name: new RegExp(`^${game.opponent}`) }).tap();
        await expect(page.getByRole("heading", { level: 2 })).toHaveText(`${game.opponent}’s Base`);
        await shoot(page, `${game.name}-opponent-base-${size}`);
      }
    });
  });
}

/** Two fingers spread on the stage's centre, as a person zooms in. */
async function pinch(page: Page): Promise<void> {
  const box = await page.getByTestId("phone-stage").boundingBox();
  if (box === null) throw new Error("the stage is not drawn");
  const cdp = await page.context().newCDPSession(page);
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const at = (gap: number) => [
    { x: x - gap / 2, y, id: 1 },
    { x: x + gap / 2, y, id: 2 },
  ];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(60) });
  for (let step = 1; step <= 8; step += 1) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: at(60 + step * 10),
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

for (const [width, height] of [
  [360, 640],
  [390, 844],
] as const) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(`${size} zoomed`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test(`the late game zoomed, with Fit in the header, at ${size}`, async ({ page }) => {
      await openTable(page, games[1].moment);
      await pinch(page);
      await expect(page.getByRole("button", { name: "Fit" })).toBeVisible();
      await shoot(page, `late-zoomed-${size}`);
    });
  });
}

// Row P2: the reader on each type of card, its text view, Supply and the Discard as sheets.
for (const [width, height] of SIZES) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(`${size} reading`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test(`the reader on each type of card, and its text view, at ${size}`, async ({ page }) => {
      await openTable(page, games[1].moment);
      const hand = page.getByRole("list", { name: "Your hand" }).getByRole("button");
      const dialog = page.getByRole("dialog");
      const close = () => dialog.getByRole("button", { name: "Close" }).last().tap();
      const opened = async (name: string) => {
        await expect(dialog.last().getByRole("heading", { level: 2 })).toHaveText(name);
      };
      await hand.nth(3).tap();
      await opened("Oort Dome");
      await shoot(page, `read-module-${size}`);
      if (width < height) {
        await dialog.getByRole("button", { name: "Text" }).tap();
        await shoot(page, `read-text-${size}`);
      }
      await close();
      await hand.first().tap();
      await opened("Runaway Bureaucracy");
      await shoot(page, `read-influence-${size}`);
      await close();
      await page.getByTestId("phone-stage").locator('[data-instance="c1"]').tap({ force: true });
      await opened("Shackleton");
      await shoot(page, `read-station-${size}`);
      await close();
      // The bar takes no tap at first where the reader's Close was.
      await page.waitForTimeout(400);
      await page.getByRole("button", { name: /^Supply/ }).tap();
      await page.getByRole("list", { name: "Supply" }).getByRole("button").first().tap();
      await opened("Double Agent");
      await shoot(page, `read-agent-${size}`);
    });

    test(`Supply with 5 and 12 cards, the Discard with 40, at ${size}`, async ({ page }) => {
      const server = await openTable(page, games[1].moment);
      const open = async (name: RegExp) => {
        await page.getByRole("button", { name }).tap();
        await page.waitForTimeout(100);
      };
      const close = () => page.getByRole("dialog").getByRole("button", { name: "Close" }).tap();
      await open(/^Supply/);
      await shoot(page, `supply-5-${size}`);
      await close();
      server.update(withPiles(games[1].moment, 12, 40));
      await expect(page.getByRole("button", { name: "Supply, 12 cards" })).toBeVisible();
      await open(/^Supply/);
      await shoot(page, `supply-12-${size}`);
      await close();
      await open(/^Discard/);
      await shoot(page, `discard-40-${size}`);
    });
  });
}

// Row P3: the prompt for each kind, the decision's sheet with 3 and 12 options, the reader with
// one, two and three buttons, Supply during a Draft, a long name, and the bar after the end.
const kindOf = (name: string) => {
  const found = kinds.find((kind) => kind.kind === name);
  if (found === undefined) throw new Error(name);
  return found.moment;
};

/** Twelve options of a Flip of any number of Stations, as four seats give sixteen. */
function twelveFlips(moment: Moment): Moment {
  const options = Array.from({ length: 12 }, (_, mask) => {
    const seats = [0, 1, 2, 3].filter((seat) => (mask & (1 << seat)) !== 0);
    const names = seats.map((seat) => `Player ${String(seat + 1)}'s Station`).join(", ");
    return {
      id: String(mask),
      label: seats.length === 0 ? "Flip no Stations" : `Flip ${names}`,
      seats,
    };
  });
  return asking(moment, "flip", options, "d901");
}

/** A main action whose Station offers three boxes. */
function threeBoxes(moment: Moment): Moment {
  const pending = moment.view.pending;
  if (pending === null || !("options" in pending)) throw new Error("no main action");
  return asking(moment, "main_action", [
    ...pending.options,
    { id: "c1:2", label: "Shackleton: Resell x2, Draw", card: "c1", box: 2 },
  ]);
}

for (const [width, height] of SIZES) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(`${size} deciding`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test(`the prompt for each kind, at ${size}`, async ({ page }) => {
      const server = await openTable(page, waitingOn(games[1].moment, 1));
      // A finger was down a moment ago, so no sheet opens by itself and the prompt shows.
      await page.getByRole("tab", { name: /^Ann/ }).tap();
      for (const { kind, moment } of kinds) {
        server.update(moment);
        await expect(page.getByRole("region", { name: "Your decision" })).toBeVisible();
        await page.waitForTimeout(450);
        await page.getByRole("tab", { name: /^Ann/ }).tap();
        await shoot(page, `prompt-${kind}-${size}`);
      }
      server.update(waitingOn(games[1].moment, 2));
      await shoot(page, `prompt-waiting-${size}`);
      // The only card to pick is the last of eight, then the first, out of view.
      const agent = kindOf("agent");
      const [first, ...rest] = agent.view.hand;
      const more = agent.view.supply
        .slice(0, 3)
        .map((card, at) => ({ ...card, instance: `more-${String(at)}` }));
      const row = page.getByRole("list", { name: "Your hand" });
      const marker = page.getByRole("button", { name: /^Show the card to pick/ });
      const holding = (hand: typeof rest): Moment => ({ ...agent, view: { ...agent.view, hand } });
      server.update(holding([...rest, ...more, first]));
      await expect(marker).toBeVisible();
      await shoot(page, `prompt-pick-right-${size}`);
      server.update(holding([first, ...rest, ...more]));
      await row.evaluate((list) => {
        list.scrollLeft = list.scrollWidth;
      });
      await expect(marker).toBeVisible();
      // A new decision's buttons are pale at first and then fade in.
      await page.waitForFunction(() =>
        [...document.querySelectorAll("button:enabled")].every(
          (button) => getComputedStyle(button).opacity === "1",
        ),
      );
      await shoot(page, `prompt-pick-left-${size}`);
    });

    test(`the decision's sheet with 3 and 12 options, and the main action's, at ${size}`, async ({
      page,
    }) => {
      const server = await openTable(page, kindOf("target"));
      const sheet = page.getByRole("dialog");
      await expect(sheet.locator("[data-commit]").first()).toHaveAttribute("data-armed", "");
      await shoot(page, `sheet-3-${size}`);
      await sheet.getByRole("button", { name: "Close" }).tap();
      await page.waitForTimeout(700);
      server.update(twelveFlips(games[1].moment));
      await expect(sheet.locator("[data-commit]").first()).toHaveAttribute("data-armed", "");
      await shoot(page, `sheet-12-${size}`);
      await sheet.getByRole("button", { name: "Close" }).tap();
      server.update(games[1].moment);
      await page.getByRole("button", { name: "Choose…" }).tap();
      await expect(sheet.locator("[data-commit]").first()).toHaveAttribute("data-armed", "");
      await shoot(page, `sheet-main-action-${size}`);
      await sheet.getByRole("button", { name: "Close" }).tap();
      server.update(choices.richBuild(games[1].moment));
      await page.getByRole("button", { name: "List…" }).tap();
      await expect(sheet.locator("[data-commit]").first()).toHaveAttribute("data-armed", "");
      await shoot(page, `sheet-build-${size}`);
    });

    test(`the reader with one, two and three buttons, at ${size}`, async ({ page }) => {
      const server = await openTable(page, kindOf("draft"));
      const reader = page.getByRole("dialog");
      await page.getByRole("button", { name: "Open Supply" }).tap();
      await shoot(page, `supply-draft-${size}`);
      await reader.locator('[data-instance="c48"]').tap();
      await expect(reader.last().locator("[data-commit]")).toHaveAttribute("data-armed", "");
      await shoot(page, `read-1-button-${size}`);
      await reader.last().getByRole("button", { name: "Close" }).last().tap();
      await reader.getByRole("button", { name: "Close" }).tap();
      server.update(games[1].moment);
      const station = page.getByTestId("phone-stage").locator('[data-instance="c1"]');
      await station.tap({ force: true });
      await expect(reader.locator("[data-commit]").first()).toHaveAttribute("data-armed", "");
      await shoot(page, `read-2-buttons-${size}`);
      await reader.getByRole("button", { name: "Close" }).last().tap();
      server.update(threeBoxes(games[1].moment));
      await station.tap({ force: true });
      await expect(reader.locator("[data-commit]").first()).toHaveAttribute("data-armed", "");
      await shoot(page, `read-3-buttons-${size}`);
    });

    test(`a long name, at ${size}`, async ({ page }) => {
      const { view, events } = games[1].moment;
      const players = view.players.map((player) =>
        player.seat === 2 ? { ...player, name: "Maximiliana Wolkenstein" } : player,
      );
      await openTable(page, { view: { ...view, players }, events });
      await page.getByRole("tab", { name: /^Maximiliana/ }).tap();
      await shoot(page, `long-name-${size}`);
    });
  });
}

// Row P4: Build on the stage. The Modules to pick in the hand, the button in the reader, the
// places, the Module on a place with one turn and with three, the widest offer, and the list.
for (const [width, height] of SIZES) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(`${size} building`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test(`a Build from the hand to Confirm, at ${size}`, async ({ page }) => {
      const moment = await building();
      const server = await openTable(page, moment);
      const hand = page.getByRole("list", { name: "Your hand" });
      const reader = page.getByRole("dialog");
      const bar = page.getByRole("region", { name: "Build" });
      const place = (x: number, y: number) =>
        page
          .getByTestId("phone-stage")
          .locator(`[data-offer-cell="${String(x)},${String(y)}"]`)
          .tap();
      const pick = async (name: RegExp) => {
        await hand.getByRole("button", { name }).tap();
        await reader.getByRole("button", { name: "Build this Module" }).tap();
      };
      const armed = async () => {
        await expect(bar.getByRole("button", { name: "Confirm Build" })).toHaveAttribute(
          "data-armed",
          "",
        );
      };
      await expect(page.locator("[data-commit]").first()).toHaveAttribute("data-armed", "");
      await shoot(page, `build-1-pick-${size}`);
      await hand.getByRole("button", { name: /^Oort Dome/ }).tap();
      await shoot(page, `build-2-reader-${size}`);
      await reader.getByRole("button", { name: "Build this Module" }).tap();
      await expect(bar).toBeVisible();
      await shoot(page, `build-3-places-${size}`);
      await place(1, 1);
      await armed();
      await shoot(page, `build-4-one-turn-${size}`);
      await expect(bar.getByRole("button", { name: "Back" })).toHaveAttribute("data-armed", "");
      await bar.getByRole("button", { name: "Back" }).tap();
      await bar.getByRole("button", { name: "Back" }).tap();
      await pick(/^Bacon Printer/);
      await place(-3, -2);
      await armed();
      await shoot(page, `build-5-three-turns-${size}`);
      server.update(widest(moment));
      await expect(bar).toBeHidden();
      await pick(/^J. Lagg Telescope/);
      await page.waitForTimeout(450);
      await shoot(page, `build-6-widest-${size}`);
      // The stage starts with a place in view; the Module laid there is wholly in view.
      const stage = await page.getByTestId("phone-stage").boundingBox();
      const spots = await page.locator("[data-offer-cell]").all();
      for (const spot of spots) {
        const at = await spot.boundingBox();
        if (stage === null || at === null) throw new Error("nothing is drawn");
        const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
        const inX = x > stage.x + 10 && x < stage.x + stage.width - 10;
        if (!inX || y < stage.y + 10 || y > stage.y + stage.height - 10) continue;
        await page.touchscreen.tap(x, y);
        break;
      }
      await armed();
      await shoot(page, `build-7-widest-place-${size}`);
      const longest = threeOrbs(moment);
      server.update(longest);
      await expect(bar).toBeHidden();
      await pick(/^Bacon Printer/);
      await place(-3, -2);
      await armed();
      await shoot(page, `build-8-three-orbs-${size}`);
      await page.getByRole("tab", { name: /^Cy/ }).tap();
      await shoot(page, `build-9-other-base-${size}`);
    });
  });
}

// Row P5: what a decision is about. Each body of the decision's sheet with its longest label, the
// Modules to steal on the stage, and a hand you looked at.
for (const [width, height] of SIZES) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(`${size} choosing`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test(`each body of the decision's sheet, at ${size}`, async ({ page }) => {
      const [, { moment: four }, { moment: sixSeats }] = games;
      const server = await openTable(page, waitingOn(four, 1));
      const sheet = page.getByRole("dialog");
      const armed = () =>
        expect(sheet.locator("[data-commit]").first()).toHaveAttribute("data-armed", "");
      const screens = [
        ["choose-one", choices.chooseOne(four)],
        ["defer", choices.defer(four)],
        ["defence", choices.defence(four)],
        ["defence-4", again(choices.defence(four, ["inf-runaway-bureaucracy"]))],
        ["order", choices.order(four)],
        ["target-4", choices.target(four)],
        ["target-6", choices.target(sixSeats)],
        ["exchange-6", choices.exchange(sixSeats)],
        ["flip-any-6", choices.flip(sixSeats, "any")],
      ] as const;
      for (const [name, moment] of screens) {
        await page.waitForTimeout(700);
        server.update(moment);
        await armed();
        await shoot(page, `choice-${name}-${size}`);
        await hide(page);
      }
      await page.waitForTimeout(700);
      server.update(choices.flip(sixSeats, 2));
      await expect(sheet.getByRole("button", { name: "Choose two Stations" })).toBeDisabled();
      await sheet.getByRole("switch", { name: /^Flip Bea/ }).tap();
      await shoot(page, `choice-flip-two-1-${size}`);
      await sheet.getByRole("switch", { name: /^Flip Eve/ }).tap();
      await armed();
      await shoot(page, `choice-flip-two-2-${size}`);
      await hide(page);
      await page.waitForTimeout(700);
      server.update(choices.flip(four, 1));
      await sheet.getByRole("switch", { name: /^Flip Bea/ }).tap();
      await armed();
      await shoot(page, `choice-flip-one-${size}`);
      await hide(page);
      await shoot(page, `choice-hidden-${size}`);
    });

    test(`Steal a Module, and a hand you looked at, at ${size}`, async ({ page }) => {
      const { moment } = games[1];
      const server = await openTable(page, waitingOn(moment, 1));
      const dialog = page.getByRole("dialog");
      await page.waitForTimeout(700);
      const stealing = choices.steal(moment);
      server.update(stealing);
      await expect(page.getByRole("heading", { level: 2 })).toHaveText("Cy’s Base");
      await shoot(page, `steal-1-stage-${size}`);
      await page.getByTestId("phone-stage").locator("[data-pick]").first().tap();
      await expect(dialog.locator("[data-commit]")).toHaveAttribute("data-armed", "");
      await shoot(page, `steal-2-reader-${size}`);
      await dialog.getByRole("button", { name: "Close" }).last().tap();
      await page.getByRole("tab", { name: /^Ann/ }).tap();
      await shoot(page, `steal-3-other-base-${size}`);
      server.update(choices.look(moment));
      await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Bea’s hand · 3");
      await shoot(page, `seen-1-hand-${size}`);
      await dialog.getByRole("listitem").first().getByRole("button").tap();
      await shoot(page, `seen-2-reader-${size}`);
      await dialog.last().getByRole("button", { name: "Close" }).last().tap();
      await dialog.getByRole("button", { name: "Go on to your choice" }).tap();
      await expect(dialog.locator("[data-commit]").first()).toHaveAttribute("data-armed", "");
      await shoot(page, `seen-3-choice-${size}`);
    });
  });
}

/** The late game as two players see it. */
function pair({ view, events }: Moment): Moment {
  return {
    view: { ...view, players: view.players.slice(0, 2), config: { ...view.config, seats: 2 } },
    events,
  };
}

// Row P6: the Log of 200 events, More with two and six players, the dialogs it opens, and the end
// of the game with one winner and with two.
for (const [width, height] of SIZES) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(`${size} more`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    const top = (page: Page) => page.getByRole("dialog").last();
    const opens = async (page: Page, name: string) => {
      await page.getByRole("navigation", { name: "Table" }).getByRole("button", { name }).tap();
      await expect(page.locator("[data-settling]")).toHaveCount(0);
    };

    test(`the Log, More, Leave game and Help, at ${size}`, async ({ page }) => {
      const four = games[1].moment;
      const server = await openTable(page, waitingOn(four, 1));
      await opens(page, "Log");
      await shoot(page, `log-end-${size}`);
      await top(page)
        .getByRole("listitem")
        .nth(60)
        .evaluate((line) => {
          line.scrollIntoView();
        });
      await shoot(page, `log-middle-${size}`);
      await page.keyboard.press("Escape");
      server.update(waitingOn(pair(four), 1));
      await opens(page, "More");
      await shoot(page, `more-two-${size}`);
      await page.keyboard.press("Escape");
      server.update(games[2].moment);
      await opens(page, "More");
      await shoot(page, `more-six-${size}`);
      const last = top(page).getByText(/^Turn \d+ · Version/);
      await last.scrollIntoViewIfNeeded();
      await shoot(page, `more-six-end-${size}`);
      await expect(top(page).locator("[data-armed]")).toHaveText("Leave game");
      await top(page).getByRole("button", { name: "Leave game" }).tap();
      await expect(top(page).locator("[data-armed]")).toHaveText("Leave game");
      await shoot(page, `leave-${size}`);
      await top(page).getByRole("button", { name: "Stay" }).tap();
      await top(page).getByRole("button", { name: "Rules help" }).tap();
      await shoot(page, `help-${size}`);
    });

    test(`the Log since your last choice, at ${size}`, async ({ page }) => {
      const asked = kinds.find(({ kind }) => kind === "agent");
      if (asked === undefined) throw new Error("no Agent to play");
      const [before, after] = choices.lately(asked.moment, 23);
      const server = await openTable(page, before);
      const go = page.getByRole("button", { name: "Go on to the Main Action" });
      await expect(go).toHaveAttribute("data-armed", "");
      await go.tap();
      server.update(after);
      await expect(page.getByRole("region", { name: "Decision", exact: true })).toBeVisible();
      await opens(page, "Log");
      await shoot(page, `log-since-${size}`);
    });

    test(`the result, at ${size}`, async ({ page }) => {
      const server = await openTable(page, waitingOn(games[1].moment, 1));
      server.update(await over());
      await expect(top(page).locator("[data-armed]")).toHaveText("Back to lobby");
      await shoot(page, `result-one-${size}`);
      await top(page).getByRole("button", { name: "Explore the table" }).tap();
      await expect(page.locator("[data-armed]")).toHaveText("Back to lobby");
      await shoot(page, `game-over-${size}`);
    });

    test(`the result of two winners, at ${size}`, async ({ page }) => {
      await openTable(page, await over(true));
      await expect(top(page).locator("[data-armed]")).toHaveText("Back to lobby");
      await shoot(page, `result-two-${size}`);
    });
  });
}

// Row P7: the screens outside the table, and the table and what lies over it around a notch.
const listed = (id: string, creator: string): LobbyGame => ({
  id,
  creator,
  seats: 4,
  humansWanted: 3,
  humans: [creator, "Cy"],
  bots: 1,
  options: { influences: true, kickstarter: false, botBrain: "builtin" },
});

for (const [width, height] of SIZES) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(`${size} outside the table`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test(`Name, Lobby and Waiting, at ${size}`, async ({ page }) => {
      const server = await openLobby(page, []);
      await shoot(page, `out-name-${size}`);
      await page.getByRole("textbox", { name: "Name" }).fill("Ann");
      await page.getByRole("button", { name: "Enter the lobby" }).click();
      await expect(page.getByRole("button", { name: "Create game" })).toBeAttached();
      await shoot(page, `out-lobby-${size}`);
      server.lobby([listed("o1", "Maximiliana Wolkenstein"), listed("o2", "Bea")]);
      await expect(page.getByRole("button", { name: "Join" })).toHaveCount(2);
      await shoot(page, `out-lobby-games-${size}`);
      server.lobby([{ ...listed("o3", "Ann"), seats: 6, humansWanted: 5 }]);
      await expect(page.getByRole("heading", { name: "Waiting for players" })).toBeVisible();
      await shoot(page, `out-waiting-${size}`);
    });
  });
}

/** What a phone with a notch keeps for itself, upright and on its side. */
for (const [width, height, insets] of [
  [390, 844, { top: 47, bottom: 34, left: 0, right: 0 }],
  [844, 390, { top: 0, bottom: 21, left: 47, right: 47 }],
] as const) {
  const size = `${String(width)}x${String(height)}`;
  test.describe(`${size} around a notch`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test(`the lobby, the table, a sheet and the reader, at ${size}`, async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
      const server = await openTable(page, games[1].moment);
      const close = () => page.getByRole("dialog").getByRole("button", { name: "Close" }).last();
      await shoot(page, `notch-table-${size}`);
      await page.getByRole("tab", { name: /^Cy/ }).tap();
      await shoot(page, `notch-opponent-${size}`);
      await page.getByRole("button", { name: /^Supply/ }).tap();
      await shoot(page, `notch-supply-${size}`);
      await close().tap();
      await page.getByRole("list", { name: "Your hand" }).getByRole("button").first().tap();
      await shoot(page, `notch-reader-${size}`);
      await close().tap();
      server.lobby([]);
      await expect(page.getByRole("button", { name: "Create game" })).toBeAttached();
      await shoot(page, `notch-lobby-${size}`);
    });
  });
}

test.describe("an upright table in a low window", () => {
  test.use({
    viewport: { width: 390, height: 364 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });

  test("your Base, another's, and a decision, at 390x364 and 360x340", async ({ page }) => {
    const server = await openTable(page, games[1].moment);
    for (const [width, height] of [
      [390, 364],
      [360, 340],
    ]) {
      const size = `${String(width)}x${String(height)}`;
      await page.setViewportSize({ width, height });
      await shoot(page, `low-table-${size}`);
      await page.getByRole("tab", { name: /^Cy/ }).tap();
      await shoot(page, `low-opponent-${size}`);
      await page.getByRole("tab").first().tap();
      server.update(choices.richBuild(games[1].moment));
      await expect(page.getByRole("button", { name: "List…" })).toBeVisible();
      await shoot(page, `low-build-${size}`);
      server.update(games[1].moment);
      await expect(page.getByRole("button", { name: "List…" })).toHaveCount(0);
    }
  });
});
