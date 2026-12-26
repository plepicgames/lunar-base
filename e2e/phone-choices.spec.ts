import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import * as choices from "./phone/choices.ts";
import { asking } from "./phone/decisions.ts";
import {
  building,
  late,
  openHeld,
  six,
  waitingOn,
  type FakeServer,
  type Moment,
} from "./phone/games.ts";
import { PHONES, SIDES, Touch, clock, risen, tapOutside } from "./phone/touch.ts";

// Row P5 of docs/working/mobile-take2/plan.md: what a decision is about lies beside the buttons
// that send. A choice shows its card, a target the players, a Flip its Stations as switches; a
// Module to steal is picked on its Base; a hand you looked at opens once.

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

let four: Moment;
let sixSeats: Moment;
test.beforeAll(async () => {
  four = await late();
  sixSeats = await six();
});

const decides = (server: FakeServer) =>
  server.sent
    .filter(({ type }) => type === "game.decide")
    .map((sent) => (sent as unknown as { option: string }).option);

const dialog = (page: Page) => page.getByRole("dialog");
const title = (page: Page) => dialog(page).last().getByRole("heading", { level: 2 });
const stage = (page: Page) => page.getByTestId("phone-stage");
const sends = (page: Page) => dialog(page).last().locator("[data-commit]");
const named = (page: Page, name: string | RegExp) =>
  dialog(page).last().getByRole("button", { name, exact: true });
const flipSwitch = (page: Page, name: string) =>
  dialog(page).getByRole("switch", { name: new RegExp(`^Flip ${name}`) });

/** Taps a button once its wait is over. */
async function press(button: Locator) {
  await expect(button).toBeVisible();
  await clock.wait(button.page(), 700);
  await expect(button).toHaveAttribute("data-armed", "");
  await button.tap();
}

/** An update that finds the table at rest, as it does when the player only watches. */
async function arrive(page: Page, server: FakeServer, moment: Moment) {
  await clock.pass(page, 700);
  server.update(moment);
}

test.describe("what the decision is about", () => {
  test.use(PHONE);

  test("a choice shows its card and the card's text", async ({ page }) => {
    const server = await openHeld(page, choices.chooseOne(four));
    await expect(dialog(page).getByRole("img", { name: "Solicitor" })).toBeVisible();
    await expect(dialog(page)).toContainText("On playing this card do one of the following");
    await press(named(page, "Steal Module: Inflatable Habitat"));
    await expect(dialog(page)).toHaveCount(0);
    expect(decides(server)).toEqual(["2"]);
  });

  test("a defence names who played the Agent and puts Do not defend last", async ({ page }) => {
    const server = await openHeld(page, choices.defence(four));
    await expect(title(page)).toHaveText("Bea played Double Agent");
    await expect(dialog(page)).toContainText("Both neighbours of target player");
    await expect(sends(page).last()).toHaveText("Do not defend");
    await press(named(page, "Discard Lunar Alliance to defend"));
    expect(decides(server)).toEqual(["i1"]);
  });

  test("a Flip of two of six Stations sends the option with that set", async ({ page }) => {
    const server = await openHeld(page, choices.flip(sixSeats, 2));
    await expect(dialog(page).getByRole("switch")).toHaveCount(6);
    await expect(sends(page)).toHaveCount(0);
    await expect(named(page, "Choose two Stations")).toBeDisabled();
    await flipSwitch(page, "Bea").tap();
    await expect(named(page, "Choose one more Station")).toBeDisabled();
    await flipSwitch(page, "Eve").tap();
    await expect(flipSwitch(page, "Cy")).toBeDisabled();
    expect(decides(server)).toEqual([]);
    await press(named(page, "Confirm: flip Bea’s and Eve’s Stations"));
    // Seats 1 and 4 as a set of bits.
    expect(decides(server)).toEqual([String(2 + 16)]);
  });

  test("a hidden sheet comes back from the prompt, with the switches as they were", async ({
    page,
  }) => {
    const server = await openHeld(page, choices.flip(four, "any"));
    await flipSwitch(page, "Cy").tap();
    await named(page, "Hide and look at the table").tap();
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole("tab", { name: /^Cy/ }).tap();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Cy’s Base");
    await page.getByRole("button", { name: "Choose…" }).tap();
    await expect(flipSwitch(page, "Cy")).toHaveAttribute("aria-checked", "true");
    await press(named(page, "Confirm: flip Cy’s Station"));
    expect(decides(server)).toEqual(["4"]);
  });
});

