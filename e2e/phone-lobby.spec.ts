import type { Locator, Page } from "@playwright/test";
import type { LobbyGame } from "../src/protocol/messages.ts";
import { expect, test } from "./fixtures.ts";
import { late, over, waitingOn, type Moment } from "./phone/games.ts";
import { PHONES, Touch, clock, middles, type Spot } from "./phone/touch.ts";
import { openTable, openLobby } from "./server.ts";

// Row P7 of docs/working/mobile-take2/plan.md: the screens outside the table on a phone, and the
// way there. A screen that replaces another under a finger takes no touch for 700 ms, so a second
// tap on "Back to lobby" creates and joins nothing.

let four: Moment;
let ended: Moment;
test.beforeAll(async () => {
  four = await late();
  ended = await over();
});

const open = (id: string): LobbyGame => ({
  id,
  creator: "Bartholomew",
  seats: 4,
  humansWanted: 3,
  humans: ["Bartholomew", "Cy"],
  bots: 1,
  options: { influences: true, kickstarter: false, botBrain: "builtin" },
});
/** Enough open games that "Join" stands under most of a small screen. */
const OPEN = ["o1", "o2", "o3", "o4"].map(open);

const dialog = (page: Page) => page.getByRole("dialog").last();
const spotOf = async (target: Locator): Promise<Spot> => {
  const [spot] = await middles(target);
  if (spot === undefined) throw new Error("not on the screen");
  return spot;
};

/** The three ways out of a game: the moment, the taps that lead there, and the press that leaves. */
const ways: Record<string, (page: Page) => readonly [Moment, () => Promise<void>, Locator]> = {
  "Back to lobby in the result": (page) => [
    ended,
    async () => {
      await expect(dialog(page)).toContainText("Bea wins");
    },
    dialog(page).getByRole("button", { name: "Back to lobby" }),
  ],
  "Back to lobby in the prompt": (page) => [
    ended,
    async () => {
      await clock.wait(page, 700);
      await dialog(page).getByRole("button", { name: "Explore the table" }).tap();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    },
    page.getByRole("button", { name: "Back to lobby" }),
  ],
  "the confirming Leave game": (page) => [
    waitingOn(four, 1),
    async () => {
      await page.getByRole("navigation").getByRole("button", { name: "More" }).tap();
      await clock.wait(page, 700);
      await dialog(page).getByRole("button", { name: "Leave game" }).tap();
      await expect(dialog(page)).toContainText("Leave game?");
    },
    dialog(page).getByRole("button", { name: "Leave game" }),
  ],
};

