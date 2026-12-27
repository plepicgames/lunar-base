import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { houseRulesOver, late, six, withHouseRules } from "./phone/games.ts";
import { openTable } from "./server.ts";

// The house rules from the form to the table, on the real server: what is ticked is what the open
// game, the waiting room and the table say.

const TWO = "Meet two goals at once";
const BIGGER = "Bigger base: 30 Credits, 12 colonists or 6 different achievements";
const NO_INFLUENCE = "No Influence victory";
const FOURTH = "4 Influences in your hand at the end of your turn";

const GAMES = [
  { ticks: [], goal: "To win: 20 Credits, 10 colonists or 5 achievements" },
  {
    ticks: ["Influences", TWO],
    goal: `To win, any two at once: 20 Credits, 10 colonists, 5 achievements, ${FOURTH}`,
  },
  {
    ticks: ["Influences", BIGGER],
    goal: `To win: 30 Credits, 12 colonists or 6 achievements, or ${FOURTH}`,
  },
  {
    ticks: ["Influences", NO_INFLUENCE],
    goal: "To win: 20 Credits, 10 colonists or 5 achievements",
  },
  {
    ticks: ["Influences", TWO, BIGGER, NO_INFLUENCE],
    goal: "To win, any two at once: 30 Credits, 12 colonists, 6 achievements",
  },
];

const WINDOWS = [
  { name: "desktop", phone: false, viewport: { width: 1440, height: 900 } },
  { name: "phone", phone: true, viewport: { width: 390, height: 844 } },
];

async function enter(page: Page, name: string) {
  await page.goto("./");
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByRole("button", { name: "Enter the lobby" }).click();
  await expect(page.getByRole("heading", { name: "Create a game" })).toBeVisible();
}

/** Leaves the running game, so that the server frees its place: it holds twenty. */
async function leave(page: Page) {
  const more = page.getByRole("navigation").getByRole("button", { name: "More" });
  const leaves = page.getByRole("button", { name: "Leave game", exact: true });
  if ((await more.isVisible()) && !(await leaves.isVisible())) await more.click();
  await leaves.click();
  // On a phone the confirming button takes no press for 700 ms.
  await page.waitForTimeout(800);
  await page
    .getByRole("dialog", { name: "Leave game?" })
    .getByRole("button", { name: "Leave game" })
    .click();
  await expect(page.getByRole("heading", { name: "Create a game" })).toBeVisible();
}

for (const { name: size, phone, viewport } of WINDOWS) {
  test.describe(size, () => {
    test.use({ viewport, hasTouch: phone, isMobile: phone });

    test(`each house rule, and all three, reach the table (${size})`, async ({ newPlayer }) => {
      test.setTimeout(60_000);
      for (const [at, { ticks, goal }] of GAMES.entries()) {
        const page = await newPlayer();
        await page.setViewportSize(viewport);
        await enter(page, `House ${size} ${String(at)}`);
        for (const tick of ticks) await page.getByRole("checkbox", { name: tick }).check();
        await page.getByRole("spinbutton", { name: "Non-human players" }).fill("1");
        await page.getByRole("button", { name: "Create game" }).click();
        await expect(page.locator("[data-layout]")).toBeAttached();
        // A narrow page of any device has the phone's table or the column; both say it somewhere.
        const more = page.getByRole("navigation").getByRole("button", { name: "More" });
        if (await more.isVisible()) await more.click();
        await expect(page.locator("[data-goal]").first(), ticks.join()).toHaveText(goal);
        const fourth = page.getByLabel(/^Influences \d+ of 4$/);
        await expect(fourth).toHaveCount(goal.includes(FOURTH) ? 1 : 0);
        await leave(page);
        await page.close();
      }
    });

    test(`an open game says its house rules before anybody joins (${size})`, async ({
      page,
      newPlayer,
    }) => {
      await enter(page, `Host ${size}`);
      const rule = page.getByRole("checkbox", { name: NO_INFLUENCE });
      await expect(rule).toBeDisabled();
      await expect(rule).toHaveAccessibleDescription("Tick Influences above to choose this one.");
      for (const tick of [TWO, BIGGER]) await page.getByRole("checkbox", { name: tick }).check();
      await page.getByRole("button", { name: "Create game" }).click();
      const said = `House rules: ${TWO} · ${BIGGER}`;
      await expect(page.getByText(said)).toBeVisible();
      const guest = await newPlayer();
      await enter(guest, `Guest ${size}`);
      const game = guest.getByRole("listitem").filter({ hasText: `Host ${size}` });
      await expect(game).toContainText(said);
      await game.getByRole("button", { name: "Join" }).click();
      for (const player of [guest, page]) {
        await expect(player.locator("[data-layout]")).toBeAttached();
        await leave(player);
      }
    });

    test(`the result says that two goals were needed (${size})`, async ({ page }) => {
      await openTable(page, houseRulesOver(await late()));
      const result = page.getByRole("dialog");
      await expect(result.getByRole("heading", { name: "Bea wins" })).toBeVisible();
      await expect(result).toContainText("House rule: two goals at once were needed.");
      await expect(result.getByRole("img", { name: "Credits 31 of 30, met" })).toBeVisible();
      await expect(result.getByRole("img", { name: "Colonists 12 of 12, met" })).toBeVisible();
      await expect(result.getByRole("img", { name: /^Influences/ })).toHaveCount(0);
    });
  });
}