test.describe("the order of two cards", () => {
  for (const [width, height] of PHONES) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("shows both cards and both buttons whole, and a tap reads the full text", async ({
        page,
      }) => {
        const pairs = [
          ["inf-space-cowboy-capitalism", "inf-runaway-bureaucracy"],
          // The longest text of an Influence that acts at once.
          ["ks-inf-blood-moon", "inf-space-cowboy-capitalism"],
        ];
        const server = await openHeld(page, waitingOn(four, 1));
        // The third time Bea resolves both.
        for (const [at, pair] of [...pairs, pairs[0]].entries()) {
          await arrive(page, server, choices.order(four, pair, at === 2 ? 1 : 0));
          const rows = dialog(page).getByRole("list", { name: "Cards" }).getByRole("listitem");
          await expect(rows).toHaveCount(2);
          const said = rows.filter({ hasText: "Bea resolves this effect." });
          await expect(said).toHaveCount(at === 2 ? 2 : 0);
          await risen(dialog(page));
          await clock.wait(page, 700);
          for (const row of await rows.all()) await expect(row).toBeInViewport({ ratio: 1 });
          for (const button of await sends(page).all()) {
            await expect(button).toBeInViewport({ ratio: 1 });
            // The card above it is tapped by habit: it keeps 16 px from the button.
            const card = await button.locator("xpath=..").locator("[data-read]").boundingBox();
            const box = await button.boundingBox();
            if (card === null || box === null) throw new Error("not drawn");
            expect(box.y - card.y - card.height).toBeGreaterThanOrEqual(16);
          }
          const last = rows.last().locator("[data-read]");
          await last.tap();
          await expect(dialog(page)).toHaveCount(2);
          await expect(sends(page)).toHaveCount(0);
          // On its side the reader shows the text beside the card.
          if (width < height) await named(page, "Text").tap();
          await expect(dialog(page).last().locator('[aria-current="true"]')).toContainText(
            "THEN that player",
          );
          await named(page, "Close").last().tap();
          await expect(dialog(page)).toHaveCount(1);
          await named(page, "Close").tap();
        }
        expect(decides(server)).toEqual([]);
      });
    });
  }
});

test.describe("nothing is under the fold", () => {
  test.describe("360x640", () => {
    test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

    test("a Flip of any number shows six switches whole", async ({ page }) => {
      await openHeld(page, choices.flip(sixSeats, "any"));
      const switches = dialog(page).getByRole("switch");
      await expect(switches).toHaveCount(6);
      for (const one of await switches.all()) await expect(one).toBeInViewport({ ratio: 1 });
      await expect(dialog(page)).not.toHaveAttribute("data-more");
    });
  });

  for (const [width, height] of SIDES) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("the choices of four players show every button, and a switch moves nothing", async ({
        page,
      }) => {
        const server = await openHeld(page, waitingOn(four, 1));
        const flip = choices.flip(four, 1);
        for (const moment of [
          choices.chooseOne(four),
          choices.defence(four),
          choices.order(four),
          flip,
        ]) {
          await arrive(page, server, moment);
          await expect(dialog(page)).toHaveCount(1);
          await risen(dialog(page));
          await clock.wait(page, 700);
          if (moment !== flip) await expect(sends(page).first()).toBeAttached();
          for (const button of await sends(page).all()) {
            await expect(button).toBeInViewport({ ratio: 1 });
          }
          if (moment !== flip) await named(page, "Close").tap();
        }
        const dee = flipSwitch(page, "Dee");
        const before = await dee.boundingBox();
        await expect(dee).toBeInViewport({ ratio: 1 });
        await dee.tap();
        await expect(dee).toHaveAttribute("aria-checked", "true");
        expect(await dee.boundingBox()).toEqual(before);
      });
    });
  }
});

