import type { Locator, Page } from "@playwright/test";
import { builtinMaker } from "../src/bots/builtin/index.ts";
import type { DecisionRequest } from "../src/bots/maker.ts";
import { expect, test } from "./fixtures.ts";
import { asking } from "./phone/decisions.ts";
import {
  ended,
  endedAgain,
  goingOn,
  late,
  six,
  waitingOn,
  watched,
  type Moment,
} from "./phone/games.ts";
import { askedOf, listen, type Wire } from "./phone/play.ts";
import { clock } from "./phone/touch.ts";
import { openHeld, openTable } from "./server.ts";

// One more turn each: the button after a victory, the round, and the result after it, on both
// tables. A whole round by touch on the real server is in phone-game.spec.ts.

const ONE_MORE = "One more turn each";
/** On the phone the prompt under the result has the button too: the one on top. */
const button = (page: Page) => page.getByRole("button", { name: ONE_MORE }).last();
const result = (page: Page) => page.getByRole("dialog");
const left = (page: Page) => page.getByRole("status").filter({ hasText: ONE_MORE });
/** The result takes no press in its first moment, on the phone each of its buttons. */
const ready = async (page: Page) => {
  await expect(page.locator("[data-arming], [data-settling]")).toHaveCount(0);
};

const SCREENS = [
  { name: "desktop", width: 1440, height: 900, phone: false },
  { name: "small desktop", width: 1280, height: 720, phone: false },
  { name: "phone", width: 390, height: 844, phone: true },
  { name: "small phone", width: 320, height: 568, phone: true },
] as const;

for (const { name, width, height, phone } of SCREENS) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: phone, isMobile: phone });
    const press = async (page: Page) => {
      if (!phone) {
        await button(page).click();
        return;
      }
      await expect(button(page)).toHaveAttribute("data-armed", "");
      await button(page).tap();
    };

    test("the round takes the place of the result, and its end opens another", async ({ page }) => {
      const first = ended(await late());
      const server = await openTable(page, first);
      const asked = () => server.sent.filter(({ type }) => type === "game.continue");
      await ready(page);
      await expect(button(page)).toBeInViewport({ ratio: 1 });
      await press(page);
      const { number } = first.view.turn;
      await expect.poll(asked).toEqual([{ type: "game.continue", game: "g1", turn: number }]);
      await expect(button(page)).toBeDisabled();

      const round = goingOn(first, 4);
      server.update({ ...round, events: round.events.slice(-2) });
      await expect(result(page)).toHaveCount(0);
      await expect(button(page)).toHaveCount(0);
      await expect(left(page)).toHaveText(`${ONE_MORE}: 4 turns left`);
      await expect(left(page)).toBeInViewport({ ratio: 1 });

      const second = endedAgain(round);
      server.update({ ...second, events: second.events.slice(-1) });
      await expect(result(page).getByRole("heading", { level: 2 })).toHaveText("Ann wins");
      await expect(result(page)).toContainText(`Before one more turn each, Bea had won.`);
      // The four Influences of the first end are not of this one.
      await expect(result(page).getByRole("img", { name: /^Influences/ })).toHaveCount(0);
      await expect(left(page)).toHaveCount(0);
      // From the closed result too, and for this end anew.
      await ready(page);
      await result(page).getByRole("button", { name: "Explore the table" }).click();
      await expect(result(page)).toHaveCount(0);
      await expect(button(page)).toBeInViewport({ ratio: 1 });
      await press(page);
      await expect.poll(() => asked().length).toBe(2);
      expect(asked()[1]).toMatchObject({ turn: second.view.turn.number });

      const again = goingOn(second, 1, 0);
      server.update({ ...again, events: again.events.slice(-2) });
      await expect(left(page)).toHaveText(`${ONE_MORE}: 1 turn left`);
      server.update(endedAgain(again, true));
      await expect(result(page).getByRole("heading", { level: 2 })).toHaveText("Ann wins");
      await expect(result(page)).toContainText("nobody meets a goal, so Ann keeps the victory.");
    });

    test("a watcher has every way but this one", async ({ page }) => {
      await openTable(page, watched(ended(await late())));
      await expect(result(page).getByRole("button", { name: "Back to lobby" })).toBeVisible();
      await expect(button(page)).toHaveCount(0);
      await ready(page);
      await result(page).getByRole("button", { name: "Explore the table" }).click();
      await expect(page.getByRole("button", { name: "Show result" })).toBeVisible();
      await expect(button(page)).toHaveCount(0);
    });

    test("a reconnect in the round, and one after its end, show what is", async ({ page }) => {
      const first = ended(await late());
      const server = await openTable(page, first);
      await ready(page);
      await result(page).getByRole("button", { name: "Explore the table" }).click();
      const back = async () => {
        await page.getByText(/Reconnecting/).waitFor();
        server.restore();
        await expect(page.getByText(/Reconnecting/)).toHaveCount(0);
      };
      server.drop();
      const round = goingOn(first, 3);
      server.update(round);
      await back();
      await expect(left(page)).toHaveText(`${ONE_MORE}: 3 turns left`);
      await expect(result(page)).toHaveCount(0);
      server.drop();
      server.update(endedAgain(round));
      await back();
      await expect(result(page).getByRole("heading", { level: 2 })).toHaveText("Ann wins");
      await expect(button(page)).toBeEnabled();
    });
  });
}

