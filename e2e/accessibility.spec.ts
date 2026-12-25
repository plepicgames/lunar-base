import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Page } from "@playwright/test";
import type { RunOptions } from "axe-core";
import type { LobbyGame } from "../src/protocol/messages.ts";
import { expect, test } from "./fixtures.ts";
import * as choices from "./phone/choices.ts";
import { everyKind } from "./phone/decisions.ts";
import {
  building,
  early,
  ended,
  late,
  openLobby,
  six,
  waitingOn,
  type FakeServer,
  type Moment,
} from "./phone/games.ts";

// axe-core reads every screen of the game on a phone, with a mouse and on a tablet, and finds no
// violation of the WCAG rules A and AA up to 2.2. There is no list of exceptions: a rule that
// fails is repaired in the client. axe cannot decide the contrast of text over a gradient or a
// picture; src/client/styles/tokens.test.ts holds the light text on the dark colours.
//
// Controls are found by their role and name, so that the layout may change without this file.

type Axe = typeof import("axe-core");

const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const RULES: RunOptions = {
  runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
  // The other results are not read: without their selectors a scan is quicker.
  resultTypes: ["violations"],
};

const WINDOWS = [
  { viewport: { width: 390, height: 844 }, hasTouch: true, phone: true },
  { viewport: { width: 1440, height: 900 }, hasTouch: false, phone: false },
  { viewport: { width: 1180, height: 820 }, hasTouch: true, phone: false },
];

const listed = (id: string, creator: string): LobbyGame => ({
  id,
  creator,
  seats: 4,
  humansWanted: 3,
  humans: [creator, "Cy"],
  bots: 1,
  options: { influences: true, kickstarter: false, botBrain: "builtin" },
});

/** What the decision bar and the phone's prompt both say for each kind. */
const SAYS: Readonly<Record<string, RegExp>> = {
  main_action: /main action/i,
  agent: /Play an Agent/,
  draft: /Draft a card/,
  discard: /Discard a card/,
  resell: /Resell a card/,
  build: /^Build/,
  choose_one: /Choose one/,
  defer: /now or later/i,
  defence: /defend/i,
  order: /effect resolves next/i,
  target: /Choose a player/,
  flip: /Flip/,
  steal_module: /Steal a Module/,
  exchange_station: /Exchange Stations/,
};
/** The kinds that open a dialog by themselves, and those that do so on a phone only. */
const DIALOGS = new Set(["choose_one", "defer", "defence", "order"]);
const SHEETS = new Set(["target", "flip", "exchange_station"]);

/**
 * The page is drawn as it stays: images loaded, nothing moves, and no button waits, as pale as a
 * disabled one. The buttons under an open dialog wait until it closes.
 */
const atRest = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(() => {
          const top = [...document.querySelectorAll('[role="dialog"]')].at(-1) ?? document;
          const named = (button: Element) => button.ariaLabel ?? button.textContent;
          return [
            ...[...document.images].filter(({ complete }) => !complete).map(({ src }) => src),
            ...document.getAnimations().map(() => "something moves"),
            ...[...document.querySelectorAll("[data-settling], [data-arming]")].map(
              () => "a layer waits",
            ),
            ...[...top.querySelectorAll("button:enabled")]
              .filter((button) => Number(getComputedStyle(button).opacity) < 0.6)
              .map((button) => `${named(button)} waits`),
          ];
        }),
      { intervals: [50] },
    )
    .toEqual([]);

/** The screens of one window, one after the other on one page. */
class Tour {
  private readonly page: Page;
  private readonly server: FakeServer;
  private readonly phone: boolean;

  constructor(page: Page, server: FakeServer, phone: boolean) {
    this.page = page;
    this.server = server;
    this.phone = phone;
  }

  private get dialogs() {
    return this.page.getByRole("dialog");
  }

  private button(name: string | RegExp) {
    return this.page.getByRole("button", { name });
  }

  private heading(name: string) {
    return this.page.getByRole("heading", { name });
  }

  /** Reads the screen as it is now, with whatever lies over it. */
  private async read(screen: string) {
    await atRest(this.page);
    const { violations } = await this.page.evaluate(
      (rules) => (window as unknown as { axe: Axe }).axe.run(document, rules),
      RULES,
    );
    const faults = violations.flatMap(({ id, nodes }) =>
      nodes.map(
        ({ target, failureSummary = "" }) => `${id} at ${target.join(" ")}. ${failureSummary}`,
      ),
    );
    // The tour goes on, so that one run names every screen at fault.
    expect.soft(faults, screen).toEqual([]);
  }

  /** Shows `moment` on a table of its own: the lobby between two closes what was open. */
  private async table(moment: Moment, says: RegExp, open = 0) {
    this.server.lobby([]);
    await expect(this.heading("Create a game")).toBeVisible();
    this.server.update(moment);
    const asked = this.page.getByRole("region", { name: /decision$/i }).first();
    await expect(asked).toContainText(says);
    await expect(this.dialogs).toHaveCount(open);
  }

