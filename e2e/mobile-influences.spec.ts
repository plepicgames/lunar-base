import type { Locator, Page } from "@playwright/test";
import type { GameView } from "../src/protocol/messages.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES, TABLET_ON_ITS_SIDE } from "./mobile/devices.ts";
import { engineBuild } from "./mobile/engine-game.ts";
import {
  TAP_MIN_PX,
  boxOf,
  dragTouch,
  outsideWindow,
  overlaps,
  partsOutOfReach,
  setSafeArea,
  showPane,
  showTable,
  tapAnswer,
  update,
  visibleRegions,
} from "./mobile/table.ts";

// Row M16 of docs/working/mobile/plan.md: six seats in a game with Influences, whose names stand
// above the log and whose effects are printed in Supply. The views are those of real games.

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const bar = (page: Page) => region(page, "Your decision");

async function expectPressable(control: Locator, at: string): Promise<void> {
  expect(await partsOutOfReach(control, 3), `${at}: ${control.toString()}`).toEqual([]);
  const { left, top, right, bottom } = await boxOf(control);
  expect(Math.min(right - left, bottom - top), at).toBeGreaterThanOrEqual(TAP_MIN_PX - 0.5);
}

/** The lead and every button of the bar; the buttons over the Base; no region cut or covered. */
async function expectABuildInReach(page: Page, buttons: readonly (string | RegExp)[], at: string) {
  await expect(bar(page).getByText("You decide:"), at).toBeInViewport({ ratio: 1 });
  await expect(bar(page).getByRole("button"), at).toHaveText(buttons);
  for (const button of await bar(page).getByRole("button").all()) await expectPressable(button, at);
  const controls = region(page, "Base").getByRole("button", {
    name: /^(Zoom |Fit |Look at the other side)/,
  });
  for (const control of await controls.all()) await expectPressable(control, at);
  const regions = await visibleRegions(page);
  expect(overlaps(regions), at).toEqual([]);
  expect(outsideWindow(page, regions), at).toEqual([]);
  expect(
    Object.keys(regions).filter((name) => regions[name].cut),
    `${at}: cut`,
  ).toEqual([]);
}

/** Module, place, turn and Confirm by taps, with everything the player needs in reach at each. */
async function buildByTaps(page: Page, at: string): Promise<void> {
  await expectABuildInReach(page, ["Do not Build"], `${at}, the Module`);
  const module = region(page, "Your hand")
    .getByRole("button", { name: /^Build / })
    .first();
  const name = (await module.getAttribute("aria-label")) ?? "";
  await module.tap();
  await tapAnswer(page, name);
  await expectABuildInReach(page, ["Back", "Do not Build"], `${at}, the place`);

  const places = await region(page, "Base")
    .getByRole("button", { name: /^Place / })
    .all();
  const hidden = await Promise.all(places.map((place) => partsOutOfReach(place, 3)));
  const place = places.at(hidden.findIndex((parts) => parts.length === 0));
  expect(hidden, `${at}: a place in reach`).toContainEqual([]);
  await place?.tap();
  await expectABuildInReach(page, [/^Confirm/, "Back", "Do not Build"], `${at}, the turn`);
}

const confirm = (page: Page) => bar(page).getByRole("button", { name: /^Confirm: / });

