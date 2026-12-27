import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import * as choices from "./phone/choices.ts";
import { everyKind } from "./phone/decisions.ts";
import { late, over, six, waitingOn, withPiles, type Moment } from "./phone/games.ts";
import { SIDES, clock, middles, risen, tapOutside } from "./phone/touch.ts";
import { openTable, openHeld, openLobby } from "./server.ts";

// A phone on its side: the Base on the left, all that is pressed on the right. The prompt's
// buttons lie where a sheet has its title there, so each control that opens or closes something
// is tapped twice with a prompt that sends under it. The places alone keep those taps apart; the
// waits of the buttons are tested where places do meet (phone-decide, phone-choices).

let four: Moment;
let ended: Moment;
let sixSeats: Moment;
test.beforeAll(async () => {
  four = await late();
  ended = await over();
  sixSeats = await six();
});

const kind = (name: string) => {
  const found = everyKind(four).find((asking) => asking.kind === name);
  if (found === undefined) throw new Error(name);
  return found.moment;
};

/** The moment with a decision id of its own: the table sends one id only once. */
function fresh({ view, events }: Moment, id: string): Moment {
  const { pending } = view;
  if (pending === null || !("options" in pending)) throw new Error("nothing asked");
  return { view: { ...view, pending: { ...pending, id } }, events };
}

const dialog = (page: Page) => page.getByRole("dialog");
const stage = (page: Page) => page.getByTestId("phone-stage");
const bar = (page: Page) => page.getByRole("navigation", { name: "Table" });
const hand = (page: Page) => page.getByRole("list", { name: "Your hand" });
const prompt = (page: Page) => page.getByRole("region", { name: /decision/i });

async function boxOf(target: Locator) {
  const box = await target.boundingBox();
  if (box === null) throw new Error("not drawn");
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}

/** What leaves the game or answers a decision. */
const sent = (server: { readonly sent: readonly { readonly type: string }[] }) =>
  server.sent.filter(({ type }) => type === "game.decide" || type === "game.leave");