test.describe("on the Bases", () => {
  test.use(PHONE);

  test("Steal a Module: its Base comes by itself, a tap only selects, the button sends", async ({
    page,
  }) => {
    const server = await openHeld(page, waitingOn(four, 1));
    const stealing = choices.steal(four);
    await arrive(page, server, stealing);
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Cy’s Base");
    await expect(stage(page).locator("[data-pick]")).toHaveCount(2);
    for (const name of ["Cy", "Dee"]) {
      await expect(page.getByRole("tab", { name: new RegExp(`^${name}`) })).toHaveAttribute(
        "data-pick",
        "",
      );
    }
    // Every card of the Base only opens the reader; only a candidate has a button there.
    for (const card of await stage(page).locator("[data-instance]").all()) {
      const candidate = (await card.getAttribute("data-pick")) !== null;
      await card.tap();
      await expect(sends(page)).toHaveCount(candidate ? 1 : 0);
      await named(page, "Close").last().tap();
    }
    expect(decides(server)).toEqual([]);
    await page.getByRole("tab", { name: /^Dee/ }).tap();
    const pick = stage(page).locator("[data-pick]").first();
    const instance = await pick.getAttribute("data-instance");
    await pick.tap();
    await expect(sends(page)).toHaveText(/^Steal .+ from Dee$/);
    await press(sends(page));
    expect(decides(server)).toEqual([instance]);
  });

  test("from a Base with none to steal the prompt leads to one that has, and to the list", async ({
    page,
  }) => {
    const server = await openHeld(page, choices.steal(four));
    await page.getByRole("tab", { name: /^Ann/ }).tap();
    const prompt = page.getByRole("region", { name: "Your decision" });
    await expect(prompt).toContainText("Look on Cy’s or Dee’s Base");
    await prompt.getByRole("button", { name: "Go to Cy" }).tap();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Cy’s Base");
    await prompt.getByRole("button", { name: "List…" }).tap();
    await expect(sends(page)).toHaveCount(4);
    await press(sends(page).last());
    expect(decides(server)).toHaveLength(1);
  });

  test("a Station to exchange answers in the sheet, and on its Base once the sheet is hidden", async ({
    page,
  }) => {
    const server = await openHeld(page, choices.exchange(sixSeats));
    await expect(sends(page)).toHaveCount(5);
    await named(page, "Hide and look at the table").tap();
    await page.getByRole("tab", { name: /^Eve/ }).tap();
    await stage(page).locator("[data-pick]").tap();
    await press(named(page, "Exchange with Eve's Station"));
    expect(decides(server)).toEqual(["4"]);
  });
});

test.describe("a hand you looked at", () => {
  test.use(PHONE);

  test("opens once, is read card by card, and stays at hand while you choose", async ({ page }) => {
    const server = await openHeld(page, waitingOn(four, 0));
    const seen = choices.look(four);
    // Not at rest: the look answers the button just pressed.
    server.update(seen);
    await expect(title(page)).toHaveText("Bea’s hand · 3");
    // It opened by itself: it takes no touch at first.
    await clock.wait(page, 700);
    const cards = dialog(page).getByRole("list", { name: "Bea’s hand" }).getByRole("button");
    const names = await cards.allTextContents();
    await cards.first().tap();
    await expect(title(page)).toHaveText(names[0]);
    await expect(sends(page)).toHaveCount(0);
    const touch = await Touch.on(page);
    await touch.drag({ x: 320, y: 400, id: 1 }, { x: 60, y: 400 });
    await expect(title(page)).toHaveText(names[1]);
    await named(page, "Close").last().tap();
    await named(page, "Go on to your choice").tap();
    await expect(title(page)).toHaveText("Choose one");
    await named(page, "Bea’s hand · 3").tap();
    await named(page, "Close").tap();
    await expect(dialog(page)).toHaveCount(0);
    // An update with nothing new does not open it again.
    await arrive(page, server, { view: { ...seen.view, deck: seen.view.deck - 1 }, events: [] });
    await clock.wait(page, 300);
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Choose…" }).tap();
    await press(named(page, "That opponent Discards"));
    expect(decides(server)).toEqual(["1"]);
  });
});

/** Every sheet that holds a button that sends, by the name of what it shows. */
const bodies = (): readonly (readonly [string, Moment])[] => [
  ["a card", choices.chooseOne(four)],
  ["a defence", choices.defence(four)],
  ["an order", choices.order(four)],
  ["players", choices.target(four)],
  ["Stations to exchange", choices.exchange(four)],
  ["switches", choices.flip(four, "any")],
  ["a look", choices.look(four)],
  ["the list", choices.steal(four)],
];

