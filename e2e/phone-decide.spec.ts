import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { asking, everyKind, type Asking } from "./phone/decisions.ts";
import {
  NAMES,
  late,
  openHeld,
  openTable,
  waitingOn,
  type FakeServer,
  type Moment,
} from "./phone/games.ts";
import { PHONES, SIDES, Touch, clock, stageCentre, tapOutside } from "./phone/touch.ts";

// Row P3 of docs/working/mobile-take2/plan.md: every decision can be answered by taps, and only
// a labelled button sends, once (concept, "A tap never sends by accident"). The first tests are
// the two ways take 1 sent a choice nobody chose.

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

let moment: Moment;
let kinds: readonly Asking[];
test.beforeAll(async () => {
  moment = await late();
  kinds = everyKind(moment);
});

const decides = (server: FakeServer) =>
  server.sent
    .filter(({ type }) => type === "game.decide")
    .map((sent) => {
      const { decision, option } = sent as unknown as { decision: string; option: string };
      return { decision, option };
    });

/** The engine's label as the table shows it: players by name. */
const shown = (label: string) =>
  label
    .replace(/\bPlayer (\d)\b/g, (_, seat: string) => NAMES[Number(seat) - 1])
    // Where a Module to steal lies says nothing when its name and owner do.
    .replace(/ at -?\d+,-?\d+(?= from )/, "");

const exact = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

const dialog = (page: Page) => page.getByRole("dialog");
const prompt = (page: Page) => page.getByRole("region", { name: /decision/i });
const hand = (page: Page) => page.getByRole("list", { name: "Your hand" });

/** Taps a button that sends once it is armed, as a person does after reading it. */
async function press(button: Locator) {
  await expect(button).toBeVisible();
  if (clock.isHeld(button.page())) await clock.wait(button.page(), 700);
  await expect(button).toHaveAttribute("data-armed", "");
  await button.tap();
}

/** A finger down and up at once on the middle of `target`, through the browser's touch input. */
async function quickTap(touch: Touch, target: Locator) {
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  if (box === null) throw new Error("nothing to tap");
  const finger = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
  await touch.send("touchStart", [finger]);
  await touch.send("touchEnd", []);
  // The browser's click comes in a task of its own.
  await target.page().waitForTimeout(60);
}

function kind(name: string): Asking {
  const found = kinds.find((asking) => asking.kind === name);
  if (found === undefined) throw new Error(`no ${name}`);
  return found;
}

function resell(supply: Moment["view"]["supply"], id: string): Moment {
  const view = { ...moment.view, supply };
  return asking(
    { view, events: moment.events },
    "resell",
    supply.map((card) => ({
      id: card.instance,
      label: `Resell ${card.instance}`,
      card: card.instance,
    })),
    id,
  );
}