test("in the footer it covers neither Help, nor a link, nor another button", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTable(page, ended(await late()));
  await ready(page);
  await result(page).getByRole("button", { name: "Explore the table" }).click();
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1200, 800],
    [1024, 768],
    [820, 1180],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(async () => {
      const covered = await page.evaluate(() => {
        const all = [
          ...document.querySelectorAll("[data-explore] button, .footer a, .footer span, button"),
        ].filter((one) =>
          /^(Help|Show result|One more turn each|Back to lobby|Report a problem|Suggest a change|Version .*)$/.test(
            one.textContent,
          ),
        );
        const boxes = [...new Set(all)].map((one) => one.getBoundingClientRect());
        return [
          boxes.length,
          boxes.filter((a, at) =>
            boxes.some(
              (b, other) =>
                at !== other &&
                a.left < b.right &&
                b.left < a.right &&
                a.top < b.bottom &&
                b.top < a.bottom,
            ),
          ).length,
        ];
      });
      expect(covered, String(width)).toEqual([7, 0]);
    }).toPass({ timeout: 3_000 });
  }
});

test.describe("the phone's prompt with its three buttons", () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
    [568, 320],
  ])
    test(`shows who won and covers nothing at ${String(width)}x${String(height)}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openTable(page, ended(await late()));
      await ready(page);
      await result(page).getByRole("button", { name: "Explore the table" }).click();
      const strip = page.getByRole("region", { name: "Decision" });
      const line = strip.getByText("Bea wins");
      await expect(line).toBeInViewport({ ratio: 1 });
      expect(await line.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
      const box = async (one: Locator) => {
        const found = await one.boundingBox();
        if (found === null) throw new Error("not drawn");
        return found;
      };
      const { y, height: high } = await box(strip);
      const hand = await box(page.getByText(/^Your hand · /));
      expect(hand.y).toBeGreaterThanOrEqual(y + high);
      const buttons = await strip.getByRole("button").all();
      expect(buttons).toHaveLength(3);
      for (const one of buttons) {
        const { height: tall } = await box(one);
        expect(tall).toBeGreaterThanOrEqual(44);
        expect(await one.evaluate((it) => it.scrollWidth <= it.clientWidth)).toBe(true);
      }
      await page.screenshot({ path: test.info().outputPath("prompt.png") });
    });
});

test("the keys press it, and the focus goes on to the decision", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const first = ended(await late());
  const server = await openTable(page, first);
  await expect(result(page)).toBeFocused();
  for (let tab = 0; tab < 3; tab++) await page.keyboard.press("Tab");
  await expect(button(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => server.sent.at(-1)?.type).toBe("game.continue");
  server.update(goingOn(first, 1, 0));
  await expect(page.getByRole("region", { name: "Your decision" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect.poll(() => server.decided().length).toBe(1);
});

test("a press meant for the result answers no decision of the round", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const first = ended(await late());
  const round = goingOn(first, 1, 0);
  const server = await openHeld(page, round);
  const skip = page.getByRole("region", { name: "Your decision" }).getByRole("button");
  const box = await skip.boundingBox();
  if (box === null) throw new Error("not drawn");
  server.update(first, "g2");
  await expect(result(page)).toBeVisible();
  await clock.wait(page, 300);
  await page.mouse.move(box.x + 8, box.y + 8);
  server.update(round, "g2");
  await expect(result(page)).toHaveCount(0);
  await page.mouse.down();
  await page.mouse.up();
  await clock.wait(page, 300);
  expect(server.decided()).toEqual([]);
  await skip.click();
  await expect.poll(() => server.decided().length).toBe(1);
});

test("Enter plays no card that had the focus before the result", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const moment = await late();
  const agent = { instance: "a1", cardId: "agt-investor" };
  const holding = ({ view, events }: Moment): Moment => ({
    view: { ...view, hand: [agent, ...view.hand] },
    events,
  });
  const first = holding(ended(moment));
  // The end came while the focus was on the card.
  const server = await openTable(page, holding(waitingOn(moment, 1)));
  const card = page.getByRole("region", { name: "Your hand" }).getByRole("button").first();
  await card.focus();
  server.update(first);
  await expect(result(page)).toBeFocused();
  await ready(page);
  await button(page).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => server.sent.at(-1)?.type).toBe("game.continue");
  server.update(
    asking(goingOn(first, 1, 0), "agent", [
      { id: "a1", card: "a1", label: "Play Investor, pay 0", price: 0 },
      { id: "go_on", label: "Go on to the Main Action" },
    ]),
  );
  await expect(page.getByRole("region", { name: "Your decision" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card).toHaveAttribute("data-decision-option", "");
  expect(server.decided()).toEqual([]);
});

test.describe("the turns that are left at the foot of a phone's stage", () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [640, 360],
    [844, 390],
  ])
    test(`stay clear of the dots at ${String(width)}x${String(height)}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const first = ended(await six());
      const server = await openTable(page, first);
      server.update(goingOn(first, 6));
      await expect(left(page)).toBeInViewport({ ratio: 1 });
      const stage = page.getByTestId("phone-stage");
      for (const name of [/^Ann/, /^Bea/]) {
        await page.getByRole("tab", { name }).tap();
        const covered = await left(page).evaluate((line) => {
          const range = document.createRange();
          range.selectNodeContents(line);
          const text = range.getBoundingClientRect();
          const others = line.parentElement?.querySelectorAll("i, button") ?? [];
          return [...others]
            .map((one) => one.getBoundingClientRect())
            .filter(
              (box) =>
                box.width > 0 &&
                box.left < text.right &&
                text.left < box.right &&
                box.top < text.bottom &&
                text.top < box.bottom,
            ).length;
        });
        expect(covered).toBe(0);
        await expect(stage).toBeVisible();
      }
    });
});