for (const [width, height] of SIDES) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("the Base is on the left, the prompt, the hand, the bar and each sheet on the right", async ({
      page,
    }) => {
      const server = await openTable(page, four);
      const base = await boxOf(stage(page));
      const table = await boxOf(bar(page));
      expect(table.bottom).toBeLessThanOrEqual(height);
      for (const target of [prompt(page), hand(page), bar(page)]) {
        expect((await boxOf(target)).x).toBeGreaterThanOrEqual(base.right);
      }
      // Whose Base it is, in one line above the cards.
      expect((await boxOf(page.getByRole("heading", { level: 2 }))).height).toBeLessThan(30);
      // Each card of the hand is whole: it can be read, not only recognised.
      await expect(hand(page).getByRole("button").first()).toBeInViewport({ ratio: 1 });
      await bar(page).getByRole("button", { name: "More" }).tap();
      expect((await boxOf(dialog(page))).x).toBeGreaterThanOrEqual(base.right - 8);
      await dialog(page).getByRole("button", { name: "Close" }).tap();
      server.update(kind("build"));
      await hand(page)
        .getByRole("button", { name: /^J. Lagg Telescope/ })
        .tap();
      await dialog(page).getByRole("button", { name: "Build this Module" }).tap();
      const build = await boxOf(page.getByRole("region", { name: "Build" }));
      expect(build.x).toBeGreaterThanOrEqual(base.right);
      expect(table.y - build.bottom).toBeLessThan(12);
      const scrolls = await page.evaluate(() => [
        document.documentElement.scrollHeight - innerHeight,
        document.documentElement.scrollWidth - innerWidth,
      ]);
      expect(scrolls).toEqual([0, 0]);
    });

    test("another player's Base names its Orbs and its hand in one line", async ({ page }) => {
      await openHeld(page, four);
      for (const { name, handSize } of four.view.players.slice(1)) {
        await page.getByRole("tab", { name: new RegExp(`^${name}`) }).tap();
        const hand = page
          .getByRole("tabpanel")
          .getByText(`Hand ${String(handSize)}`)
          .first();
        await expect(hand, name).toBeInViewport({ ratio: 0.9 });
      }
    });

    test("a double tap on what opens or closes a sheet or the reader never sends", async ({
      page,
    }) => {
      test.slow();
      const server = await openHeld(page, waitingOn(four, 1));
      const clear = async () => {
        while ((await dialog(page).count()) > 0) await page.keyboard.press("Escape");
        await clock.wait(page, 700);
      };
      const openers: Record<string, Locator> = {
        Supply: bar(page).getByRole("button", { name: /Supply/ }),
        Discard: bar(page).getByRole("button", { name: /Discard/ }),
        Log: bar(page).getByRole("button", { name: "Log" }),
        More: bar(page).getByRole("button", { name: "More" }),
        "a card of the hand": hand(page).getByRole("button").nth(2),
        "a card of the Base": stage(page).locator('[data-instance="c1"]'),
      };
      for (const [asked, moment] of [
        ["Do not Build", kind("build")],
        ["Choose…", choices.order(four)],
        ["Back to lobby", ended],
      ] as const) {
        await clear();
        server.update(moment);
        await expect(prompt(page), asked).toContainText(asked);
        for (const [name, opener] of Object.entries(openers)) {
          await clear();
          const [spot] = await middles(opener);
          // The first tap after an update: what it started may begin its wait after the clock
          // moved, and then waits anew.
          await expect(async () => {
            await clock.wait(page, 700);
            if ((await dialog(page).count()) === 0) await opener.tap({ force: true });
            await expect(dialog(page), name).toHaveCount(1, { timeout: 250 });
          }).toPass({ timeout: 8_000 });
          const closes = await middles(dialog(page).getByRole("button", { name: "Close" }));
          expect(closes.length, name).toBeGreaterThan(0);
          for (const wait of [250, 640]) {
            const what = `${asked}, ${name}, ${String(wait)} ms`;
            await clear();
            await page.touchscreen.tap(spot.x, spot.y);
            await clock.wait(page, wait);
            await page.touchscreen.tap(spot.x, spot.y);
            expect(sent(server), `${what}, opens`).toEqual([]);
            for (const { x, y } of closes) {
              await clear();
              await opener.tap({ force: true });
              await expect(dialog(page), what).toHaveCount(1);
              await clock.wait(page, 700);
              await page.touchscreen.tap(x, y);
              await expect(dialog(page), what).toHaveCount(0);
              await clock.wait(page, wait);
              await page.touchscreen.tap(x, y);
              await clock.wait(page, 30);
              expect(sent(server), `${what}, closes`).toEqual([]);
            }
          }
        }
      }
    });

    test("a short sheet has its buttons that send at the foot of the column", async ({ page }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      for (const [name, moment, opener] of [
        ["choose one", choices.chooseOne(four), "Choose…"],
        ["players", choices.target(four), "Choose…"],
        ["the list", choices.steal(four), "List…"],
        ["a Build", kind("build"), "List…"],
      ] as const) {
        await clock.wait(page, 700);
        server.update(moment);
        const opens = prompt(page).getByRole("button", { name: opener });
        await expect(opens, name).toBeAttached();
        if (opener === "List…") await opens.tap();
        const last = dialog(page).locator("[data-commit]").last();
        await expect(last, name).toBeAttached();
        await risen(dialog(page));
        const foot = (await boxOf(dialog(page))).bottom - (await boxOf(last)).bottom;
        const more = await dialog(page).getAttribute("data-more");
        // Do not Build is pinned there, away from the button that opened the list.
        if (more === null || name === "a Build") expect(foot, name).toBeLessThan(40);
        if (name === "a Build") {
          await expect(last).toHaveText("Do not Build");
          await clock.wait(page, 700);
          await expect(last).toHaveAttribute("data-armed", "");
          for (const side of ["above", "below", "left", "right"] as const) {
            await tapOutside(page, last, side);
          }
          await page.waitForTimeout(40);
          expect(sent(server)).toEqual([]);
        }
        await page.keyboard.press("Escape");
        await expect(dialog(page)).toHaveCount(0);
      }
    });

    test("nothing to press lies under the notch or the home bar", async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      const insets = { left: 47, right: 47, bottom: 21, top: 0 };
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
      const clear = async (where: string, scrolls = false) => {
        const controls = page.locator("button:visible, input:visible, a:visible, [role=tab]");
        const outside = await controls.evaluateAll(
          (all, [right, bottom, scrolls]) =>
            all.flatMap((one) => {
              const box = one.getBoundingClientRect();
              const x = box.x + box.width / 2;
              const y = box.y + box.height / 2;
              // A card of the hand, of a sheet or of a Base beyond the edge is swiped into view.
              if (one.closest("ul, ol, [data-testid=phone-stage]") !== null) return [];
              const below = !(scrolls as boolean) && box.bottom > (bottom as number) + 0.5;
              const out = box.x < 46.5 || box.right > (right as number) + 0.5 || below;
              return out ? [`${one.textContent} ${String(x)},${String(y)}`] : [];
            }),
          [width - 47, height - 21, scrolls] as const,
        );
        expect(outside, where).toEqual([]);
      };
      const server = await openLobby(page, []);
      await clear("Name", true);
      await page.getByRole("textbox", { name: "Name" }).fill("Ann");
      await page.getByRole("button", { name: "Enter the lobby" }).click();
      await expect(page.getByRole("button", { name: "Create game" })).toBeAttached();
      await clear("Lobby", true);
      server.update(kind("build"));
      await expect(prompt(page)).toContainText("Do not Build");
      await clear("the table");
      await bar(page).getByRole("button", { name: "More" }).tap();
      await clear("More");
      await dialog(page).getByRole("button", { name: "Close" }).tap();
      await hand(page).getByRole("button").first().tap();
      await clear("the reader");
    });
  });
}

