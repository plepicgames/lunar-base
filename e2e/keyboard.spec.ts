import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { GameView } from "../src/protocol/messages.ts";
import { buildView } from "../src/client/testing/build-fixture.ts";
import { player, view } from "../src/client/testing/view-fixture.ts";
import { expect, test } from "./fixtures.ts";
import { placeDepot, tabTo } from "./keys.ts";
import { naming } from "./phone/choices.ts";
import type { Moment } from "./phone/games.ts";
import { openTable, type FakeServer } from "./server.ts";

// The table with the keyboard only, and its seven regions at the two sizes the
// brief names and two larger ones.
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

/** Opens the table on `first`, with `events` in the log, and waits for the control `ready`. */
async function show(
  page: Page,
  first: GameView,
  ready = "Terran Outpost: Build",
  events: Moment["events"] = [],
): Promise<FakeServer> {
  const server = await openTable(page, { view: first, events });
  await expect(page.getByRole("button", { name: ready })).toBeVisible();
  return server;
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
  const server = await show(page, mainActionView());
  const players = NAMES.map((name, seat) => player(seat, { name }));

  // The decision is the first stop of the table.
  await page.keyboard.press("Tab");
  expect(await regionOfFocus(page)).toBe("Your decision");

  await tabTo(page.getByRole("button", { name: "Terran Outpost: Build" }));
  await page.keyboard.press("Enter");
  const box = { decision: "d2", option: "station-0:1" };
  await expect.poll(server.decided).toEqual([box]);
  server.update({ view: buildView({ players }), events: [] });
  await expect(page.getByRole("button", { name: "Build Depot" })).toBeVisible();

  await placeDepot(page);
  // Way 1 of 3 is upright; two presses reach the third.
  await page.keyboard.press("r");
  await page.keyboard.press("r");

  await tabTo(page.getByRole("button", { name: /^Confirm: / }));
  await page.keyboard.press("Enter");
  await expect.poll(server.decided).toEqual([box, { decision: "d6", option: "c-1:1,0,3" }]);
  const pending = { seat: 1, kind: "main_action" };
  server.update({ view: view({ players, pending }), events: [] });
  await expect(page.getByRole("status")).toHaveText("Bea is choosing a Main Action.");
  expect(server.decided()).toHaveLength(2);
});

test("Tab goes from the decision to hand, Base, Supply, opponents, Influences and log", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const first = { ...mainActionView(), influencesInGame: ["Welfare", "Quarantine"] };
  // A line of the log whose card is a link.
  await show(page, first, undefined, [naming(0, "drew", "mod-oort-dome")]);

  await expect(
    page.getByRole("region", { name: "Log" }).getByRole("button", { name: "Oort Dome" }),
  ).toBeVisible();

  // Once round the page from the first control of the decision, by buttons only: a region that
  // scrolls may be a stop of its own.
  await tabTo(page.getByRole("button", { name: "Terran Outpost: Draft" }));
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
        // A switch is named by the label around it.
        const named = at?.closest("label") ?? at;
        return at?.getAttribute("aria-label") ?? named?.textContent ?? "";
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
  await show(page, mainActionView());
  await page.getByRole("button", { name: "Help", exact: true }).click();
  expect(await roundHelp(page)).toEqual(["Close", "Next", "Lunar Base rulings"]);
});