for (const [width, height] of PHONES) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("a second tap where a game was left creates, joins and changes nothing", async ({
      page,
    }) => {
      await clock.hold(page);
      const server = await openTable(page, waitingOn(four, 1));
      await clock.still(page);
      const asked = () => server.sent.filter(({ type }) => type.startsWith("lobby."));
      const leaves = () => server.sent.filter(({ type }) => type === "game.leave").length;
      let game = 1;
      for (const [name, way] of Object.entries(ways)) {
        const [moment, opens, button] = way(page);
        // With games to join, and once with none, where the form lies higher.
        for (const listed of game === 1 ? [[], OPEN] : [OPEN]) {
          const what = `${name}, ${String(listed.length)} games`;
          game += 1;
          server.update(moment, `g${String(game)}`);
          await expect(page.locator('[data-layout="phone"]'), what).toBeAttached();
          // The table came under a finger too: it settles first.
          await clock.wait(page, 700);
          await opens();
          await clock.wait(page, 700);
          const { x, y } = await spotOf(button);
          const before = leaves();
          await page.touchscreen.tap(x, y);
          await expect.poll(leaves, what).toBe(before + 1);
          server.lobby(listed);
          await expect(page.getByRole("button", { name: "Create game" }), what).toBeAttached();
          // Every control on the screen as well as the place itself, with its top and its foot:
          // what lies under the finger depends on the lobby.
          const spots = [
            ...[0, -18, 18].map((by) => ({ x, y: y + by })),
            ...(await middles(page.locator("main button, main input"))),
          ];
          let now = 0;
          for (const at of [60, 300, 690]) {
            await clock.wait(page, at - now);
            now = at;
            for (const spot of spots) await page.touchscreen.tap(spot.x, spot.y);
            expect(asked(), `${what}, ${String(at)} ms`).toEqual([]);
          }
          expect(leaves(), what).toBe(before + 1);
          await expect(page.locator("main :focus"), what).toHaveCount(0);
          await expect(page.locator("main input:checked"), what).toHaveCount(0);
          await expect(page.getByRole("spinbutton").first(), what).toHaveValue("2");
        }
      }
      // After the wait one tap is one press.
      await clock.wait(page, 10);
      await page.getByRole("button", { name: "Create game" }).tap();
      expect(asked()).toHaveLength(1);
    });

    test("a finger down before the lobby comes presses nothing when it lifts after 700 ms", async ({
      page,
    }) => {
      await clock.hold(page);
      const server = await openLobby(page, OPEN);
      await clock.still(page);
      await page.getByRole("textbox", { name: "Name" }).fill("Ann");
      await page.getByRole("button", { name: "Enter the lobby" }).tap();
      const main = page.locator("main button, main input");
      await expect(page.getByRole("button", { name: "Create game" })).toBeAttached();
      const spots = await middles(main);
      const touch = await Touch.on(page);
      const asked = () => server.sent.filter(({ type }) => type.startsWith("lobby.")).length;
      let game = 1;
      for (const spot of spots) {
        game += 1;
        server.update(waitingOn(four, 1), `g${String(game)}`);
        await expect(page.locator('[data-layout="phone"]')).toBeAttached();
        await clock.wait(page, 700);
        await touch.send("touchStart", [{ ...spot, id: 1 }]);
        server.lobby(OPEN);
        await expect(page.getByRole("button", { name: "Create game" })).toBeAttached();
        await clock.wait(page, 800);
        await touch.send("touchEnd", []);
        // The browser's click comes in a task of its own.
        await page.waitForTimeout(40);
        const what = `${String(spot.x)},${String(spot.y)}`;
        expect(asked(), what).toBe(0);
        await expect(page.locator("main input:checked"), what).toHaveCount(0);
        await expect(page.locator("main :focus"), what).toHaveCount(0);
        await expect(page.getByRole("spinbutton").first(), what).toHaveValue("2");
      }
      // The next touch is a press again.
      await page.getByRole("button", { name: "Create game" }).tap();
      expect(asked()).toBe(1);
    });

    test("each screen takes no second tap of the press that led to it", async ({ page }) => {
      await clock.hold(page);
      const server = await openLobby(page, OPEN);
      await clock.still(page);
      const kinds = () => server.sent.map(({ type }) => type);
      await page.getByRole("textbox", { name: "Name" }).fill("Ann");
      const twice = async (button: Locator, next: () => void, shows: Locator) => {
        await button.scrollIntoViewIfNeeded();
        const { x, y } = await spotOf(button);
        const before = kinds().length;
        await page.touchscreen.tap(x, y);
        await expect.poll(() => kinds().length).toBe(before + 1);
        next();
        await expect(shows).toBeVisible();
        for (const wait of [120, 570]) {
          await clock.wait(page, wait);
          await page.touchscreen.tap(x, y);
          for (const spot of await middles(page.locator("main button"))) {
            await page.touchscreen.tap(spot.x, spot.y);
          }
        }
        expect(kinds().length).toBe(before + 1);
        await clock.wait(page, 20);
      };
      const lobby = page.getByRole("heading", { name: "Create a game" });
      const waiting = page.getByRole("heading", { name: "Waiting for players" });
      const mine: LobbyGame = { ...open("mine"), creator: "Ann", humans: ["Ann"] };
      await twice(page.getByRole("button", { name: "Enter the lobby" }), () => {}, lobby);
      await twice(
        page.getByRole("button", { name: "Create game" }),
        () => {
          server.lobby([mine]);
        },
        waiting,
      );
      await twice(
        page.getByRole("button", { name: "Leave" }),
        () => {
          server.lobby(OPEN);
        },
        lobby,
      );
      expect(kinds()).toEqual(["hello", "lobby.create", "game.leave"]);
    });

    test("a name, a game for two, the wait and the start, by touch alone", async ({
      page,
      newPlayer,
    }) => {
      const phone = `P${String(width)}${String(height)}`;
      const whole = async (screen: string) => {
        // Not innerWidth: a phone widens that with the page, so the difference would always be 0.
        const wide = await page.evaluate(() => {
          const { scrollWidth, clientWidth } = document.documentElement;
          return scrollWidth - clientWidth;
        });
        expect(wide, screen).toBeLessThanOrEqual(0);
        const small = await page
          .locator("main button, main input:not([type=checkbox]), main label:has([type=checkbox])")
          .or(page.locator("footer a"))
          .evaluateAll((all) =>
            all.flatMap((one) => {
              const box = one.getBoundingClientRect();
              return box.width < 44 || box.height < 44 ? [one.textContent] : [];
            }),
          );
        expect(small, screen).toEqual([]);
      };
      await page.goto("./");
      const name = page.getByRole("textbox", { name: "Name" });
      await name.tap();
      await name.pressSequentially(phone);
      await whole("Name");
      await page.getByRole("button", { name: "Enter the lobby" }).tap();
      const create = page.getByRole("button", { name: "Create game" });
      await expect(create).toBeVisible();
      await whole("Lobby");
      // Two numbers share a row: the words over one do not run into the other.
      const between = await page.locator("form label:has([type=number])").evaluateAll((all) => {
        const [first, second] = all.map((one) => one.getBoundingClientRect().left);
        return second - first - all[0].scrollWidth;
      });
      expect(between).toBeGreaterThanOrEqual(8);
      // A tap selects the number, so that a digit replaces it; the buttons beside it count.
      const players = page.getByRole("spinbutton", { name: /^Players/ });
      const selected = () => page.evaluate(() => String(window.getSelection()));
      await players.tap();
      await expect.poll(selected).toBe("2");
      await page.keyboard.type("5");
      await expect(players).toHaveValue("5");
      await expect.poll(selected).toBe("5");
      // So does the next digit, without another tap.
      await page.keyboard.type("3");
      await expect(players).toHaveValue("3");
      await page.getByRole("button", { name: "More players", exact: true }).tap();
      await page.getByRole("button", { name: "More non-human players" }).tap();
      await page.getByRole("button", { name: "More non-human players" }).tap();
      await expect(page.getByRole("spinbutton", { name: /^Players/ })).toHaveValue("4");
      await expect(page.getByRole("spinbutton", { name: "Non-human players" })).toHaveValue("2");
      await page.getByRole("checkbox", { name: "Influences" }).tap();
      await create.tap();
      await expect(page.getByRole("heading", { name: "Waiting for players" })).toBeVisible();
      await expect(page.getByRole("listitem")).toHaveCount(4);
      await whole("Waiting");
      const other = await newPlayer();
      await other.goto("./");
      await other.getByRole("textbox", { name: "Name" }).fill(`Q${phone}`);
      await other.getByRole("button", { name: "Enter the lobby" }).click();
      await other
        .getByRole("listitem")
        .filter({ hasText: phone })
        .getByRole("button", { name: "Join" })
        .click();
      await expect(page.locator('[data-layout="phone"]')).toBeVisible();
      await expect(page.getByRole("tab")).toHaveCount(4);
    });
  });
}

