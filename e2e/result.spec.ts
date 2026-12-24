import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  ended,
  late,
  longNames,
  openTable,
  over,
  six,
  twoPlayers,
  type Moment,
} from "./phone/games.ts";

// The result over the desktop table: it opens at who won, its two ways on are always in view, and
// everything between them can be reached, at every window of the plan.

const WINDOWS = [
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
  { width: 1180, height: 820 },
  { width: 820, height: 1180 },
];

const dialogOf = (page: Page) => page.getByRole("dialog", { name: "Game result" });
const bodyOf = (page: Page) => page.getByRole("group", { name: "Standings" });

/** What is wrong with the result on the screen: nothing, when it stands at its beginning. */
const faults = (page: Page) =>
  dialogOf(page).evaluate((dialog) => {
    const found: string[] = [];
    const frame = dialog.getBoundingClientRect();
    if (frame.top < 0 || frame.left < 0) found.push("dialog starts outside the window");
    if (frame.bottom > innerHeight || frame.right > innerWidth) found.push("dialog is cut");
    for (const part of dialog.querySelectorAll("h2, button")) {
      const box = part.getBoundingClientRect();
      if (box.top < frame.top || box.bottom > frame.bottom || box.right > frame.right)
        found.push(`${part.textContent} is outside the dialog`);
      // What is drawn on top there is the part itself.
      const at = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (at !== part) found.push(`${part.textContent} is covered`);
    }
    const around: Element[] = [document.documentElement, dialog, ...dialog.querySelectorAll("*")];
    if (dialog.parentElement !== null) around.push(dialog.parentElement);
    for (const element of around) {
      if (element.scrollTop !== 0) found.push(`${element.className} is scrolled`);
      if (element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1)
        found.push(`${element.className} is too wide`);
    }
    const page = document.documentElement;
    if (page.scrollHeight > page.clientHeight) found.push("the page scrolls");
    return found;
  });

const hidden = (page: Page) =>
  bodyOf(page).evaluate((body) => body.scrollHeight - body.clientHeight);

test("the result opens at who won, and again after it was scrolled and closed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTable(page, await over());
  const headline = dialogOf(page).getByRole("heading", { name: "Bea wins" });
  await expect(headline).toBeInViewport({ ratio: 1 });
  expect(await faults(page)).toEqual([]);

  // In a low window there is something to scroll.
  await page.setViewportSize({ width: 1440, height: 480 });
  for (const close of ["Escape", "Explore the table"]) {
    expect(await hidden(page)).toBeGreaterThan(0);
    await bodyOf(page).hover();
    await page.mouse.wheel(0, 2000);
    await expect
      .poll(() => bodyOf(page).evaluate((body) => Math.round(body.scrollTop)))
      .toBeGreaterThan(0);
    await expect(headline).toBeInViewport({ ratio: 1 });
    if (close === "Escape") await page.keyboard.press("Escape");
    else await page.getByRole("button", { name: close }).click();
    await expect(dialogOf(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Show result" })).toBeFocused();
    await page.getByRole("button", { name: "Show result" }).click();
    await expect(dialogOf(page)).toBeFocused();
    expect(await faults(page)).toEqual([]);
  }
});

test("the keys reach the standings, both buttons, and nothing behind the result", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 480 });
  await openTable(page, await over());
  await expect(dialogOf(page)).toBeFocused();
  const stops = [
    bodyOf(page),
    page.getByRole("button", { name: "Explore the table" }),
    page.getByRole("button", { name: "Back to lobby" }),
  ];
  for (const stop of [...stops, stops[0]]) {
    await page.keyboard.press("Tab");
    await expect(stop).toBeFocused();
  }
  await page.keyboard.press("End");
  await expect(page.getByRole("img", { name: "Terran Embargo" })).toBeInViewport({ ratio: 0.99 });
  for (const stop of [stops[2], stops[1], stops[0]]) {
    await page.keyboard.press("Shift+Tab");
    await expect(stop).toBeFocused();
  }
});

for (const { width, height } of WINDOWS) {
  test(`the result is whole with two, four and six players at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const server = await openTable(page, await over());
    const games: readonly (readonly [string, Moment, number])[] = [
      ["four", await over(), 4],
      ["two", ended(twoPlayers(await late())), 2],
      ["six sharing", ended(await six(), true), 6],
      ["six long names", longNames(ended(await six())), 6],
      ["six long names sharing", longNames(ended(await six(), true)), 6],
    ];
    for (const [name, moment, players] of games) {
      // Another game each time, so that each result opens anew.
      server.update(moment, name);
      const rows = bodyOf(page).getByRole("list", { name: "Players" }).getByRole("listitem");
      await expect(rows).toHaveCount(players);
      expect(await faults(page), name).toEqual([]);
      if (!name.includes("long")) expect(await hidden(page), name).toBeLessThanOrEqual(0);
      for (const row of await rows.all()) {
        await row.scrollIntoViewIfNeeded();
        await expect(row).toBeInViewport({ ratio: 0.99 });
      }
    }
    const box = await dialogOf(page).boundingBox();
    expect(box?.width).toBeLessThanOrEqual(960);
  });
}