test.describe("a phone that is turned", () => {
  for (const [upright, side] of [
    [
      { width: 390, height: 664 },
      { width: 750, height: 340 },
    ],
    [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ],
    [
      { width: 360, height: 640 },
      { width: 640, height: 360 },
    ],
  ]) {
    test.describe(`${String(side.width)}x${String(side.height)}`, () => {
      test.use({ viewport: upright, hasTouch: true, isMobile: true });

      test("an open sheet keeps its title, Close and every button in reach, both ways", async ({
        page,
      }) => {
        test.slow();
        const server = await openHeld(page, waitingOn(four, 1));
        const sheets = {
          "choose one": choices.chooseOne(four),
          "six players": choices.target(sixSeats),
          order: choices.order(four),
          "six switches": choices.flip(sixSeats, "any"),
          Supply: withPiles(four, 12, 15),
        };
        const whole = async (what: string) => {
          const height = page.viewportSize()?.height ?? 0;
          await expect.poll(() => page.evaluate(() => innerHeight), what).toBe(height);
          const sheet = await boxOf(dialog(page));
          expect(sheet.y, what).toBeGreaterThanOrEqual(0);
          expect(sheet.bottom, what).toBeLessThanOrEqual(height + 0.5);
          // Upright the tabs and part of the stage stay in view over it.
          if (height > 500) expect(sheet.height, what).toBeLessThanOrEqual(height * 0.7 + 1);
          // The title, Close and each other control, scrolled to if its sheet can bring it.
          const lost = await dialog(page).evaluate((element) =>
            [...element.querySelectorAll("h2, button")].flatMap((one) => {
              one.scrollIntoView({ block: "nearest" });
              const { top, bottom } = one.getBoundingClientRect();
              const inside = top >= -0.5 && bottom <= innerHeight + 0.5;
              const middle = document.elementFromPoint(
                one.getBoundingClientRect().x + one.getBoundingClientRect().width / 2,
                (top + bottom) / 2,
              );
              const reached = one.contains(middle) || one.tagName === "H2";
              return inside && reached ? [] : [one.textContent];
            }),
          );
          expect(lost, what).toEqual([]);
        };
        for (const [name, moment] of Object.entries(sheets)) {
          for (const [from, to] of [
            [upright, side],
            [side, upright],
          ]) {
            const what = `${name}, from ${String(from.width)} to ${String(to.width)} wide`;
            await page.setViewportSize(from);
            await clock.wait(page, 700);
            server.update(moment);
            if (name === "Supply") {
              await bar(page)
                .getByRole("button", { name: /Supply/ })
                .tap();
            }
            await expect(dialog(page), what).toHaveCount(1);
            await risen(dialog(page));
            // After the time in which a sheet that opened by itself takes no touch.
            await clock.wait(page, 700);
            await page.setViewportSize(to);
            await whole(what);
            await page.setViewportSize(from);
            await whole(`${what} and back`);
            await page.keyboard.press("Escape");
            await expect(dialog(page)).toHaveCount(0);
            server.update(waitingOn(four, 1));
            await expect(page.getByRole("region", { name: "Your decision" })).toHaveCount(0);
          }
        }
      });

      test("the Build bar keeps its Module and its place, and the reader its button", async ({
        page,
      }) => {
        const server = await openHeld(page, waitingOn(four, 1));
        const build = page.getByRole("region", { name: "Build", exact: true });
        const confirm = build.getByRole("button", { name: "Confirm Build" });
        const reader = dialog(page).locator("[data-commit]");
        const turn = async (to: typeof upright) => {
          await page.setViewportSize(to);
          await expect.poll(() => page.evaluate(() => innerHeight)).toBe(to.height);
        };
        const pressed = async (button: Locator, what: string) => {
          await expect(button, what).toBeInViewport({ ratio: 1 });
          await clock.wait(page, 700);
          await expect(button, what).toHaveAttribute("data-armed", "");
          await button.tap();
        };
        let count = 0;
        for (const [from, to] of [
          [upright, side],
          [side, upright],
        ]) {
          const what = `from ${String(from.width)} to ${String(to.width)} wide`;
          await turn(from);
          await clock.wait(page, 700);
          server.update(fresh(kind("build"), `b${String(count)}`));
          await hand(page)
            .getByRole("button", { name: /^J. Lagg Telescope/ })
            .tap();
          await dialog(page).getByRole("button", { name: "Build this Module" }).tap();
          await stage(page).locator('[data-offer-cell="-3,-3"]').tap();
          await expect(build.getByRole("status")).toContainText("J. Lagg Telescope here?");
          const says = await build.getByRole("status").innerText();
          await turn(to);
          expect(await build.getByRole("status").innerText(), what).toBe(says);
          for (const control of await build.getByRole("button").all()) {
            await expect(control, what).toBeInViewport({ ratio: 1 });
          }
          await expect(stage(page).locator("[data-offer-preview]"), what).toBeInViewport();
          await pressed(confirm, what);
          count += 1;
          await expect.poll(() => sent(server).length, what).toBe(count);
          expect(sent(server).at(-1), what).toMatchObject({ option: "c55:-3,-3,0" });

          await turn(from);
          server.update(waitingOn(four, 1));
          await clock.wait(page, 700);
          server.update(fresh(kind("discard"), `r${String(count)}`));
          await hand(page)
            .getByRole("button", { name: /^Oort Dome/ })
            .tap();
          const label = await reader.innerText();
          await turn(to);
          await expect(reader, what).toHaveText(label);
          for (const close of await dialog(page).getByRole("button", { name: "Close" }).all()) {
            await expect(close, what).toBeInViewport({ ratio: 1 });
          }
          await pressed(reader, what);
          count += 1;
          await expect.poll(() => sent(server).length, what).toBe(count);
          server.update(waitingOn(four, 1));
        }
      });
    });
  }
});