test.describe("a window that a keyboard made low", () => {
  test.use({ viewport: { width: 390, height: 364 }, hasTouch: true, isMobile: true });

  test("an upright phone keeps one column, and the narrowest on its side has two", async ({
    page,
  }) => {
    await openLobby(page, OPEN);
    await page.getByRole("textbox", { name: "Name" }).fill("Ann");
    await page.getByRole("button", { name: "Enter the lobby" }).tap();
    const create = page.getByRole("heading", { name: "Create a game" });
    const games = page.getByRole("heading", { name: "Open games" });
    await expect(create).toBeVisible();
    for (const [width, height, columns] of [
      [390, 364, 1],
      [568, 320, 2],
    ] as const) {
      await page.setViewportSize({ width, height });
      const left = async (target: Locator) => (await target.boundingBox())?.x ?? 0;
      const apart = (await left(create)) - (await left(games));
      expect(apart > 100 ? 2 : 1, `${String(width)} wide`).toBe(columns);
      const cut = await page.locator("main button, main input, main p").evaluateAll((all) =>
        all.flatMap((one) => {
          const { right, width: wide } = one.getBoundingClientRect();
          const least = one.matches("[type=number]") ? 32 : 20;
          return right > innerWidth || wide < least ? [one.textContent] : [];
        }),
      );
      expect(cut, `${String(width)} wide`).toEqual([]);
    }
  });
});