test.describe("a tap 4 px outside a button that sends", () => {
  for (const [width, height] of [[390, 844] as const, ...SIDES]) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("sends nothing in any body of the sheet", async ({ page }) => {
        test.slow();
        const server = await openHeld(page, waitingOn(four, 1));
        for (const [name, moment] of bodies()) {
          await arrive(page, server, moment);
          if (name === "a look") {
            await expect(dialog(page), name).toHaveCount(1);
            await clock.wait(page, 700);
            await named(page, "Go on to your choice").tap();
          }
          if (name === "the list") await page.getByRole("button", { name: "List…" }).tap();
          await expect(sends(page).first(), name).toBeAttached();
          await clock.wait(page, 700);
          await expect(sends(page).first(), name).toHaveAttribute("data-armed", "");
          for (const button of await sends(page).all()) {
            await button.scrollIntoViewIfNeeded();
            for (const side of ["above", "below", "left", "right"] as const) {
              await tapOutside(page, button, side);
            }
          }
          await clock.wait(page, 450);
          expect(decides(server), name).toEqual([]);
          await expect(dialog(page), name).toHaveCount(1);
          await named(page, "Close").tap();
        }
      });
    });
  }
});

/**
 * Points of the buttons that send under something drawn over them that lets a tap through, as a
 * label may: what the browser finds there changes once everything takes a tap.
 */
const letThrough = (page: Page) =>
  page.evaluate(() => {
    const spots = [...document.querySelectorAll("[data-commit], [data-armed]")].flatMap((one) => {
      const { x, y, width, height } = one.getBoundingClientRect();
      return [0.05, 0.3, 0.5, 0.7, 0.95].flatMap((across) =>
        Array.from({ length: Math.ceil(height / 4) }, (_, at) => ({
          one,
          x: x + width * across,
          y: y + 1 + at * 4,
        })),
      );
    });
    const hits = () => spots.map(({ one, x, y }) => one.contains(document.elementFromPoint(x, y)));
    const before = hits();
    const style = document.createElement("style");
    style.textContent = "*, *::before, *::after { pointer-events: auto !important; }";
    document.head.append(style);
    const after = hits();
    style.remove();
    return spots.flatMap(({ x, y }, at) => (before[at] && !after[at] ? [{ x, y }] : []));
  });

const scrollTo = (page: Page, share: number) =>
  dialog(page)
    .last()
    .evaluate((sheet, share) => {
      const body = [...sheet.children].find((one) => one.scrollHeight > one.clientHeight + 20);
      if (body !== undefined) body.scrollTop = (body.scrollHeight - body.clientHeight) * share;
    }, share);

