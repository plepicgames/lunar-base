import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { GameView } from "../src/protocol/messages.ts";
import { buildView } from "../src/client/testing/build-fixture.ts";
import { player, view } from "../src/client/testing/view-fixture.ts";
import { expect, test } from "./fixtures.ts";
import { naming } from "./phone/choices.ts";

// The table with the keyboard only, and its seven regions at the two sizes the
// brief names and two larger ones. The spec answers the socket itself, so it can script a whole
// turn: the box, then the Build, then the next player's turn.
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

const NAMES = ["Ann", "Bea", "Cy"];
const SIX = ["Ann", "Bea", "Cy", "Di", "Ed", "Flo"];

function mainActionView(names: readonly string[] = NAMES, supply = 4): GameView {
  const base = {
    station: {
      instance: "station-0",
      cardId: "stn-terran-outpost",
      side: "terran_outpost" as const,
      named: null,
      revealed: false,
    },
    modules: [{ instance: "m-fr", cardId: "mod-fusion-reactor", x: -1, y: 0, q: 0 as const }],
    orbs: { red: 0, blue: 0, yellow: 0, wild: 0 },
  };
  return view({
    config: { seats: names.length, influences: false, kickstarter: false },
    players: names.map((name, seat) =>
      player(seat, { name, handSize: 3, ...(seat === 0 ? { base } : {}) }),
    ),
    hand: [
      { instance: "c-1", cardId: "mod-depot" },
      { instance: "c-2", cardId: "mod-fusion-reactor" },
      { instance: "c-3", cardId: "agt-investor" },
    ],
    supply: Array.from({ length: supply }, (_, i) => ({
      instance: `s${String(i)}`,
      cardId: "mod-depot",
    })),
    pending: {
      id: "d2",
      seat: 0,
      kind: "main_action",
      options: [
        { id: "station-0:0", label: "Terran Outpost: Draft", card: "station-0", box: 0 },
        { id: "station-0:1", label: "Terran Outpost: Build", card: "station-0", box: 1 },
        { id: "m-fr:0", label: "Fusion Reactor: Build, Draw, Discard", card: "m-fr", box: 0 },
      ],
    },
  });
}

/** Answers the socket with `first`; a decision sent for `answers` is met with the next view. */
async function script(
  page: Page,
  first: GameView,
  answers: Partial<Record<string, GameView | { view: GameView; events: object[] }>> = {},
  /** What happened before `first`, for the log. */
  history: readonly object[] = [],
): Promise<{ id: string; option: string }[]> {
  const sent: { id: string; option: string }[] = [];
  let seq = 1;
  await page.routeWebSocket("**/ws", (socket) => {
    const update = (next: GameView, events: object[] = []) => {
      seq += 1;
      socket.send(JSON.stringify({ type: "game.update", game: "g1", seq, view: next, events }));
    };
    socket.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as {
        type: string;
        decision?: string;
        option?: string;
      };
      if (message.type === "game.decide" && message.decision && message.option) {
        sent.push({ id: message.decision, option: message.option });
        const next = answers[`${message.decision}:${message.option}`];
        if (next !== undefined) {
          if ("view" in next) update(next.view, next.events);
          else update(next);
        }
      }
      if (message.type !== "hello") return;
      socket.send(
        JSON.stringify({
          type: "welcome",
          protocol: 1,
          token: "0123456789abcdef0123456789abcdef",
          name: "Ann",
          jev: false,
        }),
      );
      socket.send(
        JSON.stringify({ type: "game.update", game: "g1", seq, view: first, events: history }),
      );
    });
  });
  return sent;
}

async function enter(page: Page, ready: string): Promise<void> {
  await page.goto("./");
  await page.getByRole("textbox", { name: "Name" }).fill("Ann");
  await page.getByRole("button", { name: "Enter the lobby" }).click();
  await expect(page.getByRole("button", { name: ready })).toBeVisible();
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
}