test.describe("what take 1 got wrong", () => {
  test.use(PHONE);

  test("a Supply card that slides under a finger is read, never sold", async ({ page }) => {
    const supply = moment.view.supply;
    const server = await openHeld(page, resell(supply, "d1"));
    await page.getByRole("button", { name: "Open Supply" }).tap();
    const touch = await Touch.on(page);
    const second = dialog(page).locator(`[data-instance="${supply[1].instance}"]`);
    const box = await second.boundingBox();
    if (box === null) throw new Error("no second card");
    const finger = { x: box.x + box.width / 2, y: box.y + box.height / 3, id: 1 };
    await touch.send("touchStart", [finger]);
    server.update(resell(supply.slice(1), "d2"));
    await expect(dialog(page).locator(`[data-instance="${supply[0].instance}"]`)).toHaveCount(0);
    await touch.letGo();
    // The browser's click comes in a task of its own.
    await page.waitForTimeout(60);
    await clock.wait(page, 600);
    // The card the finger is on now is only read.
    if ((await dialog(page).count()) === 1) {
      await touch.send("touchStart", [finger]);
      await touch.send("touchEnd", []);
    }
    const sell = dialog(page).getByRole("button", { name: `Resell ${supply[2].instance}` });
    await expect(sell).toBeVisible();
    await clock.wait(page, 500);
    expect(decides(server)).toEqual([]);
  });

  test("a button that appears where a finger is on Close does not take the press", async ({
    page,
  }) => {
    const server = await openHeld(page, waitingOn(moment, 2));
    await hand(page).getByRole("button", { name: "Oort Dome" }).tap();
    const close = dialog(page).getByRole("button", { name: "Close" }).last();
    const before = await close.boundingBox();
    if (before === null) throw new Error("no Close");
    const touch = await Touch.on(page);
    const finger = { x: before.x + before.width / 2, y: before.y + before.height / 2, id: 1 };
    await touch.send("touchStart", [finger]);
    server.update(
      asking(moment, "discard", [
        { id: "c53", label: "Discard Oort Dome", card: "c53" },
        { id: "c50", label: "Discard Bacon Printer", card: "c50" },
      ]),
    );
    const discard = dialog(page).getByRole("button", { name: "Discard Oort Dome" });
    await expect(discard).toBeVisible();
    expect(await close.boundingBox()).toEqual(before);
    await touch.send("touchEnd", []);
    await expect(dialog(page)).toHaveCount(0);
    await clock.wait(page, 500);
    expect(decides(server)).toEqual([]);
  });

  test("the tap that opens the reader is not a press of its button", async ({ page }) => {
    const server = await openHeld(page, moment);
    const touch = await Touch.on(page);
    await page.getByTestId("phone-stage").locator('[data-instance="c1"]').tap({ force: true });
    const draft = dialog(page).getByRole("button", { name: "Shackleton: Draft" });
    await expect(draft).toBeVisible();
    await expect(draft).not.toHaveAttribute("data-armed", "");
    await quickTap(touch, draft);
    await clock.wait(page, 500);
    expect(decides(server)).toEqual([]);
    await press(draft);
    expect(decides(server)).toEqual([{ decision: "d70", option: "c1:0" }]);
  });

  test("an update that changes Supply under the reader keeps every button on its own card", async ({
    page,
  }) => {
    const supply = moment.view.supply;
    const server = await openHeld(page, resell(supply, "d1"));
    await page.getByRole("button", { name: "Open Supply" }).tap();
    await dialog(page).locator(`[data-instance="${supply[1].instance}"]`).tap();
    await expect(
      dialog(page).getByRole("button", { name: `Resell ${supply[1].instance}` }),
    ).toBeVisible();
    // The card in the reader leaves: its button goes, and no other card takes its place.
    server.update(resell([supply[0], ...supply.slice(2)], "d2"));
    await expect(dialog(page).getByText(/This card (is now in|has left)/)).toBeVisible();
    await expect(dialog(page).locator("[data-commit]")).toHaveCount(0);
    await dialog(page).getByRole("button", { name: "Close" }).last().tap();
    // A card before the one in the reader leaves: its button still sends its own card.
    await dialog(page).locator(`[data-instance="${supply[2].instance}"]`).tap();
    server.update(
      resell(
        supply.slice(1).filter((_, at) => at !== 0),
        "d3",
      ),
    );
    const stays = dialog(page).getByRole("button", { name: `Resell ${supply[2].instance}` });
    await press(stays);
    expect(decides(server)).toEqual([{ decision: "d3", option: supply[2].instance }]);
  });
});