/** The boxes on the stage: its own, its foot, the line on the goals, each dot that is drawn, the way back. */
const stageOf = (page: Page) =>
  page.getByRole("tabpanel").evaluate((stage) => {
    const box = (one: Element) => {
      const { left, top, right, bottom } = one.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    const drawn = (all: Iterable<Element>) =>
      [...all].map(box).filter(({ left, right }) => right > left);
    return {
      stage: box(stage),
      foot: drawn([...stage.children].slice(-1)),
      line: drawn([...stage.querySelectorAll("p")].filter(({ textContent }) => textContent)),
      dots: drawn(stage.querySelector("i[data-on]")?.parentElement?.children ?? []),
      back: drawn(
        [...stage.querySelectorAll("button")].filter((one) =>
          one.textContent.includes("Your Base"),
        ),
      ),
    };
  });
type Box = Awaited<ReturnType<typeof stageOf>>["stage"];
const meet = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test.describe("the phone's stage says that two goals are needed", () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 844],
    [844, 390],
  ])
    test(`in its foot, clear of the dots, at ${String(width)}x${String(height)}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const game = await six();
      const server = await openTable(page, game);
      const line = page.getByRole("tabpanel").getByText("To win: two goals at once");
      for (const seat of [0, 2]) {
        await page.getByRole("tab").nth(seat).tap();
        await expect(page.getByRole("tab").nth(seat)).toHaveAttribute("aria-selected", "true");
        server.update(game);
        await expect(line).toHaveCount(0);
        const plain = await stageOf(page);
        expect(plain.dots).toHaveLength(6);
        server.update(withHouseRules(game));
        await expect(line).toBeInViewport({ ratio: 1 });
        const now = await stageOf(page);
        expect(now.stage).toEqual(plain.stage);
        expect(now.line).toHaveLength(1);
        // It lies on no Module, also when the Base is drawn larger.
        expect(now.line[0].top).toBeGreaterThanOrEqual(now.foot[0].top);
        expect(now.back).toHaveLength(seat === 0 ? 0 : 1);
        // The narrowest stage has no room for both, and the tabs say what the dots do.
        expect(now.dots).toHaveLength(width === 568 ? 0 : 6);
        for (const dot of now.dots)
          for (const other of [...now.line, ...now.back]) expect(meet(dot, other)).toBe(false);
        for (const back of now.back) expect(meet(now.line[0], back)).toBe(false);
      }
    });
});
