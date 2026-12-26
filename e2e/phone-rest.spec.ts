import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import * as choices from "./phone/choices.ts";
import { everyKind } from "./phone/decisions.ts";
import { late, openHeld, waitingOn, type FakeServer, type Moment } from "./phone/games.ts";
import { PHONES, Touch, clock, middles, stageCentre } from "./phone/touch.ts";

// Rule 6 of the concept: updates do not move the player. A decision that follows your own choice
// opens by itself, one that follows any other touch waits in the prompt, and a sheet that opened
// by itself takes no touch for 700 ms. Also what a refusal and another game leave behind. The
// page's clock is held still, so every time named here is exact.

let four: Moment;
let prompted: Moment;
let inHand: Moment;
test.beforeAll(async () => {
  four = await late();
  const kind = (name: string) => {
    const found = everyKind(four).find((asking) => asking.kind === name);
    if (found === undefined) throw new Error(name);
    return found.moment;
  };
  prompted = kind("agent");
  inHand = kind("discard");
});

const decides = (server: FakeServer) => server.sent.filter(({ type }) => type === "game.decide");
const dialog = (page: Page) => page.getByRole("dialog");
const title = (page: Page) => dialog(page).last().getByRole("heading", { level: 2 });
const prompt = (page: Page) => page.getByRole("region", { name: "Your decision" });

let asked = 0;
/** The moment with a decision id of its own: the table sends one id only once. */
function fresh({ view, events }: Moment): Moment {
  const { pending } = view;
  if (pending === null || !("options" in pending)) throw new Error("nothing asked");
  return { view: { ...view, pending: { ...pending, id: `f${String(asked++)}` } }, events };
}

/** Three places a choice is sent from, each with the press that sends it. */
const presses = (): readonly (readonly [string, Moment, (page: Page) => Promise<void>])[] => [
  [
    "the prompt",
    prompted,
    async (page) => {
      await clock.wait(page, 700);
      await page.getByRole("button", { name: "Go on to the Main Action" }).tap();
    },
  ],
  [
    "a sheet",
    choices.chooseOne(four),
    async (page) => {
      await expect(dialog(page)).toHaveCount(1);
      await clock.wait(page, 700);
      await dialog(page).getByRole("button", { name: "Flip a Station" }).tap();
    },
  ],
  [
    "the reader",
    inHand,
    async (page) => {
      await page
        .getByRole("list", { name: "Your hand" })
        .getByRole("button", { name: /^Oort Dome/ })
        .tap();
      await clock.wait(page, 700);
      await dialog(page).locator("[data-commit]").tap();
    },
  ],
];