test.describe("the guard of a button that sends", () => {
  test.use(PHONE);

  test("a press within 400 ms of a new decision, on an older button, or a second time sends nothing", async ({
    page,
  }) => {
    const agent = kind("agent").moment;
    const server = await openHeld(page, waitingOn(moment, 1));
    const touch = await Touch.on(page);
    server.update(agent);
    const goOn = page.getByRole("button", { name: "Go on to the Main Action" });
    await expect(goOn).toBeVisible();
    await quickTap(touch, goOn);
    await clock.wait(page, 450);
    expect(decides(server)).toEqual([]);
    const next = agent.view.pending === null ? null : { ...agent.view.pending, id: "d901" };
    server.update({ ...agent, view: { ...agent.view, pending: next } });
    await quickTap(touch, goOn);
    await press(goOn);
    await goOn.tap({ force: true });
    await page.waitForTimeout(60);
    await clock.wait(page, 450);
    expect(decides(server)).toEqual([{ decision: "d901", option: "go_on" }]);
  });

  test("an early press sends nothing in real time either: prompt, sheet and reader", async ({
    page,
  }) => {
    // No held clock: the browser's own timers and time.
    const server = await openTable(page, waitingOn(moment, 1));
    const touch = await Touch.on(page);
    let round = 0;
    for (const [name, wait, asks, open, button] of [
      ["prompt", 400, kind("agent"), null, "Go on to the Main Action"],
      ["sheet", 700, kind("build"), "List…", "Do not Build"],
      ["reader", 700, kind("discard"), /^Oort Dome/, /^Discard/],
    ] as const) {
      const { pending } = asks.moment.view;
      if (pending === null || !("options" in pending)) throw new Error("nothing asked");
      const scope = name === "prompt" ? prompt(page) : dialog(page);
      const target = scope.getByRole("button", { name: button }).first();
      // A machine that stalls may tap too late to be early: then once more, with a new decision.
      for (let early = false; !early;) {
        round += 1;
        expect(round, "no press was early").toBeLessThan(12);
        server.sent.length = 0;
        await page.waitForTimeout(700);
        const id = `real-${String(round)}`;
        const view = { ...asks.moment.view, pending: { ...pending, id } };
        let from = Date.now();
        server.update({ ...asks.moment, view });
        if (open !== null) {
          const opener = page.getByRole("button", { name: open });
          await expect(opener).toBeVisible();
          from = Date.now();
          await opener.tap();
        }
        await expect(target).toBeVisible();
        const box = await target.boundingBox();
        if (box === null) throw new Error("not drawn");
        const finger = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 };
        await page.waitForTimeout(Math.max(0, wait - 150 - (Date.now() - from)));
        await touch.send("touchStart", [finger]);
        await touch.send("touchEnd", []);
        early = Date.now() - from < wait;
        if (!early) continue;
        await page.waitForTimeout(wait);
        expect(decides(server), name).toEqual([]);
        await target.tap();
        await expect.poll(() => decides(server).length, name).toBe(1);
        expect(decides(server)[0].decision).toBe(id);
      }
      server.update(waitingOn(moment, 1));
      await expect(dialog(page)).toHaveCount(0);
    }
  });

  test("with a sheet open, a new decision opens nothing: the prompt changes and pulses", async ({
    page,
  }) => {
    const server = await openHeld(page, waitingOn(moment, 1));
    await page.getByRole("button", { name: /^Supply/ }).tap();
    server.update(kind("target").moment);
    await expect(prompt(page)).toContainText("Choose a player");
    await expect(prompt(page)).toHaveAttribute("data-pulse", /.+/);
    await expect(dialog(page)).toHaveCount(1);
    await expect(dialog(page).getByRole("heading", { level: 2 })).toHaveText(/^Supply/);
  });

  test("with a finger down, a new decision moves nothing, even after the finger lifts", async ({
    page,
  }) => {
    const server = await openHeld(page, waitingOn(moment, 1));
    await page.getByRole("tab", { name: /^Cy/ }).tap();
    const touch = await Touch.on(page);
    const centre = await stageCentre(page);
    const finger = { ...centre, id: 1 };
    await touch.send("touchStart", [finger]);
    server.update(kind("target").moment);
    await expect(prompt(page)).toContainText("Choose a player");
    // Up and down, so the finger is no tap that opens the reader.
    await touch.send("touchMove", [{ ...finger, y: centre.y + 30 }]);
    await touch.letGo();
    await clock.wait(page, 600);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Cy’s Base");
    await expect(prompt(page)).toHaveAttribute("data-pulse", /.+/);
  });

  test("an Agent that comes first in a hand at its first card is in view to pick", async ({
    page,
  }) => {
    const server = await openHeld(page, moment);
    server.update(kind("agent").moment);
    await expect(hand(page).getByRole("listitem")).toHaveCount(6);
    // The browser's own scroll snapping takes real time.
    await page.waitForTimeout(300);
    const agent = hand(page).getByRole("button", { name: /answers your decision/ });
    await expect(agent).toBeInViewport({ ratio: 1 });
  });

  test("a sheet stays open across a dropped socket and its decision is answered after", async ({
    page,
  }) => {
    const target = kind("target");
    const server = await openTable(page, target.moment);
    const sheet = dialog(page);
    const bea = sheet.getByRole("button", { name: "Steal from Bea" });
    await expect(bea).toHaveAttribute("data-armed", "");
    server.drop();
    await expect(page.getByText(/Reconnecting/i).first()).toBeVisible();
    await expect(bea).toBeDisabled();
    await bea.tap({ force: true });
    await expect(sheet).toHaveCount(1);
    server.restore();
    await expect(bea).toBeEnabled();
    await press(bea);
    await page.waitForTimeout(450);
    expect(decides(server)).toEqual([{ decision: "d900", option: "1" }]);
  });

  test("at rest, your decision brings your Base or its sheet", async ({ page }) => {
    const server = await openHeld(page, waitingOn(moment, 1));
    await page.getByRole("tab", { name: /^Cy/ }).tap();
    await clock.wait(page, 700);
    server.update(moment);
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("Your Base");
    server.update(waitingOn(moment, 1));
    await clock.wait(page, 100);
    server.update(kind("target").moment);
    await expect(dialog(page).getByRole("heading", { level: 2 })).toHaveText("Choose a player");
  });
});