for (const device of [...DEVICES.filter((each) => each.class === "medium"), TABLET_ON_ITS_SIDE]) {
  test.describe(`the tablet at ${device.name}`, () => {
    test.use(device.options);

    test("effects printed in Supply leave a Build its Base and its bar", async ({ page }) => {
      const { sent, socket } = await showTable(page, engineBuild(1));
      for (const [i, [printed, kickstarter]] of (
        [
          [1, false],
          [3, false],
          [6, true],
        ] as const
      ).entries()) {
        const at = `${String(printed)} effects`;
        const state = engineBuild(printed, kickstarter);
        update(socket, i + 2, state);
        await expect(region(page, "Supply").locator("p"), at).toHaveCount(printed);
        await buildByTaps(page, at);
        const base = await boxOf(region(page, "Base"));
        expect(base.bottom - base.top, at).toBeGreaterThanOrEqual(200);
        await confirm(page).tap();
        await expect
          .poll(() => sent.filter(({ type }) => type === "game.decide"))
          .toHaveLength(i + 1);

        const supply = region(page, "Supply");
        const row = await boxOf(supply);
        expect(row.bottom - row.top, `${at}: a whole card`).toBeGreaterThanOrEqual(88);
        for (const card of await supply.getByRole("button").all()) {
          await card.scrollIntoViewIfNeeded();
          await expectPressable(card, at);
        }
      }

      const supply = region(page, "Supply");
      await supply.evaluate((element) => {
        element.scrollTop = 0;
      });
      // Without it nothing says that a row of cards and the piles lie under the edge.
      const fade = () => supply.evaluate((element) => getComputedStyle(element).maskImage);
      expect(await fade(), "the cut edge fades").toContain("gradient");
      const { left, top, bottom } = await boxOf(supply);
      await dragTouch(page, { x: left + 60, y: bottom - 10 }, { x: left + 60, y: top + 10 });
      expect(await supply.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      update(socket, 9, engineBuild(0));
      await expect(supply.locator("p")).toHaveCount(0);
      // The fade follows the scroll of the row, which the browser works out a frame later.
      await expect.poll(fade, "all of it is in view").toBe("none");
    });
  });
}

/** The chip of each player, as tall as a finger, with the name and both lines of numbers in it. */
async function expectThePlayers(page: Page, state: GameView, at: string): Promise<void> {
  const chips = region(page, "Progress").getByRole("button");
  await expect(chips, at).toHaveCount(state.players.length);
  for (const chip of await chips.all()) {
    await chip.scrollIntoViewIfNeeded();
    await expectPressable(chip, at);
    const whole = await boxOf(chip);
    for (const part of await chip.locator(":scope > span").all()) {
      const { top, bottom } = await boxOf(part);
      expect(bottom - top, `${at}: a line of a chip`).toBeGreaterThanOrEqual(14);
      expect(top, at).toBeGreaterThanOrEqual(whole.top);
      expect(bottom, at).toBeLessThanOrEqual(whole.bottom);
    }
  }
}

// The two lowest windows of each class: what fits them fits the others.
const LOWEST = ["360x640", "375x667", "844x390", "568x320"];
for (const device of DEVICES.filter(({ name }) => LOWEST.includes(name))) {
  test.describe(`the phone at ${device.name}`, () => {
    test.use(device.options);

    test("a Build and the Log, also with a notch and a home bar", async ({ page }) => {
      const state = engineBuild(3);
      const { socket } = await showTable(page, state);
      const unsafe =
        device.class === "short"
          ? { left: 47, top: 0, right: 47, bottom: 21 }
          : { left: 0, top: 47, right: 0, bottom: 34 };
      // No phone as small as 568x320 has a notch.
      const passes = device.name === "568x320" ? [undefined] : [undefined, unsafe];
      for (const [i, insets] of passes.entries()) {
        const at = insets ? "with a notch" : "without one";
        if (insets) {
          await setSafeArea(page, insets);
          const { pending } = state;
          // Another decision: the Build starts again.
          if (pending) update(socket, 2, { ...state, pending: { ...pending, id: "again" } });
        }
        await showPane(page, "Log");
        await expectThePlayers(page, state, `${at}, the Log`);
        const regions = await visibleRegions(page);
        expect(overlaps(regions), at).toEqual([]);
        expect(regions.Log.bottom - regions.Log.top, at).toBeGreaterThanOrEqual(i ? 80 : 96);
        await expect(bar(page).getByText("You decide:"), at).toBeInViewport({ ratio: 1 });
        await expectPressable(bar(page).getByRole("button"), `${at}, the Log`);
        const names = region(page, "Influences in this game").getByRole("listitem");
        for (const name of await names.all()) {
          await name.scrollIntoViewIfNeeded();
          await expect(name, at).toBeInViewport({ ratio: 0.99 });
        }

        await showPane(page, "Base");
        await buildByTaps(page, at);
      }
    });
  });
}