test.describe("what lies over a button that sends", () => {
  // The tallest size has the same labels as 390x664, over fewer rows.
  for (const [width, height] of PHONES.filter(([, height]) => height < 800)) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("takes the tap itself: a label sends nothing, nor what it covers", async ({ page }) => {
        test.slow();
        const server = await openHeld(page, waitingOn(four, 1));
        const four4 = choices.defence(four, ["inf-runaway-bureaucracy"]);
        const asked = four4.view.pending;
        if (asked === null || !("options" in asked)) throw new Error("nothing asked");
        const labels = dialog(page).getByText(/^(Swipe up for more|↑ more above)/);
        let seen = 0;
        for (const [name, moment] of [
          ...bodies(),
          ["a Build", choices.richBuild(four)] as const,
          [
            "four options",
            { ...four4, view: { ...four4.view, pending: { ...asked, id: "d912-4" } } },
          ] as const,
          ["six players", choices.target(sixSeats)] as const,
        ]) {
          await arrive(page, server, moment);
          if (name === "a look") {
            // Its wait starts when it is drawn: a clock moved before that leaves it waiting.
            await expect(dialog(page), name).toHaveCount(1);
            await clock.wait(page, 700);
            await named(page, "Go on to your choice").tap();
          }
          if (["the list", "a Build"].includes(name)) {
            await page.getByRole("button", { name: "List…" }).tap();
          }
          await expect(sends(page).first(), name).toBeAttached();
          await risen(dialog(page).last());
          for (const share of [0, 0.5, 1]) {
            await scrollTo(page, share);
            await clock.wait(page, 700);
            await expect(sends(page).first(), name).toHaveAttribute("data-armed", "");
            const through = await letThrough(page);
            for (const { x, y } of through.slice(0, 5)) await page.touchscreen.tap(x, y);
            const boxes = await labels.evaluateAll((all) =>
              all.map((one) => {
                const { x, y, width, height } = one.getBoundingClientRect();
                return { x, y, width, height };
              }),
            );
            for (const box of boxes) {
              if (box.height === 0) continue;
              seen += 1;
              for (const across of [0.1, 0.5, 0.9]) {
                for (const down of [1, box.height - 1]) {
                  await page.touchscreen.tap(box.x + box.width * across, box.y + down);
                }
              }
            }
            await page.waitForTimeout(40);
            expect(decides(server), `${name} at ${String(share)}`).toEqual([]);
            expect(through, `${name} at ${String(share)}`).toEqual([]);
            await expect(dialog(page), name).toHaveCount(1);
          }
          await page.keyboard.press("Escape");
          await expect(dialog(page), name).toHaveCount(0);
        }
        expect(seen).toBeGreaterThan(3);
      });

      test("is no refusal, over the prompt, the reader, the Build bar or Leave game", async ({
        page,
      }) => {
        const server = await openHeld(page, await building());
        const notice = page.getByRole("alert").filter({ hasText: "Not now." });
        const clear = async (where: string) => {
          server.refuse("not_your_decision");
          await expect(notice, where).toBeVisible();
          await clock.wait(page, 700);
          await expect(page.locator("[data-commit], [data-armed]").last(), where).toBeVisible();
          expect(await letThrough(page), where).toEqual([]);
        };
        await clear("the prompt");
        await page
          .getByRole("list", { name: "Your hand" })
          .getByRole("button", { name: /^Oort Dome/ })
          .tap();
        await expect(dialog(page)).toBeVisible();
        await clock.wait(page, 700);
        await named(page, "Build this Module").tap();
        await expect(dialog(page)).toHaveCount(0);
        await clock.wait(page, 700);
        await stage(page).locator('[data-offer-cell="1,1"]').tap();
        await clear("the Build bar");
        const { hand } = four.view;
        const discards = hand.map(({ instance }) => ({
          id: instance,
          label: `Discard ${instance}`,
          card: instance,
        }));
        await arrive(page, server, asking(four, "discard", discards, "d920"));
        await page.getByRole("list", { name: "Your hand" }).getByRole("button").first().tap();
        await expect(dialog(page)).toBeVisible();
        await clear("the reader");
        await page.keyboard.press("Escape");
        await expect(dialog(page)).toHaveCount(0);
        await clock.wait(page, 700);
        await page.getByRole("navigation", { name: "Table" }).getByRole("button").last().tap();
        await clock.wait(page, 700);
        await named(page, "Leave game").tap();
        await clear("Leave game");
      });
    });
  }

  for (const [width, height] of SIDES) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("a swipe that starts on the label scrolls the list", async ({ page }) => {
        const server = await openHeld(page, choices.richBuild(four));
        await page.getByRole("button", { name: "List…" }).tap();
        const box = await dialog(page).getByText("Swipe up for more").boundingBox();
        if (box === null) throw new Error("no label");
        const first = sends(page).first();
        const before = (await first.boundingBox())?.y ?? 0;
        const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        await clock.wait(page, 700);
        await (await Touch.on(page)).drag({ ...from, id: 1 }, { x: from.x, y: from.y - 120 });
        expect((await first.boundingBox())?.y ?? 0).toBeLessThan(before - 80);
        expect(decides(server)).toEqual([]);
      });
    });
  }
});