/** Presses Tab until the control with this name has the focus. */
async function tabTo(page: Page, name: string | RegExp): Promise<void> {
  const target = page.getByRole("button", { name });
  for (let press = 0; press < 80; press += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** The label of the table region that holds the focused control, or null. */
async function regionOfFocus(page: Page): Promise<string | null> {
  return await page.evaluate(() => {
    const names = [
      "Your decision",
      "Your hand",
      "Base",
      "Supply",
      "Influences in this game",
      "Opponents",
      "Log",
    ];
    const region = document.activeElement?.closest("section[aria-label]");
    const label = region?.getAttribute("aria-label") ?? null;
    return label !== null && names.includes(label) ? label : null;
  });
}

test("a whole turn with the keyboard only: choose a box, Build with a place, confirm", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const sent = await script(page, mainActionView(), {
    "d2:station-0:1": buildView({
      players: NAMES.map((name, seat) => player(seat, { name })),
    }),
    "d6:c-1:1,0,3": view({
      players: NAMES.map((name, seat) => player(seat, { name })),
      pending: { seat: 1, kind: "main_action" },
    }),
  });
  await enter(page, "Terran Outpost: Build");

  // The decision is the first stop of the table.
  await page.keyboard.press("Tab");
  expect(await regionOfFocus(page)).toBe("Your decision");

  await tabTo(page, "Terran Outpost: Build");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Build Depot" })).toBeVisible();

  await tabTo(page, "Build Depot");
  await page.keyboard.press("Enter");
  const base = page.getByRole("region", { name: "Base" });
  await expect(base.getByRole("button", { name: "Place Depot at 1,-1" })).toBeFocused();

  await tabTo(page, "Place Depot at 1,0");
  await page.keyboard.press("Enter");
  await expect(base.getByRole("button", { name: "Placing: Turn Depot" })).toBeFocused();
  // Turn 1 of 3 is upright; two presses reach the third turn.
  await page.keyboard.press("r");
  await page.keyboard.press("r");

  await tabTo(page, /^Confirm: /);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Bea is choosing a main action.");

  expect(sent).toEqual([
    { id: "d2", option: "station-0:1" },
    { id: "d6", option: "c-1:1,0,3" },
  ]);
});

test("Tab goes from the decision to hand, Base, Supply, opponents, Influences and log", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const first = { ...mainActionView(), influencesInGame: ["Welfare", "Quarantine"] };
  // A line of the log whose card is a link.
  await script(page, first, {}, [naming(0, "drew", "mod-oort-dome")]);
  await enter(page, "Terran Outpost: Build");

  await expect(
    page.getByRole("region", { name: "Log" }).getByRole("button", { name: "Oort Dome" }),
  ).toBeVisible();

  // Once round the page from the first control of the decision, by buttons only: a region that
  // scrolls may be a stop of its own.
  await tabTo(page, "Terran Outpost: Draft");
  const seen = ["Your decision"];
  for (let press = 0; press < 80; press += 1) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement?.tagName !== "BUTTON")) continue;
    const region = await regionOfFocus(page);
    if (region === "Your decision" && seen.length > 1) break;
    if (region !== null && seen.at(-1) !== region) seen.push(region);
  }
  expect(seen).toEqual([
    "Your decision",
    "Your hand",
    "Base",
    "Supply",
    "Opponents",
    // With the log, over which they are drawn.
    "Influences in this game",
    "Log",
  ]);
});

/** Presses Tab in Help from Close until the focus is back there, and says where it stopped. */
async function roundHelp(page: Page): Promise<string[]> {
  const help = page.getByRole("dialog", { name: "Rulebook help" });
  await expect(help.getByRole("button", { name: "Close" })).toBeFocused();
  const stops: string[] = [];
  do {
    stops.push(
      await page.evaluate(() => {
        const at = document.activeElement;
        return at?.getAttribute("aria-label") ?? at?.textContent ?? "";
      }),
    );
    await page.keyboard.press("Tab");
  } while (
    stops.length < 10 &&
    !(await help
      .getByRole("button", { name: "Close" })
      .evaluate((close) => close === document.activeElement))
  );
  return stops;
}