for (const [width, height, rows] of [
  [320, 568, 2],
  [390, 844, 1],
] as const) {
  test.describe(`the two numbers at ${String(width)} px`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("each has room to show, and no label runs into the other", async ({ page }) => {
      await openLobby(page, []);
      await page.getByRole("textbox", { name: "Name" }).fill("Ann");
      await page.getByRole("button", { name: "Enter the lobby" }).tap();
      await expect(page.getByRole("button", { name: "Create game" })).toBeVisible();
      const fields = await page.locator("form label:has([type=number])").evaluateAll((all) =>
        all.map((one) => {
          const words = document.createRange();
          words.selectNode(one.firstChild ?? one);
          const { left, right, top, bottom } = words.getBoundingClientRect();
          const input = one.querySelector("input");
          if (input === null) throw new Error("no field");
          const { paddingLeft, paddingRight, borderLeftWidth } = getComputedStyle(input);
          const edges = [paddingLeft, paddingRight, borderLeftWidth, borderLeftWidth];
          const room = edges.reduce(
            (left, edge) => left - parseFloat(edge),
            input.getBoundingClientRect().width,
          );
          return { left, right, top, bottom, room };
        }),
      );
      const [first, second] = fields;
      expect(first.right <= second.left || first.bottom <= second.top).toBe(true);
      expect(new Set(fields.map(({ top }) => Math.round(top))).size).toBe(rows);
      for (const { room, right } of fields) {
        // A digit of 16 px is about 10 px wide.
        expect(room).toBeGreaterThanOrEqual(16);
        expect(right).toBeLessThanOrEqual(width);
      }
    });
  });
}

for (const [width, height, phone] of [
  [320, 568, true],
  [1280, 720, false],
] as const) {
  test.describe(`a refusal at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: phone, isMobile: phone });

    test("a refused Create game says why where the player looks, once", async ({ page }) => {
      const server = await openLobby(page, []);
      await page.getByRole("textbox", { name: "Name" }).fill("Ann");
      await page.getByRole("button", { name: "Enter the lobby" }).click();
      const create = page.getByRole("button", { name: "Create game" });
      await expect(create).toBeVisible();
      await page.waitForTimeout(700);
      await create.scrollIntoViewIfNeeded();
      await create.click();
      await expect.poll(() => server.sent.at(-1)?.type).toBe("lobby.create");
      server.refuse("bad_message");
      await expect(page.getByText("Not now.")).toHaveCount(1);
      await expect(page.getByRole("alert")).toHaveText("Not now.");
      await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
    });
  });
}

test("with a keyboard a digit before or behind a number replaces it", async ({ page }) => {
  await openLobby(page, []);
  await page.getByRole("textbox", { name: "Name" }).fill("Ann");
  await page.getByRole("button", { name: "Enter the lobby" }).click();
  const players = page.getByRole("spinbutton", { name: /^Players/ });
  await players.click();
  for (const [at, digit, number] of [
    ["End", "3", "3"],
    ["Home", "5", "5"],
    ["Home", "0", "2"],
    ["End", "0", "2"],
    ["End", "9", "6"],
  ]) {
    await players.press(at);
    await players.press(digit);
    await expect(players).toHaveValue(number);
  }
  await players.press("ArrowDown");
  await expect(players).toHaveValue("5");
});