for (const [width, height] of PHONES) {
  test.describe(`${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("a decision that follows your own choice opens by itself", async ({ page }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      for (const [at, [where, moment, press]] of presses().entries()) {
        await clock.wait(page, 700);
        server.update(fresh(moment));
        await expect(prompt(page), where).toBeAttached();
        await press(page);
        await expect(dialog(page), where).toHaveCount(0);
        expect(decides(server), where).toHaveLength(at + 1);
        // The server answers at once, long before 600 ms have passed.
        await clock.wait(page, 20);
        server.update(fresh(choices.target(four)));
        await expect(title(page), where).toHaveText("Choose a player");
        await page.keyboard.press("Escape");
        server.update(waitingOn(four, 1));
        await expect(prompt(page)).toHaveCount(0);
      }
    });

    test("one that follows any other touch waits in the prompt", async ({ page }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      const touch = await Touch.on(page);
      const [, [, sheet, press]] = presses();
      const centre = await stageCentre(page);
      const touches: Record<string, () => Promise<void>> = {
        "a second tap in the same place": () =>
          page.touchscreen.tap(centre.x, centre.y + centre.y / 3),
        "a tap on another tab": () => page.getByRole("tab", { name: /^Cy/ }).tap(),
        "a finger still down": () => touch.send("touchStart", [{ x: 8, y: centre.y, id: 1 }]),
      };
      for (const [what, does] of Object.entries(touches)) {
        await clock.wait(page, 700);
        server.update(fresh(sheet));
        await expect(prompt(page), what).toBeAttached();
        await press(page);
        await clock.wait(page, 60);
        await does();
        // A tap on a card of the stage opened the reader: the sheet does not come over it.
        const before = await dialog(page).count();
        await clock.wait(page, 60);
        server.update(fresh(choices.target(four)));
        await expect(prompt(page), what).toContainText("Choose a player");
        await expect(prompt(page), what).toHaveAttribute("data-pulse", /.+/);
        await expect(dialog(page), what).toHaveCount(before);
        if (what === "a finger still down") await touch.send("touchEnd", []);
        while ((await dialog(page).count()) > 0) await page.keyboard.press("Escape");
        server.update(waitingOn(four, 1));
        await expect(prompt(page)).toHaveCount(0);
      }
      expect(decides(server)).toHaveLength(3);
    });

    test("a second tap on a prompt button that sends opens nothing when the turn passes", async ({
      page,
    }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      const sends = prompt(page).locator("[data-commit]");
      const log = page.getByRole("region", { name: "Decision", exact: true }).getByRole("button");
      let sent = 0;
      for (const kind of ["agent", "build"]) {
        const asked = everyKind(four).find((asking) => asking.kind === kind);
        if (asked === undefined) throw new Error(kind);
        for (const wait of [60, 250, 450]) {
          const what = `${kind}, ${String(wait)} ms`;
          // At rest: a pulse would draw the buttons anew, perhaps after the clock has moved.
          await clock.wait(page, 700);
          server.update(fresh(asked.moment));
          await expect(sends, what).toHaveCount(1);
          await clock.wait(page, 700);
          await expect(sends, what).toHaveAttribute("data-armed", "");
          const [{ x, y }] = await middles(sends);
          await page.touchscreen.tap(x, y);
          sent += 1;
          await expect.poll(() => decides(server).length, what).toBe(sent);
          await clock.wait(page, 15);
          server.update(waitingOn(four, 1));
          await expect(log, what).toBeVisible();
          await clock.wait(page, wait - 15);
          await page.touchscreen.tap(x, y);
          await clock.wait(page, 20);
          await expect(dialog(page), what).toHaveCount(0);
          await clock.wait(page, 700);
          await log.tap();
          await expect(title(page), what).toHaveText("Log");
          await page.keyboard.press("Escape");
          await expect(dialog(page)).toHaveCount(0);
        }
      }
      expect(decides(server)).toHaveLength(sent);
    });

    test("a sheet that opened by itself takes no touch for 700 ms", async ({ page }) => {
      const server = await openHeld(page, waitingOn(four, 1));
      const touch = await Touch.on(page);
      const bodies = [
        choices.chooseOne(four),
        choices.order(four),
        choices.target(four),
        choices.flip(four, "any"),
        choices.look(four),
      ];
      for (const moment of bodies) {
        await clock.wait(page, 700);
        server.update(moment);
        await expect(dialog(page)).toHaveCount(1);
        const name = await title(page).innerText();
        const drawn = await dialog(page).innerHTML();
        // Every button, switch and card, Close and Hide among them, and a place outside the sheet.
        const spots = [
          ...(await middles(dialog(page).getByRole("button"))),
          ...(await middles(dialog(page).getByRole("switch"))),
          { x: width / 2, y: 30 },
        ];
        expect(spots.length, name).toBeGreaterThan(3);
        let now = 0;
        for (const at of [60, 350, 690]) {
          await clock.wait(page, at - now);
          now = at;
          for (const { x, y } of spots) await page.touchscreen.tap(x, y);
          expect(await dialog(page).innerHTML(), `${name} at ${String(at)} ms`).toBe(drawn);
        }
        // A finger that comes down at 690 ms and lifts on Close after 700 does nothing either.
        const close = dialog(page).getByRole("button", { name: "Close" });
        const [spot] = await middles(close);
        await touch.send("touchStart", [{ ...spot, id: 1 }]);
        await clock.wait(page, 60);
        await touch.send("touchEnd", []);
        await page.waitForTimeout(60);
        await expect(title(page)).toHaveText(name);
        await close.tap();
        await expect(dialog(page)).toHaveCount(0);
        server.update(waitingOn(four, 1));
      }
      expect(decides(server)).toEqual([]);
    });
  });
}

test.describe("what a choice leaves behind", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a refusal enables the buttons again, after their wait", async ({ page }) => {
    const server = await openHeld(page, prompted);
    const goOn = page.getByRole("button", { name: "Go on to the Main Action" });
    await clock.wait(page, 400);
    await goOn.tap();
    await expect(goOn).toBeDisabled();
    // A player who came back: the server's own player still thinks about this decision.
    server.refuse("not_your_decision");
    await expect(goOn).toBeEnabled();
    await clock.wait(page, 390);
    await goOn.tap();
    expect(decides(server)).toHaveLength(1);
    await clock.wait(page, 10);
    await goOn.tap();
    expect(decides(server)).toHaveLength(2);
  });

  test("a window that becomes a desktop does not send the choice again", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 500 });
    const server = await openHeld(page, prompted);
    const phone = page.locator('[data-layout="phone"]');
    const goOn = page.getByRole("button", { name: "Go on to the Main Action" });
    await expect(phone).toBeVisible();
    await clock.wait(page, 400);
    await goOn.tap();
    await expect(goOn).toBeDisabled();
    await page.setViewportSize({ width: 800, height: 501 });
    await expect(phone).toHaveCount(0);
    await goOn.tap();
    await page.setViewportSize({ width: 800, height: 500 });
    await expect(goOn).toBeDisabled();
    await page.setViewportSize({ width: 800, height: 501 });
    await expect(phone).toHaveCount(0);
    expect(decides(server)).toHaveLength(1);
    server.refuse("not_your_decision");
    await expect(page.getByRole("alert")).toBeVisible();
    await goOn.tap();
    await expect.poll(() => decides(server).length).toBe(2);
  });

  test("another game starts with nothing sent and no look opened", async ({ page }) => {
    const server = await openHeld(page, prompted);
    const goOn = page.getByRole("button", { name: "Go on to the Main Action" });
    await clock.wait(page, 400);
    await goOn.tap();
    await expect(goOn).toBeDisabled();
    // Its first decision has the id of the one just sent.
    server.update(prompted, "g2");
    await expect(goOn).toBeEnabled();
    await clock.wait(page, 400);
    await goOn.tap();
    expect(decides(server)).toHaveLength(2);
    server.update({ ...four, events: four.events.slice(0, 2) }, "g3");
    await expect(prompt(page)).toContainText("Your turn: main action");
    server.update({ ...choices.look(four), events: choices.look(four).events.slice(-1) }, "g3");
    await expect(title(page)).toHaveText("Bea’s hand · 3");
  });
});