test("Tab in Help stops at the rulings on the desktop, where they scroll on their own", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await script(page, mainActionView());
  await enter(page, "Terran Outpost: Build");
  await page.getByRole("button", { name: "Help", exact: true }).click();
  expect(await roundHelp(page)).toEqual(["Close", "Next", "Lunar Base rulings"]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Tab in Help goes from Next back to Close", async ({ page }) => {
    await script(page, mainActionView());
    await page.goto("./");
    await page.getByRole("textbox", { name: "Name" }).fill("Ann");
    await page.getByRole("button", { name: "Enter the lobby" }).tap();
    await page.getByRole("button", { name: "More" }).tap();
    // A control of a sheet that just opened waits, so that a second tap does not reach it.
    const help = page.getByRole("dialog", { name: "Rulebook help" });
    await expect(async () => {
      await page.getByRole("button", { name: "Rules help" }).tap({ timeout: 1000 });
      await expect(help).toBeVisible({ timeout: 500 });
    }).toPass();
    expect(await roundHelp(page)).toEqual(["Close", "Next"]);
  });
});

test("a choice dialog keeps the focus inside while it is open", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const asked = view({
    players: NAMES.map((name, seat) => player(seat, { name })),
    pending: {
      id: "d3",
      seat: 0,
      kind: "choose_one",
      options: [
        { id: "0", label: "Draw x2", card: "c-1" },
        { id: "1", label: "Discard", card: "c-1" },
      ],
    },
  });
  const sent = await script(page, asked, {
    "d3:1": view({ players: NAMES.map((name, seat) => player(seat, { name })) }),
  });
  await enter(page, "Draw x2");
  const dialog = page.getByRole("dialog");
  await expect(page.getByRole("button", { name: "Draw x2" })).toBeFocused();

  // Tab and Shift+Tab wrap inside the dialog.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Discard" })).toBeFocused();
  await page.keyboard.press("Tab");
  const hide = page.getByRole("button", { name: "Hide and look at the table" });
  await expect(hide).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Draw x2" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(hide).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Discard" })).toBeFocused();
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);

  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  expect(sent).toEqual([{ id: "d3", option: "1" }]);
});

const SEATINGS = [
  { label: "three seats", names: NAMES, supply: 4 },
  { label: "six seats", names: SIX, supply: 9 },
];

/** True while the focused element is inside the dialog with this name. */
async function focusInDialog(page: Page, name: string | RegExp): Promise<boolean> {
  return await page.getByRole("dialog", { name }).evaluate((dialog) => {
    return dialog === document.activeElement || dialog.contains(document.activeElement);
  });
}

/** Tab and Shift+Tab around the dialog; the focus never leaves it. */
async function expectContained(page: Page, name: string | RegExp): Promise<void> {
  for (const key of ["Tab", "Tab", "Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab"]) {
    await page.keyboard.press(key);
    expect(await focusInDialog(page, name), `${key} stays in the ${String(name)} dialog`).toBe(
      true,
    );
  }
}

test("a private hand takes the focus, keeps it, and gives it back on Escape", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await script(page, mainActionView(), {
    "d2:station-0:0": {
      view: mainActionView(),
      events: [
        {
          type: "hand_seen",
          looker: 0,
          opponent: 1,
          cards: [
            { instance: "b1", cardId: "mod-depot" },
            { instance: "b2", cardId: "agt-investor" },
          ],
          text: "Ann looked at Bea's hand: Depot, Investor.",
        },
      ],
    },
  });
  await enter(page, "Terran Outpost: Draft");
  await tabTo(page, "Terran Outpost: Draft");
  await page.keyboard.press("Enter");

  const name = "Bea's hand";
  await expect(page.getByRole("dialog", { name })).toBeVisible();
  expect(await focusInDialog(page, name)).toBe(true);
  await expectContained(page, name);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name })).toHaveCount(0);
  expect(await regionOfFocus(page)).toBe("Your decision");
});

test("a card opened from the log with the keyboard keeps the focus, then gives it back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await script(page, mainActionView(), {
    "d2:station-0:0": {
      view: mainActionView(),
      events: [
        {
          type: "card_drawn",
          seat: 0,
          card: { instance: "c-9", cardId: "mod-depot" },
          text: "Ann drew Depot.",
        },
      ],
    },
  });
  await enter(page, "Terran Outpost: Draft");
  await tabTo(page, "Terran Outpost: Draft");
  await page.keyboard.press("Enter");

  const link = page.getByRole("region", { name: "Log" }).getByRole("button", { name: "Depot" });
  for (let press = 0; press < 80; press += 1) {
    if (await link.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await focusInDialog(page, /Depot/)).toBe(true);
  await expectContained(page, /Depot/);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(link).toBeFocused();
});