interface Asks {
  readonly game: string;
  readonly turn: number;
}

/** Holds what `page` sends to go on, until it is let through. Call it before the page opens. */
async function holdGoingOn(page: Page) {
  const held: { message: string; pass: () => void }[] = [];
  await page.routeWebSocket(
    (url) => url.hostname === "127.0.0.1",
    (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        const text = String(message);
        const pass = () => {
          server.send(message);
        };
        if ((JSON.parse(text) as { type: string }).type === "game.continue")
          held.push({ message: text, pass });
        else pass();
      });
    },
  );
  return held;
}

/** Plays one seat at the plain table, as the built-in player does, until the game has a result. */
async function playOut(page: Page, wire: Wire, answered: Set<string>) {
  const maker = builtinMaker("one more turn", 0);
  const over = () => (wire.view()?.result ?? null) !== null;
  for (;;) {
    await wire.until(() => over() || askedOf(wire.view(), answered) !== null, "a decision");
    const view = wire.view();
    const asked = askedOf(view, answered);
    if (view === null || asked === null) return;
    const request = { view, decision: asked, seat: asked.seat, events: wire.events.slice(-200) };
    const option = await maker.decide(
      request as unknown as DecisionRequest,
      new AbortController().signal,
    );
    const at = asked.options.findIndex(({ id }) => id === option);
    answered.add(asked.id);
    // A hand that was looked at lies over the table.
    const look = page.getByRole("dialog", { name: /'s hand$/ });
    if (wire.events.some((event) => event.type === "hand_seen" && "cards" in event))
      while ((await look.count()) > 0) await page.keyboard.press("Escape");
    const choice = page
      .getByRole("region", { name: "Your decision" })
      .getByRole("listitem")
      .nth(at)
      .getByRole("button");
    const sent = () => wire.decided.some(({ decision }) => decision === asked.id);
    // The first moment of a decision takes no click: a click in it is made again.
    await expect(async () => {
      if (sent()) return;
      await ready(page);
      await choice.click({ timeout: 1_000 });
      await expect.poll(sent, { timeout: 500 }).toBe(true);
    }).toPass({ timeout: 10_000 });
  }
}

test("two people on the real server: both press, play the round, and go on again", async ({
  page: ann,
  newPlayer,
}) => {
  test.setTimeout(180_000);
  const bo = await newPlayer();
  const people = [ann, bo].map((page) => ({
    page,
    wire: listen(page),
    answered: new Set<string>(),
  }));
  const asks = [await holdGoingOn(ann), await holdGoingOn(bo)];
  for (const [at, { page }] of people.entries()) {
    await page.goto("./?plain=1");
    await page.getByRole("textbox", { name: "Name" }).fill(["More Ann", "More Bo"][at]);
    await page.getByRole("button", { name: "Enter the lobby" }).click();
    await expect(page.getByRole("heading", { name: "Create a game" })).toBeVisible();
  }
  await ann.getByRole("spinbutton", { name: "Non-human players" }).fill("0");
  await ann.getByRole("button", { name: "Create game" }).click();
  await bo.getByRole("button", { name: "Join" }).click();
  const playAll = () =>
    Promise.all(people.map(({ page, wire, answered }) => playOut(page, wire, answered)));
  for (const { page } of people)
    await expect(page.getByRole("region", { name: "Table" })).toBeVisible();

  await playAll();
  for (const round of [1, 2]) {
    for (const { page } of people) await expect(result(page)).toBeVisible();
    await Promise.all(people.map(({ page }) => ready(page)));
    const end = people[0].wire.view()?.turn.number ?? 0;
    for (const { page } of people) await button(page).click();
    // Both asks are on their way before the server gets either.
    await expect.poll(() => asks.map((held) => held.length)).toEqual([1, 1]);
    const both = asks.flatMap((held) => held.splice(0));
    const [{ game, turn }, other] = both.map(({ message }) => JSON.parse(message) as Asks);
    expect(turn).toBe(end);
    expect(other).toMatchObject({ game, turn });
    for (const { pass } of both) pass();
    for (const { page, wire } of people) {
      await expect(left(page)).toHaveText(`${ONE_MORE}: 2 turns left`);
      expect(wire.view()?.turn.number).toBe(end + 1);
      expect(wire.refused).toEqual([]);
    }
    // One round for the two of them.
    expect(people[0].wire.events.filter(({ type }) => type === "extra_round_started")).toHaveLength(
      round,
    );
    if (round === 1) {
      // A page loaded again in the round is in it.
      await bo.reload();
      await expect(left(bo)).toHaveText(`${ONE_MORE}: 2 turns left`);
    }
    await playAll();
    for (const { page, wire } of people) {
      await expect(result(page).getByRole("heading", { level: 2 })).toHaveText(
        /wins$|share the victory$/,
      );
      expect(wire.view()?.turn.number).toBe(end + 2);
    }
  }
  await bo.reload();
  await expect(result(bo)).toBeVisible();
  await expect(button(bo)).toBeEnabled();
});