test.describe("a card to pick that lies out of view in the hand", () => {
  for (const [width, height] of [[390, 664] as const, [360, 340] as const, ...SIDES]) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("is pointed at from its side; a tap there scrolls to it and sends nothing", async ({
        page,
      }) => {
        const agent = kind("agent").moment;
        const { view } = agent;
        const [first, ...rest] = view.hand;
        const more = view.supply.slice(0, 3).map((card, at) => ({ ...card, instance: `m${at}` }));
        const long = [...rest, ...more, first];
        const server = await openHeld(
          page,
          waitingOn({ ...agent, view: { ...view, hand: long } }, 1),
        );
        const pick = hand(page).getByRole("button", { name: /answers your decision/ });
        const marker = page.getByRole("button", { name: /^Show the card to pick/ });
        const row = () => hand(page).evaluate((list) => list.scrollLeft);
        await expect(marker).toHaveCount(0);
        server.update({ ...agent, view: { ...view, hand: long } });
        await expect(marker).toHaveText(/→/);
        await clock.wait(page, 700);
        // The hand does not move by itself, under a finger or without one.
        // Its first card snaps to the edge, 2 px in.
        expect(await row()).toBeLessThan(4);
        const box = await marker.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
        expect(box?.x ?? 0).toBeGreaterThan(width - 80);
        await marker.tap();
        await expect(pick).toBeInViewport({ ratio: 1 });
        await expect(marker).toHaveCount(0);
        // Now the one to pick is the first card, out of view at the left.
        server.update({ ...agent, view: { ...view, hand: [first, ...rest, ...more] } });
        await hand(page).evaluate((list) => {
          list.scrollLeft = list.scrollWidth;
        });
        await expect(marker).toHaveText(/←/);
        await marker.tap();
        await expect(pick).toBeInViewport({ ratio: 1 });
        await expect(dialog(page)).toHaveCount(0);
        expect(decides(server)).toEqual([]);
      });
    });
  }
});

test.describe("a tap that just misses a button that sends", () => {
  for (const [width, height] of [[390, 844] as const, ...SIDES]) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("the prompt's and the reader's send nothing", async ({ page }) => {
        const server = await openHeld(page, kind("build").moment);
        const sides = ["left", "above", "below"] as const;
        for (const [name, label] of [
          ["build", "Do not Build"],
          ["agent", "Go on to the Main Action"],
        ]) {
          server.update(kind(name).moment);
          const send = prompt(page).getByRole("button", { name: label });
          await expect(send).toBeVisible();
          await clock.wait(page, 700);
          await expect(send).toHaveAttribute("data-armed", "");
          for (const side of sides) await tapOutside(page, send, side);
          await tapOutside(page, send, "right", 2);
          await clock.wait(page, 450);
          await expect(dialog(page), label).toHaveCount(0);
          expect(decides(server), label).toEqual([]);
        }
        const reads: Record<string, () => Promise<void>> = {
          discard: () =>
            hand(page)
              .getByRole("button", { name: /^Oort Dome/ })
              .tap(),
          main_action: () =>
            page.getByTestId("phone-stage").locator('[data-instance="c1"]').tap({ force: true }),
        };
        for (const [name, opens] of Object.entries(reads)) {
          server.update(kind(name).moment);
          await expect(prompt(page)).toBeVisible();
          await clock.wait(page, 700);
          await opens();
          const sends = dialog(page).locator("[data-commit]");
          await expect(sends.first(), name).toBeAttached();
          await clock.wait(page, 700);
          await expect(sends.first(), name).toHaveAttribute("data-armed", "");
          for (const send of await sends.all()) {
            for (const side of [...sides, "right"] as const) await tapOutside(page, send, side);
          }
          await clock.wait(page, 450);
          expect(decides(server), name).toEqual([]);
          await dialog(page).getByRole("button", { name: "Close" }).last().tap();
        }
      });
    });
  }
});

