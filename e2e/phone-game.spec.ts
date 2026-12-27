import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { askedOf, listen, Player, type Decided, type Wire } from "./phone/play.ts";
import { clock } from "./phone/touch.ts";

// Row P8 of docs/working/mobile-take2/plan.md: a whole game on the real server against its
// built-in players, by taps alone, from the Name screen to the result and back to the lobby.
//
// The first decisions, the way in and the way out run in real time, so every wait of the table is
// kept as a person meets it. After them the page's clock is held still and moved on by hand: the
// waits are the same, they only take no real time.

/** So many of your decisions run in real time. */
const REAL = 8;

/**
 * A game against the built-in players asks one player 3 to 52 times (480 games, 2 to 4 seats).
 * The server ends one after 300 turns, so a game always has a result; this many says it hangs.
 */
const MOST = 150;

interface Table {
  readonly width: number;
  readonly height: number;
  /** How many built-in players you add, by the button beside the number. */
  readonly others: number;
  readonly cards: readonly string[];
}

const TABLES: readonly Table[] = [
  { width: 390, height: 664, others: 1, cards: ["Influences"] },
  { width: 844, height: 390, others: 2, cards: ["Influences", "Kickstarter cards"] },
];

/** Name, Lobby and the start of the game, by touch. */
async function enter(page: Page, { width, others, cards }: Table) {
  await page.goto("./");
  await page.getByRole("textbox", { name: "Name" }).tap();
  await page.keyboard.type(`Whole ${String(width)}`);
  await page.getByRole("button", { name: "Enter the lobby" }).tap();
  const create = page.getByRole("button", { name: "Create game" });
  await expect(create).toBeVisible();
  // The Lobby took the place of the Name screen under a finger: it takes no touch for 700 ms.
  await expect(page.locator("[data-settling]")).toHaveCount(0);
  for (let more = 1; more < others; more += 1) {
    await page.getByRole("button", { name: "More players", exact: true }).tap();
  }
  for (let more = 0; more < others; more += 1) {
    await page.getByRole("button", { name: "More non-human players" }).tap();
  }
  for (const name of cards) await page.getByRole("checkbox", { name }).tap();
  await create.tap();
  await expect(page.locator('[data-layout="phone"]')).toBeVisible();
}

interface Time {
  /** The page's clock is held still. */
  still: boolean;
}

/** Answers every decision until the game has a result; returns what was meant to be sent. */
async function play(
  page: Page,
  wire: Wire,
  player: Player,
  time: Time,
  before: readonly Decided[] = [],
) {
  const meant = [...before];
  const answered = new Set(before.map(({ decision }) => decision));
  const over = () => (wire.view()?.result ?? null) !== null;
  for (;;) {
    await wire.until(
      () => over() || askedOf(wire.view(), answered) !== null,
      "a decision or the result",
    );
    const view = wire.view();
    if (view?.you == null) throw new Error("no seat");
    await player.closeLooks(view.you);
    const asked = askedOf(view, answered);
    if (asked === null) return meant;
    expect(meant.length, "the game goes on for ever").toBeLessThan(MOST);
    if (meant.length === REAL) {
      await clock.still(page);
      time.still = true;
    }
    const option = await player.choose(view, asked);
    await test.step(`${asked.kind}: ${option}`, () => player.answer(view, asked, option));
    answered.add(asked.id);
    meant.push({ decision: asked.id, option });
    await expect.poll(() => wire.decided.length, asked.kind).toBeGreaterThanOrEqual(meant.length);
    expect(wire.decided, asked.kind).toEqual(meant);
  }
}

for (const table of TABLES) {
  const { width, height } = table;
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("a whole game by touch, from the name to the result, two more rounds, and back to the lobby", async ({
      page,
    }) => {
      test.setTimeout(120_000);
      const wire = listen(page);
      await clock.hold(page);
      await enter(page, table);
      const time = { still: false };
      const player = new Player(page, wire, () => time.still);
      let meant = await play(page, wire, player, time);
      const result = page.getByRole("dialog");
      // One more turn each, twice.
      for (const round of [1, 2]) {
        expect(wire.view()?.result?.reason).toBe("victory");
        const more = result.getByRole("button", { name: "One more turn each" });
        await expect(async () => {
          await clock.wait(page, 700);
          await expect(more).toHaveAttribute("data-armed", "", { timeout: 250 });
        }).toPass({ timeout: 8_000 });
        await more.tap();
        await wire.until(() => wire.view()?.result === null, `round ${String(round)}`);
        await expect(result).toHaveCount(0);
        meant = await play(page, wire, player, time, meant);
      }
      await page.clock.resume();
      await expect(result.getByRole("heading", { level: 2 })).toHaveText(
        /wins$|share the victory$|^The game was stopped/,
      );
      const end = await result.getByRole("heading", { level: 2 }).innerText();
      console.log(
        `Phone game ${String(width)}x${String(height)}: ${String(meant.length)} decisions, ${end}`,
      );
      const back = result.getByRole("button", { name: "Back to lobby" });
      await expect(back).toHaveAttribute("data-armed", "");
      await back.tap();
      await expect(page.getByRole("heading", { name: "Create a game" })).toBeVisible();
      expect(meant.length).toBeGreaterThan(0);
      expect(new Set(wire.decided.map(({ decision }) => decision)).size).toBe(meant.length);
      expect(wire.decided).toEqual(meant);
      expect(wire.refused).toEqual([]);
      expect(wire.pageErrors).toEqual([]);
    });
  });
}