test("an Influence in the game opens from its name while it can be Drafted, and answers nothing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const label = "Draft Welfare, pay 3";
  const sent = await script(page, {
    ...mainActionView(),
    influencesInGame: ["Quarantine", "Welfare"],
    supply: [{ instance: "i1", cardId: "ks-inf-welfare" }],
    pending: {
      id: "d4",
      seat: 0,
      kind: "draft",
      options: [{ id: "i1", card: "i1", label, price: 3 }],
    },
  });
  await enter(page, label);
  const name = page
    .getByRole("region", { name: "Influences in this game" })
    .getByRole("button", { name: "Welfare" });
  const dialog = page.getByRole("dialog", { name: "Welfare" });
  await tabTo(page, "Quarantine");
  await page.keyboard.press("Tab");
  await expect(name).toBeFocused();
  for (const key of ["Enter", "Space"]) {
    await page.keyboard.press(key);
    await expect(dialog).toContainText("Bases need 6 different Achievements to win");
    await expectContained(page, "Welfare");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(name).toBeFocused();
  }
  // The card in Supply is seen beside the dialog. A click there must not Draft it.
  const card = await page.getByRole("button", { name: label }).boundingBox();
  if (card === null) throw new Error("no card in Supply");
  await name.click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(card.x + card.width / 2, card.y + card.height / 2);
  expect(sent).toEqual([]);
  // The press leaves the focus in the dialog, so Escape still closes it.
  expect(await focusInDialog(page, "Welfare")).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(name).toBeFocused();
  await name.click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(name).toBeFocused();
  expect(sent).toEqual([]);
});