  /** Reads the dialog that `opener` opens over `under` others, and closes it. */
  private async readOver(screen: string, opener: () => Promise<void>, under = 0) {
    // A button that waits takes no press.
    await atRest(this.page);
    await opener();
    await expect(this.dialogs).toHaveCount(under + 1);
    await this.read(screen);
    await this.page.keyboard.press("Escape");
    await expect(this.dialogs).toHaveCount(under);
  }

  async outside() {
    await this.read("Name");
    await this.page.getByRole("textbox", { name: "Name" }).fill("Ann");
    await this.button("Enter the lobby").click();
    await expect(this.heading("Create a game")).toBeVisible();
    await this.read("Lobby without a game");
    this.server.lobby([listed("o1", "Bea"), listed("o2", "Dee")]);
    await expect(this.button("Join")).toHaveCount(2);
    await this.read("Lobby with two games");
    this.server.lobby([listed("o3", "Ann")]);
    await expect(this.heading("Waiting for players")).toBeVisible();
    await this.read("Waiting room");
  }

  async tables(game: Moment, ofSix: Moment) {
    await this.table(await early(), SAYS.main_action);
    await this.read("early");
    await this.table(ofSix, /Eve is choosing/);
    await this.read("six players");
    await this.table(waitingOn(game, 2), /Cy is choosing/);
    await this.read("waiting for a player");
  }

  async decisions(game: Moment, ofSix: Moment) {
    const sheet = Number(this.phone);
    for (const { kind, moment } of everyKind(game)) {
      await this.table(moment, SAYS[kind], DIALOGS.has(kind) ? 1 : SHEETS.has(kind) ? sheet : 0);
      await this.read(`decision ${kind}`);
    }
    await this.table(choices.order(game), SAYS.order, 1);
    await this.read("order of two Influences");
    await this.table(choices.defence(game), SAYS.defence, 1);
    await this.read("defence against an Agent");
    await this.table(choices.target(ofSix), SAYS.target, sheet);
    await this.read("target of six");
    await this.table(choices.flip(ofSix, 2), SAYS.flip, sheet);
    for (const name of [/Bea's Station|Flip Bea/, /Cy's Station|Flip Cy/])
      await this.page
        .getByRole(this.phone ? "switch" : "button", { name })
        .first()
        .click();
    await this.read("Flip of two, chosen");
  }

  async build() {
    await this.table(await building(), SAYS.build);
    await this.page
      .getByLabel("Your hand")
      .getByRole("button", { name: /Oort Dome/ })
      .click();
    if (this.phone) await this.button("Build this Module").click();
    const place = this.button(/^Place /).first();
    await expect(place).toBeVisible();
    await this.read("Build, the places");
    await place.click();
    await expect(this.button(/^Confirm/)).toBeEnabled();
    await this.read("Build, the preview");
  }

  async over(game: Moment) {
    await this.table(game, SAYS.main_action);
    const card = this.page.getByLabel("Your hand").getByRole("button").first();
    await this.readOver("a card", () => (this.phone ? card.press("Enter") : card.press("Space")));
    const influence = this.page
      .getByRole("region", { name: "Influences in this game" })
      .getByRole("button")
      .first();
    if (this.phone) {
      for (const sheet of [/^Supply/, /^Discard/, "Log"])
        await this.readOver(`the sheet ${String(sheet)}`, () => this.button(sheet).press("Enter"));
      await this.button("More").press("Enter");
      await this.read("the sheet More");
    } else {
      await this.readOver("the Discard", () => this.button("View Discard pile").press("Enter"));
    }
    const under = Number(this.phone);
    await this.readOver("an Influence", () => influence.press("Enter"), under);
    await this.readOver("Leave game?", () => this.button("Leave game").press("Enter"), under);
    await this.readOver("Help", () => this.button(/^(Rules help|Help)$/).press("Enter"), under);
  }

  async seenHand(game: Moment) {
    await this.table(game, SAYS.main_action);
    this.server.update(choices.look(game));
    await expect(this.dialogs).toHaveCount(this.phone ? 1 : 2);
    await this.read("a hand you looked at");
  }

  async result(game: Moment) {
    await this.table(ended(game), /The game is over/, 1);
    await expect(this.heading("Bea wins")).toBeVisible();
    await this.read("the result");
    await this.button("Explore the table").press("Enter");
    await expect(this.dialogs).toHaveCount(0);
    await this.read("the table after the result");
  }
}

for (const { phone, ...device } of WINDOWS) {
  const { width } = device.viewport;
  test.describe(`${String(width)} px`, () => {
    // Without the moves of cards and sheets every screen is at rest sooner.
    test.use({
      ...device,
      isMobile: phone,
      contextOptions: { reducedMotion: "reduce" },
      // A control without its name fails here and not at the end of the test's time.
      actionTimeout: 5000,
    });

    test(`no screen breaks a WCAG rule at ${String(width)} px`, async ({ page }) => {
      test.setTimeout(120_000);
      const [game, ofSix] = [await late(), await six()];
      const tour = new Tour(page, await openLobby(page, []), phone);
      await page.evaluate(AXE);
      await tour.outside();
      await tour.tables(game, ofSix);
      await tour.decisions(game, ofSix);
      await tour.build();
      await tour.over(game);
      await tour.seenHand(game);
      await tour.result(game);
    });
  });
}