test.describe("other windows of a phone", () => {
  test.use({ viewport: { width: 750, height: 340 }, hasTouch: true, isMobile: true });

  test("the first row of the Supply shows its names whole, with nothing over them", async ({
    page,
  }) => {
    const server = await openTable(page, withPiles(four, 12, 15));
    await bar(page)
      .getByRole("button", { name: /Supply/ })
      .tap();
    for (const [width, height, count] of [
      [750, 340, 12],
      [667, 320, 12],
      [640, 360, 12],
      [568, 320, 5],
      [667, 375, 5],
    ] as const) {
      const size = `${String(width)}x${String(height)}`;
      server.update(withPiles(four, count, 15));
      await page.setViewportSize({ width, height });
      await expect(dialog(page).getByRole("listitem")).toHaveCount(count);
      const [names, end] = await dialog(page).evaluate((sheet) => {
        const body = sheet.querySelector("ul")?.parentElement?.getBoundingClientRect();
        const all = [...sheet.querySelectorAll("li button > span:last-child")].map((name) => ({
          bottom: name.getBoundingClientRect().bottom,
          cut: name.scrollHeight > name.clientHeight + 1 || name.scrollWidth > name.clientWidth,
        }));
        return [all, body?.bottom ?? 0] as const;
      });
      const row = names.filter(({ bottom }) => bottom <= end + 0.5);
      expect(row.length, size).toBeGreaterThanOrEqual(4);
      expect(
        row.slice(0, 4).filter(({ cut }) => cut),
        size,
      ).toEqual([]);
    }
  });

  test("an upright table in a low window keeps a Base to see and a hand to press", async ({
    page,
  }) => {
    await openHeld(page, four);
    for (const [width, height, room] of [
      [390, 364, 70],
      [360, 340, 44],
    ] as const) {
      const size = `${String(width)}x${String(height)}`;
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.evaluate(() => innerHeight)).toBe(height);
      expect((await boxOf(stage(page))).height, size).toBeGreaterThanOrEqual(room);
      const card = await boxOf(hand(page).getByRole("button").first());
      expect(card.height, size).toBeGreaterThanOrEqual(44);
      expect((await boxOf(bar(page))).bottom, size).toBeLessThanOrEqual(height + 0.5);
      await page.getByRole("tab", { name: /^Cy/ }).tap();
      expect((await boxOf(stage(page))).height, size).toBeGreaterThanOrEqual(room - 20);
      const back = page.getByRole("button", { name: "Your Base" });
      expect((await boxOf(back)).height, size).toBeGreaterThanOrEqual(44);
      await back.tap();
    }
  });

  test("one that is narrow and low is no phone on its side", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 364 });
    await openTable(page, choices.target(four));
    await expect(dialog(page)).toHaveCount(1);
    await risen(dialog(page));
    expect((await boxOf(dialog(page))).width).toBe(390);
    await expect(dialog(page).getByRole("button", { name: /^Hide/ })).toBeAttached();
    await page.setViewportSize({ width: 568, height: 320 });
    await expect(dialog(page).getByRole("button", { name: /^Hide/ })).toHaveCount(0);
    expect((await boxOf(dialog(page))).x).toBeGreaterThan(200);
  });
});