test.describe("a double tap on what opens a sheet or changes it sends nothing", () => {
  for (const [width, height] of PHONES) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      /** Every box at once: one question to the page, not one for each button. */
      const boxes = (buttons: Locator) =>
        buttons.evaluateAll((all) =>
          all.map((button) => {
            const { x, y, width, height } = button.getBoundingClientRect();
            return { x, y, width, height };
          }),
        );

      const middle = async (target: Locator) => {
        // An update draws the prompt anew: the button of before may go while it is asked.
        let box = await target.boundingBox();
        for (let again = 0; box === null && again < 5; again += 1) box = await target.boundingBox();
        if (box === null) throw new Error("not drawn");
        return { ...box, midX: box.x + box.width / 2, midY: box.y + box.height / 2 };
      };

      /**
       * Two taps at once on `target`, or `wait` ms apart: at its middle, and wherever a button
       * that sends comes to lie over it, which `reset` clears away again.
       */
      const twice = async (
        page: Page,
        server: FakeServer,
        target: () => Locator,
        reset: () => Promise<void>,
      ) => {
        await reset();
        const box = await middle(target());
        const spots = [{ x: box.midX, y: box.midY }];
        await target().tap();
        await clock.wait(page, 100);
        for (const over of await boxes(page.locator("[data-commit]"))) {
          const left = Math.max(box.x, over.x);
          const right = Math.min(box.x + box.width, over.x + over.width);
          const top = Math.max(box.y, over.y);
          const bottom = Math.min(box.y + box.height, over.y + over.height);
          if (right - left < 6 || bottom - top < 6) continue;
          spots.push({ x: (left + right) / 2, y: (top + bottom) / 2 });
        }
        for (const { x, y } of spots) {
          for (const wait of [60, 450, 640]) {
            await reset();
            await page.touchscreen.tap(x, y);
            await clock.wait(page, wait);
            await page.touchscreen.tap(x, y);
            await clock.wait(page, 60);
            expect(decides(server), `${String(x)},${String(y)} after ${String(wait)} ms`).toEqual(
              [],
            );
          }
        }
      };

      /** Closes whatever lies over the table, the Leave dialog of the bar included. */
      const clear = async (page: Page) => {
        while ((await dialog(page).count()) > 0) {
          await page.keyboard.press("Escape");
        }
      };

      const opened = async (page: Page) => {
        await clear(page);
        // Nothing moves here with the clock held: `force` saves the wait for that.
        await page.getByRole("button", { name: "Choose…" }).tap({ force: true });
      };

      test("on Choose… and on Hide, for each body", async ({ page }) => {
        test.slow();
        const server = await openHeld(page, waitingOn(four, 1));
        for (const [name, moment] of bodies()) {
          if (name === "the list" || name === "a look") continue;
          server.update(moment);
          await twice(
            page,
            server,
            () => page.getByRole("button", { name: "Choose…" }),
            () => clear(page),
          );
          // On its side a phone shows the Base beside the sheet, and only Close closes it.
          await twice(
            page,
            server,
            () => named(page, width > height ? "Close" : "Hide and look at the table"),
            () => opened(page),
          );
        }
      });

      test("on a switch, and between the seen hand and the choice", async ({ page }) => {
        test.slow();
        const server = await openHeld(page, waitingOn(four, 1));
        for (const size of [1, "any"] as const) {
          server.update(choices.flip(four, size));
          for (const name of ["Ann", "Dee"]) {
            await twice(
              page,
              server,
              () => flipSwitch(page, name),
              () => opened(page),
            );
          }
        }
        await clear(page);
        server.update(choices.look(four));
        await expect(title(page)).toHaveText("Bea’s hand · 3");
        const goOn = () => named(page, "Go on to your choice");
        await twice(page, server, goOn, async () => {
          await opened(page);
          await named(page, "Bea’s hand · 3").tap();
        });
        await twice(
          page,
          server,
          () => named(page, "Bea’s hand · 3"),
          () => opened(page),
        );
      });

      test("on a card of an order, and on what closes its reader", async ({ page }) => {
        test.slow();
        const server = await openHeld(page, waitingOn(four, 1));
        server.update(choices.order(four));
        for (const at of [0, 1]) {
          const card = () => dialog(page).first().locator("[data-read]").nth(at);
          await twice(page, server, card, () => opened(page));
          for (const place of [0, 1]) {
            await twice(
              page,
              server,
              () => named(page, "Close").nth(place),
              async () => {
                await opened(page);
                // The sheet's buttons take presses before the reader comes over them.
                await clock.wait(page, 700);
                await expect(sends(page).first()).toHaveAttribute("data-armed", "");
                await card().tap();
                await expect(dialog(page)).toHaveCount(2);
              },
            );
          }
        }
      });

      test("on Go to a Base, List… and a Module to steal", async ({ page }) => {
        test.slow();
        const server = await openHeld(page, choices.steal(four));
        const on = (name: string) => async () => {
          await clear(page);
          await page.getByRole("tab", { name: new RegExp(`^${name}`) }).tap({ force: true });
        };
        await twice(page, server, () => page.getByRole("button", { name: "Go to Cy" }), on("Ann"));
        await twice(page, server, () => page.getByRole("button", { name: "List…" }), on("Cy"));
        for (const name of ["Cy", "Dee"]) {
          for (const at of [0, 1]) {
            await twice(page, server, () => stage(page).locator("[data-pick]").nth(at), on(name));
          }
        }
      });
    });
  }
});