/** Answers the decision of `asking` by taps alone, from the table as it opens. */
async function answer(page: Page, asking: Asking) {
  const label = exact(shown(asking.label));
  const sending = (scope: Locator) => scope.getByRole("button", { name: label });
  switch (asking.kind) {
    case "main_action": {
      await page.getByTestId("phone-stage").locator('[data-instance="c1"]').tap({ force: true });
      await press(sending(dialog(page)));
      return;
    }
    case "agent":
    case "discard": {
      const pending = asking.moment.view.pending;
      const card =
        pending !== null && "options" in pending
          ? pending.options.find(({ id }) => id === asking.option)?.card
          : undefined;
      const at = asking.moment.view.hand.findIndex(({ instance }) => instance === card);
      await hand(page).getByRole("button").nth(at).tap();
      await press(sending(dialog(page)));
      return;
    }
    case "draft":
    case "resell": {
      await page.getByRole("button", { name: "Open Supply" }).tap();
      await dialog(page).locator(`[data-instance="${asking.option}"]`).tap();
      await press(sending(dialog(page).last()));
      return;
    }
    case "build": {
      // Module, place, Confirm: the place's first turn is the option chosen.
      await hand(page)
        .getByRole("button", { name: /J. Lagg Telescope/ })
        .tap();
      await dialog(page).getByRole("button", { name: "Build this Module" }).tap();
      const [, at] = asking.option.split(":");
      const [x, y] = at.split(",");
      await page.getByTestId("phone-stage").locator(`[data-offer-cell="${x},${y}"]`).tap();
      await press(page.getByRole("button", { name: "Confirm Build" }));
      return;
    }
    case "flip": {
      // A switch for each Station of the option, then the one Confirm.
      await dialog(page)
        .getByRole("switch", { name: /^Flip Bea/ })
        .tap();
      await dialog(page)
        .getByRole("switch", { name: /^Flip Cy/ })
        .tap();
      await press(dialog(page).getByRole("button", { name: /^Confirm: flip Bea’s and Cy’s/ }));
      return;
    }
    case "steal_module": {
      // The table is at rest: the Base with the Module came by itself.
      await page.getByTestId("phone-stage").locator(`[data-instance="${asking.option}"]`).tap();
      await press(sending(dialog(page)));
      return;
    }
    default: {
      // The table is at rest: the decision's sheet opened by itself.
      await press(sending(dialog(page)));
    }
  }
}

test.describe("a tap that chooses nothing", () => {
  test.use(PHONE);

  test("on any tab or card, in each of the 14 kinds, sends nothing", async ({ page }) => {
    test.slow();
    expect(new Set(kinds.map(({ kind: name }) => name)).size).toBe(14);
    const server = await openHeld(page, waitingOn(moment, 1));
    const cards = hand(page).getByRole("button");
    const clear = async () => {
      while ((await dialog(page).count()) > 0) await page.keyboard.press("Escape");
    };
    for (const { kind: name, moment: asks } of kinds) {
      const { pending } = asks.view;
      if (pending === null || !("options" in pending)) throw new Error("nothing asked");
      await clock.wait(page, 700);
      server.update({ ...asks, view: { ...asks.view, pending: { ...pending, id: `t-${name}` } } });
      await expect(prompt(page), name).not.toHaveAttribute("aria-label", "Decision");
      await expect(cards, name).toHaveCount(asks.view.hand.length);
      // Its sheet may have opened by itself, and takes no touch at first.
      await clock.wait(page, 700);
      await clear();
      for (const tab of await page.getByRole("tab").all()) await tab.tap({ force: true });
      await page.getByRole("tab").first().tap({ force: true });
      const station = page.getByTestId("phone-stage").locator('[data-instance="c1"]');
      for (const card of [station, ...(await cards.all())]) {
        await card.scrollIntoViewIfNeeded();
        await card.tap({ force: true });
        await expect(dialog(page), name).toHaveCount(1);
        // Past the wait of the buttons in the reader: one of them could send now.
        await clock.wait(page, 700);
        expect(decides(server), name).toEqual([]);
        await clear();
      }
      server.update(waitingOn(moment, 1));
      await expect(prompt(page)).toHaveAttribute("aria-label", "Decision");
    }
    expect(decides(server)).toEqual([]);
  });
});

