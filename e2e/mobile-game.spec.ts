import { mkdirSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import {
  firstReachablePoint,
  recordOtherInput,
  showPane,
  tapAnswer,
  waitForTwoFrames,
} from "./mobile/table.ts";

// Row M12 of docs/working/mobile/plan.md: a game against the real server, by touch alone.

const DECISION_LIMIT = 400;
const SCREENSHOTS = "test-results/screenshots";

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const bar = (page: Page) => region(page, "Your decision");
/** By its label: a pane out of view has no role. */
const log = (page: Page) => page.locator('section[aria-label="Log"]');
const result = (page: Page) => region(page, "Result");

type Shoot = (step: string) => Promise<void>;

/** Saves each step as a numbered picture for a person to look at. */
function camera(page: Page, device: string): Shoot {
  let taken = 0;
  mkdirSync(SCREENSHOTS, { recursive: true });
  return async (step) => {
    taken += 1;
    await page.waitForFunction(() => [...document.images].every((image) => image.complete));
    const name = `mobile-game-${device}-${String(taken).padStart(2, "0")}-${step}.png`;
    await page.screenshot({ path: `${SCREENSHOTS}/${name}`, scale: "css" });
  };
}

/**
 * A tap on the first of the targets that a finger reaches: a card of the hand lies
 * partly under the next one, and the log has its oldest lines out of view.
 */
async function tapInReach(page: Page, target: Locator): Promise<void> {
  await expect(target.first()).toBeVisible();
  // A finger aims at what is painted: the log goes to its end in the first frame of its pane.
  await waitForTwoFrames(page);
  const point = await firstReachablePoint(target);
  if (point === null) throw new Error(`no finger reaches ${target.toString()}`);
  await page.touchscreen.tap(point.x, point.y);
}

/** Picks the first card that answers: a tap opens it, and the button of its view sends it. */
async function pickCard(page: Page, cards: Locator, shoot?: Shoot): Promise<void> {
  const label = await cards.first().getAttribute("aria-label");
  if (label === null) throw new Error(`${cards.toString()} has no label`);
  await tapInReach(page, cards.first());
  await expect(page.getByRole("dialog")).toBeVisible();
  await shoot?.("card-that-answers");
  await tapAnswer(page, label);
}

/** The log and the bar: one of them changes when a decision is answered. */
async function tableText(page: Page): Promise<string> {
  const lines = await log(page).locator("li").count();
  return `${String(lines)} ${(await bar(page).allTextContents()).join()}`;
}

/** The kind of your next decision, or null when the game is over. */
async function nextDecision(page: Page): Promise<string | null> {
  await expect(bar(page).or(result(page)).first()).toBeVisible();
  // A hand you looked at opens a moment after the decision that comes with it.
  await waitForTwoFrames(page);
  if (await result(page).isVisible()) return null;
  const seenHand = page.getByRole("dialog", { name: /'s hand$/ });
  if (await seenHand.isVisible()) {
    await seenHand.getByRole("button", { name: "Close" }).tap();
    await expect(seenHand).toHaveCount(0);
  }
  return await bar(page).getAttribute("data-kind");
}

async function startGame(page: Page, player: string, shoot: Shoot): Promise<void> {
  await page.goto("./");
  // `fill` stands for the keyboard of the phone: it sends text and no key.
  const name = page.getByRole("textbox", { name: "Name" });
  await name.tap();
  await name.fill(player);
  await shoot("name");
  await page.getByRole("button", { name: "Enter the lobby" }).tap();
  const bots = page.getByRole("spinbutton", { name: "Non-human players" });
  await bots.tap();
  await bots.fill("1");
  await shoot("lobby");
  await page.getByRole("button", { name: "Create game" }).tap();
  await expect(region(page, "Table")).toBeVisible();
}

/** Opens a card in each pane that has one and closes it; then each of the other panes. */
async function examineEachPane(page: Page, shoot: Shoot): Promise<void> {
  const openAndClose = async (card: Locator, step: string) => {
    await tapInReach(page, card);
    const view = page.getByRole("dialog");
    await expect(view.locator("img")).toBeVisible();
    await shoot(step);
    await view.getByRole("button", { name: "Close" }).tap();
    await expect(view).toHaveCount(0);
  };
  const station = region(page, "Base").getByTestId("base-card").first();
  await showPane(page, "Base");
  await openAndClose(station, "card-of-your-base");
  await showPane(page, "Supply");
  await openAndClose(region(page, "Supply").getByRole("button").first(), "card-of-supply");
  await showPane(page, "Players");
  await shoot("players");
  await region(page, "Opponents")
    .getByRole("button", { name: /^View .*'s Base$/ })
    .tap();
  await expect(region(page, "Base").getByRole("heading")).not.toHaveText("Your Base");
  await openAndClose(station, "card-of-an-opponent");
  await showPane(page, "Log");
  await openAndClose(log(page).getByRole("button"), "card-of-the-log");
  await showPane(page, "Menu");
  await shoot("menu");
}

async function build(page: Page, shoot: Shoot): Promise<void> {
  const base = region(page, "Base");
  await pickCard(page, region(page, "Your hand").getByRole("button", { name: /^Build / }), shoot);
  await shoot("build-places");
  await tapInReach(page, base.getByRole("button", { name: /^Place / }));
  await expect(base.getByRole("button", { name: /^Turn / })).toBeVisible();
  await shoot("build-preview");
  await bar(page)
    .getByRole("button", { name: /^Confirm: / })
    .tap();
  await expect(log(page)).toContainText("Player 1 built");
}

/** Answers with the first thing to press. A kind that it has no tap for stops the test. */
async function answerFirst(page: Page, kind: string): Promise<void> {
  const choice = page.getByRole("dialog").locator("button:not([data-zoom-card])");
  const cards = page.locator("button[data-decision-option]:visible");
  const buttons = bar(page).locator("button:enabled");
  if (kind === "build") await bar(page).getByRole("button", { name: "Do not Build" }).tap();
  else if ((await choice.count()) > 0) await choice.first().tap();
  else if ((await cards.count()) > 0) await pickCard(page, cards);
  else if ((await buttons.count()) > 0) await buttons.first().tap();
  else throw new Error(`The game now asks for ${kind}: this spec has no tap for it yet`);
}

for (const { name: device, options, player, end } of [
  { ...DEVICES.filter(({ name }) => name === "390x844")[0], player: "Mo", end: "the result" },
  { ...DEVICES.filter(({ name }) => name === "844x390")[0], player: "Lu", end: "the first Build" },
]) {
  test.describe(device, () => {
    test.use(options);

    test(`a game by taps alone, from the name to ${end}`, async ({ page }) => {
      test.setTimeout(60_000);
      const otherInput = await recordOtherInput(page);
      const shoot = camera(page, device);
      await startGame(page, player, shoot);

      let drafted = false;
      let built = false;
      let over = false;
      for (let step = 0; step < DECISION_LIMIT; step += 1) {
        const kind = await nextDecision(page);
        if (kind === null || (built && end === "the first Build")) {
          over = true;
          break;
        }
        const before = await tableText(page);
        const modules = region(page, "Your hand").getByRole("button", { name: /^Build / });
        await shoot(kind);
        if (kind === "main_action") {
          // By its name: on its side a phone shows the box without the card.
          const boxNamed = (name: RegExp) => bar(page).getByRole("button", { name });
          const toDraft = boxNamed(/: Draft/);
          if (drafted && !built)
            await boxNamed(/: Build/)
              .first()
              .tap();
          else await ((await toDraft.count()) > 0 ? toDraft : boxNamed(/: /)).first().tap();
        } else if (kind === "draft" && !drafted) {
          await pickCard(page, region(page, "Supply").getByRole("button", { name: /^Draft / }));
          await expect(log(page)).toContainText("Player 1 drafted");
          drafted = true;
          await nextDecision(page);
          await examineEachPane(page, shoot);
        } else if (kind === "build" && !built && (await modules.count()) > 0) {
          await build(page, shoot);
          built = true;
        } else await answerFirst(page, kind);
        await expect.poll(() => tableText(page), `an answer to ${kind}`).not.toBe(before);
      }

      expect({ drafted, built, over }).toEqual({ drafted: true, built: true, over: true });
      if (end === "the result") {
        await expect(page.getByRole("dialog", { name: "Game result" })).toBeVisible();
        await expect(result(page).getByRole("heading", { level: 2 })).toContainText(
          /wins|share the victory/,
        );
      }
      await shoot("end");
      expect(await otherInput(), "only taps").toEqual([]);
    });
  });
}
