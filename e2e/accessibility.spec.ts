import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Locator, Page } from "@playwright/test";
import type { RunOptions } from "axe-core";
import type { LobbyGame } from "../src/protocol/messages.ts";
import { expect, test } from "./fixtures.ts";
import * as choices from "./phone/choices.ts";
import { everyKind, type Asking } from "./phone/decisions.ts";
import {
  ALL_HOUSE_RULES,
  building,
  early,
  ended,
  houseRulesOver,
  late,
  six,
  waitingOn,
  withHouseRules,
  type Moment,
} from "./phone/games.ts";
import { openLobby, type FakeServer } from "./server.ts";

// axe-core reads every screen of the game on a phone, with a mouse, on a tablet and zoomed, and finds no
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
  // 1280x1024 at a zoom of 400 %.
  { viewport: { width: 320, height: 256 }, hasTouch: false, phone: false },
];

const listed = (id: string, creator: string, houseRules: object = {}): LobbyGame => ({
  id,
  creator,
  seats: 4,
  humansWanted: 3,
  humans: [creator, "Cy"],
  bots: 1,
  options: { influences: true, kickstarter: false, botBrain: "builtin", ...houseRules },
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
  order: /Choose the order/,
  target: /Choose a player/,
  flip: /Flip/,
  steal_module: /Steal a Module/,
  exchange_station: /Exchange Stations/,
};
/** The dialog that a kind opens by itself, on the phone and on the desktop. */
const ASKS: Readonly<Record<string, { phone: string; desk?: string }>> = {
  choose_one: { phone: "Choose one", desk: "Choose one: Beruang Engineers" },
  defer: { phone: "Now or later", desk: "Now or later: Oort Dome" },
  defence: { phone: "Defend against an effect", desk: "Defend against an effect" },
  order: { phone: "Choose the order", desk: "Choose the order" },
  target: { phone: "Choose a player" },
  flip: { phone: "Flip Stations" },
  exchange_station: { phone: "Exchange Stations" },
};
/** What the phone's prompt opens for a decision that is answered on the table, and its title. */
const OPENS: Readonly<Record<string, readonly [button: string, title: string]>> = {
  main_action: ["Choose…", "Choose a Main Action"],
  build: ["List…", "Build"],
  steal_module: ["List…", "Steal a Module"],
  draft: ["Open Supply", "Supply · pick a card to Draft"],
  resell: ["Open Supply", "Supply · pick a card to Resell"],
};

/** The names of the open dialogs, the lowest first. */
type Open = readonly (string | RegExp)[];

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

  /** Exactly the dialogs named `open` are open. */
  private async shows(open: Open) {
    await expect(this.dialogs).toHaveCount(open.length);
    for (const [at, name] of open.entries())
      await expect(this.dialogs.nth(at)).toHaveAccessibleName(name);
  }

  /** Reads the screen as it is now, with the dialogs named `open` over it and no other. */
  private async read(screen: string, open: Open = []) {
    await this.shows(open);
    await atRest(this.page);
    await this.shows(open);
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
  private async table(moment: Moment, says: RegExp) {
    this.server.lobby([]);
    await expect(this.heading("Create a game")).toBeVisible();
    this.server.update(moment);
    const asked = this.page.getByRole("region", { name: /decision$/i }).first();
    await expect(asked).toContainText(says);
  }

  /** Reads the last of the dialogs `open`, which `opener` opens over the others, and closes it. */
  private async readOver(screen: string, opener: Locator, open: Open, key = "Enter") {
    // A button that waits takes no press.
    await atRest(this.page);
    await opener.press(key);
    await this.read(screen, open);
    await this.page.keyboard.press("Escape");
    await this.shows(open.slice(0, -1));
  }

  async outside() {
    await this.read("Name");
    await this.page.getByRole("textbox", { name: "Name" }).fill("Ann");
    await this.button("Enter the lobby").click();
    await expect(this.heading("Create a game")).toBeVisible();
    await this.read("Lobby without a game");
    this.server.lobby([listed("o1", "Bea", ALL_HOUSE_RULES), listed("o2", "Dee")]);
    await expect(this.button("Join")).toHaveCount(2);
    await this.read("Lobby with two games");
    for (const name of ["Influences", "Meet two goals at once", "No Influence victory"])
      await this.page.getByRole("checkbox", { name }).check();
    await this.read("Lobby with house rules chosen");
    this.server.lobby([listed("o3", "Ann", ALL_HOUSE_RULES)]);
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

  /** On the phone a decision is answered in a sheet or the reader, never on the table itself. */
  private async answers({ kind, label }: Asking) {
    // A CommitButton that takes a press: the button that sends this answer.
    // The phone says whose Module it is by the name.
    const says = label.replace(/ at \S+ from Player 2$/, " from Bea");
    const send = this.button(says).and(this.page.locator("[data-armed]"));
    const card = label.replace(/^\w+ |, pay.*$/g, "");
    const inReader = async (cards: Locator, under: Open) => {
      await atRest(this.page);
      await cards.getByRole("button", { name: card }).press("Enter");
      await expect(send.last()).toBeVisible();
      await this.read(`${label}, in the reader`, [...under, card]);
      await this.page.keyboard.press("Escape");
    };
    if (kind === "agent" || kind === "discard") {
      await inReader(this.page.getByRole("list", { name: "Your hand" }), []);
      return;
    }
    if (!(kind in OPENS)) return;
    const [opener, title] = OPENS[kind];
    await atRest(this.page);
    await this.button(opener).press("Enter");
    const inSupply = kind === "draft" || kind === "resell";
    if (!inSupply) await expect(send).toBeVisible();
    await this.read(`decision ${kind}, its sheet`, [title]);
    if (inSupply) await inReader(this.page.getByRole("list", { name: "Supply" }), [title]);
  }

  async decisions(game: Moment, ofSix: Moment) {
    for (const asking of everyKind(game)) {
      const { kind, moment } = asking;
      await this.table(moment, SAYS[kind]);
      const title = ASKS[kind]?.[this.phone ? "phone" : "desk"];
      await this.read(`decision ${kind}`, title === undefined ? [] : [title]);
      if (this.phone) await this.answers(asking);
    }
    await this.table(choices.order(game), SAYS.order);
    await this.read("order of two Influences", ["Choose the order"]);
    await this.table(choices.defence(game), SAYS.defence);
    await this.read("defence against an Agent", ["Bea played Double Agent"]);
    await this.table(choices.target(ofSix), SAYS.target);
    await this.read("target of six", this.phone ? ["Choose a player"] : []);
    await this.flip(ofSix);
  }

  private async flip(ofSix: Moment) {
    await this.table(choices.flip(ofSix, 2), SAYS.flip);
    const [role, state] = this.phone
      ? (["switch", "aria-checked"] as const)
      : (["button", "aria-pressed"] as const);
    const stations = [/^Flip Bea:|^Bea's Station:/, /^Flip Cy:|^Cy's Station:/].map((name) =>
      this.page.getByRole(role, { name }),
    );
    for (const station of stations) await station.click();
    for (const station of stations) await expect(station).toHaveAttribute(state, "true");
    await expect(this.button(/flip Bea’s and Cy’s Stations/i)).toBeEnabled();
    await this.read("Flip of two, chosen", this.phone ? ["Flip Stations"] : []);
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
    await expect(this.page.locator("[data-offer-preview]")).toBeVisible();
    await expect(this.button(/^Confirm/)).toBeEnabled();
    await this.read("Build, the preview");
  }

  async over(game: Moment) {
    await this.table(game, SAYS.main_action);
    const card = this.page.getByLabel("Your hand").getByRole("button").first();
    const under = this.phone ? ["Game"] : [];
    if (this.phone) {
      await atRest(this.page);
      await card.press("Enter");
      await this.read("a card", ["Runaway Bureaucracy"]);
      await this.readText("Runaway Bureaucracy");
      await this.readOver("Supply", this.button(/^Supply/), [/^Supply · 5$/]);
      await this.readOver("the Discard", this.button(/^Discard/), [/^Discard · 15$/]);
      await this.readOver("the Log", this.button("Log"), ["Log"]);
      await this.button("More").press("Enter");
      await this.read("More", under);
    } else {
      await this.readOver("a card", card, ["Runaway Bureaucracy"], "Space");
      await this.readOver("the Discard", this.button("View Discard pile"), [/^Discard pile · 15$/]);
    }
    const influence = this.page
      .getByRole("region", { name: "Influences in this game" })
      .getByRole("button")
      .first();
    const name = (await influence.textContent()) ?? "";
    await this.readOver("an Influence", influence, [...under, name]);
    await this.readOver("Leave game?", this.button("Leave game"), [...under, "Leave game?"]);
    const help = this.button(/^(Rules help|Help)$/);
    await this.readOver("Help", help, [...under, "Rulebook help"]);
    // The phone table has no cogwheel yet: its switches are in its Help.
    if (this.phone) return;
    const settings = this.button("Settings");
    await settings.press("Enter");
    await expect(this.page.getByRole("group", { name: "Settings" })).toBeVisible();
    await this.read("the settings");
    await this.page.keyboard.press("Escape");
    await expect(settings).toBeFocused();
  }

  /** Reads the text of the card in the phone's open reader, then closes the reader. */
  private async readText(card: string) {
    await this.button("Text").press("Enter");
    await expect(this.button("Text")).toHaveAttribute("aria-pressed", "true");
    const text = this.page.getByRole("dialog").getByRole("article").first();
    await expect(text).toBeVisible();
    await this.read("a card as text", [card]);
    await this.page.keyboard.press("Escape");
    await this.shows([]);
  }

  async seenHand(game: Moment) {
    await this.table(game, SAYS.main_action);
    this.server.update(choices.look(game));
    const open = this.phone ? ["Bea’s hand · 3"] : ["Choose one: Spybot.py", "Bea's hand"];
    await this.read("a hand you looked at", open);
  }

  async result(game: Moment) {
    await this.table(ended(game), /Bea wins/);
    await expect(this.heading("Bea wins")).toBeVisible();
    await this.read("the result", [this.phone ? "Bea wins" : "Game result"]);
    await this.button("Explore the table").press("Enter");
    await this.read("the table after the result");
  }

  /** A game with every house rule: what wins, Help, and the end. */
  async houseRules(game: Moment) {
    await this.table(withHouseRules(game), SAYS.main_action);
    if (this.phone) {
      await atRest(this.page);
      await this.button("More").press("Enter");
    }
    const under = this.phone ? ["Game"] : [];
    await expect(this.page.getByText(/any two at once/)).toBeVisible();
    await this.read("house rules, what wins", under);
    const help = this.button(/^(Rules help|Help)$/);
    await this.readOver("house rules, Help", help, [...under, "Rulebook help"]);
    await this.table(houseRulesOver(game), /Bea wins/);
    await expect(this.page.getByText(/two goals at once were needed/)).toBeVisible();
    await this.read("house rules, the result", [this.phone ? "Bea wins" : "Game result"]);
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
      await tour.houseRules(game);
    });
  });
}