test.describe("one game.decide with the chosen option", () => {
  for (const [width, height] of [[390, 844] as const, ...SIDES]) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      test("each of the 14 kinds is answered by taps", async ({ page }) => {
        test.slow();
        const server = await openHeld(page, waitingOn(moment, 1));
        for (const [at, asking] of kinds.entries()) {
          const { pending } = asking.moment.view;
          if (pending === null || !("options" in pending)) throw new Error("nothing asked");
          const id = `k${String(at)}`;
          await clock.wait(page, 700);
          server.update({
            ...asking.moment,
            view: { ...asking.moment.view, pending: { ...pending, id } },
          });
          await expect(prompt(page)).not.toHaveAttribute("aria-label", "Decision");
          await clock.wait(page, 700);
          await answer(page, asking);
          await expect
            .poll(() => decides(server).at(-1), asking.kind)
            .toEqual({ decision: id, option: asking.option });
          await expect(dialog(page), asking.kind).toHaveCount(0);
          server.update(waitingOn(moment, 1));
          await expect(prompt(page)).toHaveAttribute("aria-label", "Decision");
        }
        expect(decides(server)).toHaveLength(kinds.length);
      });
    });
  }
});

/** The middle of what two boxes share, or null when they share nothing a finger can hit. */
function shared(one: Box, other: Box) {
  const left = Math.max(one.x, other.x);
  const top = Math.max(one.y, other.y);
  const right = Math.min(one.x + one.width, other.x + other.width);
  const bottom = Math.min(one.y + one.height, other.y + other.height);
  return right - left < 4 || bottom - top < 4
    ? null
    : { x: (left + right) / 2, y: (top + bottom) / 2 };
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const boxOf = async (target: Locator): Promise<Box> => {
  const box = await target.boundingBox();
  if (box === null) throw new Error("not drawn");
  return box;
};

test.describe("a second tap where the first opened a sheet or the reader", () => {
  for (const [width, height] of PHONES) {
    test.describe(`${String(width)}x${String(height)}`, () => {
      test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

      /** Two taps on `at`, `wait` ms apart: nothing is sent. */
      const twice = async (
        page: Page,
        server: FakeServer,
        at: { x: number; y: number },
        wait: number,
      ) => {
        const { x, y } = at;
        await page.touchscreen.tap(x, y);
        await clock.wait(page, wait);
        await page.touchscreen.tap(x, y);
        await clock.wait(page, 100);
        expect(decides(server)).toEqual([]);
      };

      test("on Choose… sends nothing; one press after the wait sends once", async ({ page }) => {
        // A sheet of twelve rows, so that one lies under the prompt's button.
        const rows = Array.from({ length: 12 }, (_, at) => ({
          id: String(at),
          label: `Choice ${String(at + 1)}`,
        }));
        const server = await openHeld(page, asking(moment, "choose_one", rows));
        const close = () => dialog(page).getByRole("button", { name: "Close" }).tap();
        await clock.wait(page, 700);
        await close();
        const choose = page.getByRole("button", { name: "Choose…" });
        const box = await boxOf(choose);
        await choose.tap();
        const options = await dialog(page).locator("[data-commit]").all();
        const spots: { x: number; y: number }[] = [];
        for (const option of options) {
          const spot = shared(await boxOf(option), box);
          if (spot !== null) spots.push(spot);
        }
        // On its side a phone has the sheet's title there, with nothing that sends.
        if (width > height) spots.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
        expect(spots.length).toBeGreaterThan(0);
        await close();
        for (const wait of [450, 650]) {
          await twice(page, server, spots[0], wait);
          await close();
        }
        await choose.tap();
        await press(dialog(page).locator("[data-commit]").first());
        await clock.wait(page, 100);
        expect(decides(server)).toHaveLength(1);
      });

      test("on a card of your hand under the reader's button sends nothing", async ({ page }) => {
        const server = await openHeld(page, kind("discard").moment);
        const cards = hand(page).getByRole("button");
        const close = () => dialog(page).getByRole("button", { name: "Close" }).last().tap();
        const boxes: Box[] = [];
        for (const card of await cards.all()) boxes.push(await boxOf(card));
        await cards.first().tap();
        const send = await boxOf(dialog(page).locator("[data-commit]"));
        await close();
        const found = boxes.flatMap((box) => shared(box, send) ?? []);
        // On its side a phone may have none of the hand there: any card will do.
        if (width > height)
          found.push({ x: boxes[0].x + boxes[0].width / 2, y: boxes[0].y + boxes[0].height / 2 });
        const [spot] = found;
        expect(spot).toBeDefined();
        for (const wait of [450, 650]) {
          await twice(page, server, spot, wait);
          await close();
        }
        await cards.first().tap();
        await press(dialog(page).locator("[data-commit]"));
        await clock.wait(page, 100);
        expect(decides(server)).toHaveLength(1);
      });
    });
  }
});
