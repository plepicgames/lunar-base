import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { asking } from "./phone/decisions.ts";
import {
  ended,
  late,
  longNames,
  openHeld,
  openTable,
  six,
  twoPlayers,
  watched,
  type Moment,
} from "./phone/games.ts";
import { clock } from "./phone/touch.ts";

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
    // In a low window the table under the result is one column, and the page scrolls.
    const page = document.querySelector("[data-column]") === null ? [document.documentElement] : [];
    const around: Element[] = [...page, dialog, ...dialog.querySelectorAll("*")];
    if (dialog.parentElement !== null) around.push(dialog.parentElement);
    for (const element of around) {
      if (element.scrollTop !== 0) found.push(`${element.className} is scrolled`);
      if (element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1)
        found.push(`${element.className} is too wide`);
    }
    if (page.some(({ scrollHeight, clientHeight }) => scrollHeight > clientHeight))
      found.push("the page scrolls");
    return found;
  });

/** The result takes no press in its first moment. */
const ready = (page: Page) => expect(page.locator("[data-arming]")).toHaveCount(0);

const hidden = (page: Page) =>
  bodyOf(page).evaluate((body) => body.scrollHeight - body.clientHeight);

test("the result opens at who won, and again after it was scrolled and closed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTable(page, ended(await late()));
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
    await ready(page);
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
  await openTable(page, ended(await late()));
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

/** A point of `button` that lies on a card of the hand too. */
async function shared(page: Page, button: { x: number; y: number; width: number; height: number }) {
  const boxes = await page
    .getByRole("region", { name: "Your hand" })
    .locator("[data-instance]")
    .evaluateAll((all) =>
      all.map((card) => {
        const { x, y, width, height } = card.getBoundingClientRect();
        return { x, y, width, height };
      }),
    );
  for (const card of boxes) {
    const x = Math.max(card.x, button.x) + 4;
    const y = Math.max(card.y, button.y) + 4;
    if (x < Math.min(card.x + card.width, button.x + button.width) - 4)
      if (y < Math.min(card.y + card.height, button.y + button.height) - 4) return { x, y };
  }
  throw new Error("no card of the hand lies under the button");
}

/** The six players' game while you must Discard one of ten cards. */
async function discarding(): Promise<Moment> {
  const moment = await six();
  const options = moment.view.hand.map(({ instance }) => ({
    id: instance,
    card: instance,
    label: `Discard ${instance}`,
  }));
  return asking(moment, "discard", options);
}

const boxOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (box === null) throw new Error("not drawn");
  return box;
};

test("a double click on the choice that ends the game does not leave it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const end = ended(await six());
  const server = await openHeld(page, end);
  const back = page.getByRole("button", { name: "Back to lobby" });
  const button = await boxOf(back);
  server.update(await discarding(), "g2");
  await expect(dialogOf(page)).toHaveCount(0);
  const { x, y } = await shared(page, button);
  const count = (type: string) => server.sent.filter((message) => message.type === type).length;
  await page.mouse.click(x, y);
  await expect.poll(() => count("game.decide")).toBe(1);
  await clock.wait(page, 17);
  server.update(end, "g2");
  await expect(dialogOf(page)).toBeVisible();
  await page.mouse.click(x, y);
  await clock.wait(page, 200);
  // This press begins too early and ends in time.
  await page.mouse.down();
  await clock.wait(page, 100);
  await page.mouse.up();
  await expect(dialogOf(page)).toBeVisible();
  // The next one is meant. It is the only one that is sent, and everything before it has arrived.
  await page.mouse.click(x, y);
  await expect.poll(() => count("game.leave")).toBeGreaterThan(0);
  expect(count("game.leave")).toBe(1);
});

test("the keys work on the result at once", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHeld(page, ended(await six()));
  await page.getByRole("button", { name: "Explore the table" }).focus();
  await page.keyboard.press("Enter");
  await expect(dialogOf(page)).toHaveCount(0);
});

test("a card that the closed result leaves under a still mouse opens once the mouse moves", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHeld(page, ended(await six()));
  await clock.wait(page, 300);
  const { x, y } = await shared(
    page,
    await boxOf(page.getByRole("button", { name: "Explore the table" })),
  );
  await page.mouse.click(x, y);
  await expect(dialogOf(page)).toHaveCount(0);
  const reading = page.getByRole("dialog");
  // The browser says that the mouse is over the card when it next draws.
  await page.waitForTimeout(200);
  await clock.wait(page, 2000);
  await expect(reading).toHaveCount(0);
  await page.mouse.move(x + 2, y + 1);
  await clock.wait(page, 600);
  await expect(reading).toHaveCount(1);
});

for (const { width, height } of WINDOWS) {
  test(`the result is whole with two, four and six players at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const server = await openTable(page, await late());
    const [bea, cy] = ["Bea Moonwalker of Ty", "Cy Moonwalker of Tyc"];
    const games: readonly (readonly [string, Moment, number, string])[] = [
      ["four", ended(await late()), 4, "Bea wins"],
      ["two sharing", ended(twoPlayers(await late()), true), 2, "Ann and Bea share the victory"],
      ["two", ended(twoPlayers(await late())), 2, "Bea wins"],
      ["six sharing", ended(await six(), true), 6, "Bea and Cy share the victory"],
      ["six long names", longNames(ended(await six())), 6, `${bea} wins`],
      [
        "six long sharing",
        longNames(ended(await six(), true)),
        6,
        `${bea} and ${cy} share the victory`,
      ],
      ["six watched", watched(ended(await six())), 6, "Bea wins"],
    ];
    for (const [name, moment, players, headline] of games) {
      // Another game each time, so that each result opens anew.
      server.update(moment, name);
      await expect(dialogOf(page).getByRole("heading", { level: 2 })).toHaveText(headline);
      const revealed = page.getByRole("region", { name: /'s Influences$/ }).getByRole("img");
      await expect(revealed).toHaveCount(name.includes("sharing") ? 0 : 4);
      const rows = bodyOf(page).getByRole("list", { name: "Players" }).getByRole("listitem");
      await expect(rows).toHaveCount(players);
      expect(await faults(page), name).toEqual([]);
      // The number is public for the player who revealed them, and for no other.
      await expect(rows.getByRole("img", { name: "Influences 4 of 4, met" }), name).toHaveCount(
        name.includes("sharing") ? 0 : 1,
      );
      await expect(rows.getByRole("img", { name: /^Influences/ }), name).toHaveCount(
        name.includes("sharing") ? 0 : 1,
      );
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