test("the settings open at the cogwheel, take Tab through both switches and close at Escape", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await show(page, mainActionView());
  const settings = page.getByRole("button", { name: "Settings" });
  await settings.focus();
  await page.keyboard.press("Enter");
  const fancy = page.getByRole("switch", { name: "Fancy visuals" });
  const music = page.getByRole("switch", { name: /^Background music/ });
  await page.keyboard.press("Tab");
  await expect(fancy).toBeFocused();
  await page.keyboard.press("Space");
  // The browser tests begin with the fancy visuals off (fixtures.ts).
  await expect(fancy).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(music).toBeFocused();
  await expect(music).toBeChecked();
  // The settings are whole on the screen.
  const box = await page.getByRole("group", { name: "Settings" }).boundingBox();
  expect(box !== null && box.y >= 0 && box.x >= 0 && box.x + box.width <= 1280).toBe(true);
  await page.keyboard.press("Escape");
  await expect(fancy).toBeHidden();
  await expect(settings).toBeFocused();
  expect(await page.evaluate(() => window.localStorage.getItem("lunar-base.fancy"))).toBe("on");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Tab in Help goes from Next back to Close", async ({ page }) => {
    await openTable(page, { view: mainActionView(), events: [] });
    await page.getByRole("button", { name: "More" }).tap();
    // A control of a sheet that just opened waits, so that a second tap does not reach it.
    const help = page.getByRole("dialog", { name: "Rulebook help" });
    await expect(async () => {
      await page.getByRole("button", { name: "Rules help" }).tap({ timeout: 1000 });
      await expect(help).toBeVisible({ timeout: 500 });
    }).toPass();
    expect(await roundHelp(page)).toEqual([
      "Close",
      "Sound",
      "Background musicPlays when the sound is on",
      "Next",
    ]);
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
  const server = await show(page, asked, "Draw x2");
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
  await expect.poll(server.decided).toEqual([{ decision: "d3", option: "1" }]);
  server.update({ view: { ...asked, pending: null }, events: [] });
  await expect(dialog).toHaveCount(0);
  expect(server.decided()).toHaveLength(1);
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
  const server = await show(page, mainActionView(), "Terran Outpost: Draft");
  await tabTo(page.getByRole("button", { name: "Terran Outpost: Draft" }));
  await page.keyboard.press("Enter");
  await expect.poll(server.decided).toEqual([{ decision: "d2", option: "station-0:0" }]);
  server.update({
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
  });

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
  const server = await show(page, mainActionView(), "Terran Outpost: Draft");
  await tabTo(page.getByRole("button", { name: "Terran Outpost: Draft" }));
  await page.keyboard.press("Enter");
  await expect.poll(server.decided).toEqual([{ decision: "d2", option: "station-0:0" }]);
  server.update({
    view: mainActionView(),
    events: [
      {
        type: "card_drawn",
        seat: 0,
        card: { instance: "c-9", cardId: "mod-depot" },
        text: "Ann drew Depot.",
      },
    ],
  });

  const link = page.getByRole("region", { name: "Log" }).getByRole("button", { name: "Depot" });
  await tabTo(link);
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
  const server = await show(
    page,
    {
      ...mainActionView(),
      influencesInGame: ["Quarantine", "Welfare"],
      supply: [{ instance: "i1", cardId: "ks-inf-welfare" }],
      pending: {
        id: "d4",
        seat: 0,
        kind: "draft",
        options: [{ id: "i1", card: "i1", label, price: 3 }],
      },
    },
    label,
  );
  const name = page
    .getByRole("region", { name: "Influences in this game" })
    .getByRole("button", { name: "Welfare" });
  const dialog = page.getByRole("dialog", { name: "Welfare" });
  await tabTo(page.getByRole("button", { name: "Quarantine" }));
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
  expect(server.decided()).toEqual([]);
  // The press leaves the focus in the dialog, so Escape still closes it.
  expect(await focusInDialog(page, "Welfare")).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(name).toBeFocused();
  await name.click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(name).toBeFocused();
  expect(server.decided()).toEqual([]);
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
    await show(page, { ...mainActionView(), influencesInGame: ["Blood Moon"] }, "Blood Moon");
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
  await show(page, mainActionView());

  const card = page.getByRole("region", { name: "Your hand" }).getByRole("button", {
    name: /Investor/,
  });
  await tabTo(card);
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
  const server = await show(page, {
    ...first,
    players: [{ ...ann, base: { ...ann.base, station } }, ...first.players.slice(1)],
  });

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

  await tabTo(button);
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
  expect(server.decided()).toEqual([]);
});

for (const { width, height } of SIZES) {
  for (const seating of SEATINGS) {
    test(`the seven regions do not overlap at ${String(width)}x${String(height)} with ${seating.label}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await show(page, mainActionView(seating.names, seating.supply));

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