for (const { width, height } of [
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 820, height: 1180 },
]) {
  test(`the card that is read, its text and a Close of 44 px fit at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    // The Influence with the longest text.
    await script(page, { ...mainActionView(), influencesInGame: ["Blood Moon"] });
    await enter(page, "Blood Moon");
    await page.getByRole("button", { name: "Blood Moon" }).click();
    const dialog = page.getByRole("dialog", { name: "Blood Moon" });
    const close = dialog.getByRole("button", { name: "Close" });
    const box = await close.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
    // The look of the table's own buttons, not the browser's.
    await expect(close).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    for (const part of [dialog, close, dialog.locator("img"), ...(await dialog.locator("p").all())])
      await expect(part).toBeInViewport({ ratio: 1 });
    // Nothing reaches out of the dialog's own box.
    expect(
      await dialog.evaluate((node) => [
        node.scrollWidth - node.clientWidth,
        node.scrollHeight - node.clientHeight,
      ]),
    ).toEqual([0, 0]);
  });
}

test("a card zoomed with the space bar keeps the focus, then gives it back", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await script(page, mainActionView());
  await enter(page, "Terran Outpost: Build");

  const card = page.getByRole("region", { name: "Your hand" }).getByRole("button", {
    name: /Investor/,
  });
  for (let press = 0; press < 80; press += 1) {
    if (await card.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(card).toBeFocused();
  await page.keyboard.press("Space");
  const name = /Investor/;
  await expect(page.getByRole("dialog", { name })).toBeVisible();
  expect(await focusInDialog(page, name)).toBe(true);
  await expectContained(page, name);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name })).toHaveCount(0);
  await expect(card).toBeFocused();
});

test("the other side of your Station opens from its button, keeps the focus, then gives it back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const first = mainActionView();
  const ann = first.players[0];
  const station = { ...ann.base.station, named: "stn-shackleton" };
  const sent = await script(page, {
    ...first,
    players: [{ ...ann, base: { ...ann.base, station } }, ...first.players.slice(1)],
  });
  await enter(page, "Terran Outpost: Build");

  // The Station is highlighted by the decision, so the button lies beside its "Pick" tag.
  const base = page.getByRole("region", { name: "Base" });
  const label = "Look at the other side of your Station";
  const button = base.getByRole("button", { name: label });
  await expect(button).toBeVisible();
  const inside = (inner: DOMRect | null, outer: { width: number; height: number } | DOMRect) => {
    if (inner === null) return false;
    const left = "left" in outer ? outer.left : 0;
    const top = "top" in outer ? outer.top : 0;
    return (
      inner.left >= left - 0.5 &&
      inner.top >= top - 0.5 &&
      inner.right <= left + outer.width + 0.5 &&
      inner.bottom <= top + outer.height + 0.5
    );
  };
  const rect = async (target: ReturnType<Page["getByRole"]>) =>
    await target.evaluate((element) => element.getBoundingClientRect().toJSON() as DOMRect);
  expect(inside(await rect(button), await rect(base)), "the button lies in the Base region").toBe(
    true,
  );

  await tabTo(page, label);
  expect(await regionOfFocus(page)).toBe("Base");
  await page.keyboard.press("Enter");
  const name = "Shackleton";
  const dialog = page.getByRole("dialog", { name });
  await expect(dialog).toBeVisible();
  expect(await focusInDialog(page, name)).toBe(true);
  await expectContained(page, name);
  expect(
    inside(await rect(dialog), { width: 1280, height: 720 }),
    "the dialog lies in the window",
  ).toBe(true);
  const image = dialog.locator('img[src$="cards/w591/stn-shackleton.webp"]');
  await expect
    .poll(async () => await image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(page.getByTestId("base-viewport").first()).toHaveAttribute("data-fitted", "true");
  // Looking is the client's own business: nothing went to the server.
  expect(sent).toEqual([]);
});

for (const { width, height } of SIZES) {
  for (const seating of SEATINGS) {
    test(`the seven regions do not overlap at ${String(width)}x${String(height)} with ${seating.label}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await script(page, mainActionView(seating.names, seating.supply));
      await enter(page, "Terran Outpost: Build");

      const boxes = await page.evaluate(() => {
        const names = ["Opponents", "Supply", "Base", "Log", "Your decision", "Your hand"];
        return [...names, "Ann (you)"].map((name) => {
          const element = document.querySelector(`section[aria-label="${name}"]`);
          if (element === null) throw new Error(`no ${name}`);
          const { left, top, right, bottom } = element.getBoundingClientRect();
          return { name, left, top, right, bottom };
        });
      });
      expect(boxes).toHaveLength(7);
      for (const box of boxes) {
        expect(box.right - box.left, `${box.name} has width`).toBeGreaterThan(0);
        expect(box.bottom - box.top, `${box.name} has height`).toBeGreaterThan(0);
        expect(box.left, `${box.name} left`).toBeGreaterThanOrEqual(0);
        expect(box.right, `${box.name} right`).toBeLessThanOrEqual(width);
      }
      for (const [index, a] of boxes.entries()) {
        for (const b of boxes.slice(index + 1)) {
          const apart =
            a.right <= b.left + 0.5 ||
            b.right <= a.left + 0.5 ||
            a.bottom <= b.top + 0.5 ||
            b.bottom <= a.top + 0.5;
          expect(apart, `${a.name} and ${b.name} overlap`).toBe(true);
        }
      }

      // Nothing of the Base or Supply is cut off: they hold their content without a scrollbar.
      expect(
        await page.evaluate(() => {
          const found = ["Base", "Supply"].map((name) =>
            document.querySelector(`section[aria-label="${name}"]`),
          );
          return Math.max(
            ...found.map((region) =>
              region === null ? Infinity : region.scrollHeight - region.clientHeight,
            ),
          );
        }),
        "the Base and Supply hold their content",
      ).toBeLessThanOrEqual(1);

      // The decision bar and every control in it lie inside the window.
      const bar = boxes.find((box) => box.name === "Your decision");
      if (bar === undefined) throw new Error("no decision bar");
      expect(bar.top).toBeGreaterThanOrEqual(0);
      expect(bar.bottom).toBeLessThanOrEqual(height);
      for (const button of await page
        .getByRole("region", { name: "Your decision" })
        .getByRole("button")
        .all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      }
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(
        height,
      );

      // The screenshot goes to the ignored Playwright output directory.
      const dir = "test-results/screenshots";
      mkdirSync(dir, { recursive: true });
      const suffix = seating.names.length === 3 ? "" : "-six-seats";
      await page.screenshot({
        path: `${dir}/table-${String(width)}x${String(height)}${suffix}.png`,
      });
    });
  }
}
