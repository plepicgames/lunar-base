import type { Page } from "@playwright/test";
import type { GameView } from "../src/protocol/messages.ts";
import { buildOption, buildView, capitalView } from "../src/client/testing/build-fixture.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import {
  TAP_MIN_PX,
  boxOf,
  dragTouch,
  outsideWindow,
  overlaps,
  showPane,
  showTable,
  tableView,
  tapAnswer,
  update,
  visibleRegions,
} from "./mobile/table.ts";

// Row M8 of docs/working/mobile/plan.md: the decision bar, the hand and the Build on the phone table.

type Pending = NonNullable<GameView["pending"]>;

const bar = (page: Page) => page.getByRole("region", { name: "Your decision" });
const base = (page: Page) => page.getByRole("region", { name: "Base", exact: true });
const grid = (page: Page) => base(page).getByTestId("base-viewport");
const places = (page: Page) => base(page).getByRole("button", { name: /^Place / });

const twelve = [
  ...buildView().hand,
  ...Array.from({ length: 9 }, (_, i) => ({ instance: `t${String(i)}`, cardId: "mod-depot" })),
];

const named = (name: string) => DEVICES.filter((each) => each.name === name)[0];

/** The eight longest names: they take the most lines above the Log. */
const influences = {
  config: { seats: 4, influences: true, kickstarter: true },
  influencesInGame: [
    "Space Cowboy Capitalism",
    "Runaway Bureaucracy",
    "Terran Crackdown",
    "Laika's Paradise",
    "Entropic Cascade",
    "Moonstone Cops",
    "Terran Embargo",
    "Lunar Alliance",
  ],
};

/** More boxes than the bar has room for. */
const manyBoxes: Pending = {
  id: "many",
  seat: 0,
  kind: "main_action",
  options: ["Draft", "Build", "Resell x2, Draw", "Build, Draw, Discard"].flatMap((box, i) =>
    ["Terran Outpost", "Fusion Reactor"].map((card) => ({
      id: `${card}:${String(i)}`,
      label: `${card}: ${box}`,
      card: "station-0",
      box: i,
    })),
  ),
};

/** One button per option, as the kinds without an interaction of their own have. */
const generic: Pending = {
  id: "generic",
  seat: 0,
  kind: "agent",
  options: [{ id: "go_on", label: "Go on to the Main Action" }],
};

const flip: Pending = {
  id: "flip",
  seat: 0,
  kind: "flip",
  options: [{ id: "0+1", label: "Flip", seats: [0, 1] }],
};

/** The Influences of the game share the Log pane, and the bar keeps its lead and a row of buttons. */
const expectARowBesideTheLog = async (page: Page, kind: string) => {
  await showPane(page, "Log");
  const message = `${kind}, with the Log open`;
  await expect(page.getByRole("region", { name: "Influences in this game" })).toBeVisible();
  await expect(bar(page).getByText(`You decide: ${kind}`), message).toBeInViewport({ ratio: 1 });
  await expect(bar(page).getByRole("button").first(), message).toBeInViewport({ ratio: 1 });
  const regions = await visibleRegions(page);
  expect(overlaps(regions), message).toEqual([]);
  expect(regions["Your hand"].cut, message).toBe(false);
  expect(regions.Log.bottom - regions.Log.top, message).toBeGreaterThanOrEqual(96);
};

for (const device of DEVICES.filter((each) => each.class === "compact")) {
  test.describe(device.name, () => {
    test.use(device.options);

    test("12 cards lie in the window, and the bar asks each kind of decision in 30% of it", async ({
      page,
    }) => {
      const { socket } = await showTable(page, tableView(4, { ...influences, hand: twelve }));
      const cards = page.getByRole("region", { name: "Your hand" }).getByRole("button");
      await expect(cards).toHaveCount(12);
      const hand = await Promise.all((await cards.all()).map(boxOf));
      expect(outsideWindow(page, Object.fromEntries(hand.entries()))).toEqual([]);
      expect(hand.map((box) => Math.round(box.right - box.left))).toEqual(twelve.map(() => 72));
      for (const [i, box] of hand.slice(1).entries()) {
        expect(box.left - hand[i].left, "room to press").toBeGreaterThanOrEqual(24 - 0.5);
      }

      const buttons = bar(page).getByRole("button");
      const ask = async (pending: GameView["pending"], count: number, seq: number) => {
        const state = tableView(4, { ...influences, pending, hand: twelve });
        const update = { type: "game.update", game: "g1", seq, view: state, events: [] };
        socket.send(JSON.stringify(update));
        const kind = pending?.kind ?? "";
        await expect(buttons, kind).toHaveCount(count);
        await expect(bar(page).getByText(`You decide: ${kind}`)).toBeInViewport({ ratio: 1 });
        // A Flip is picked in Players.
        await showPane(page, "Base");
        const regions = await visibleRegions(page);
        expect(overlaps(regions), kind).toEqual([]);
        expect(regions["Your hand"].cut, kind).toBe(false);
        expect(regions.Base.bottom - regions.Base.top, kind).toBeGreaterThanOrEqual(200);
        const { top, bottom } = regions["Your decision"];
        expect(bottom - top, kind).toBeLessThanOrEqual(device.options.viewport.height * 0.3 + 1);
        const boxes = await Promise.all((await buttons.all()).map(boxOf));
        for (const box of boxes) {
          const short = Math.min(box.right - box.left, box.bottom - box.top);
          expect(short, kind).toBeGreaterThanOrEqual(TAP_MIN_PX);
        }
        await expectARowBesideTheLog(page, kind);
        return boxes.filter((box) => box.bottom <= bottom).length;
      };
      expect(await ask(tableView(4).pending, 3, 2), "every box of a Station is in view").toBe(3);
      expect(await ask(manyBoxes, 8, 3), "a whole row is in view").toBeGreaterThanOrEqual(2);
      for (const [index, pending] of [generic, flip, buildView().pending].entries()) {
        expect(await ask(pending, 1, index + 4)).toBe(1);
      }
    });
  });
}

const SIDEWAYS = DEVICES.filter((each) => each.class === "short");
const MOUSE = { isMobile: false, hasTouch: false };
for (const { name, options } of [
  ...SIDEWAYS,
  // A low window of a desktop.
  { name: "960x600 with a mouse", options: { ...named("960x600").options, ...MOUSE } },
]) {
  test.describe(name, () => {
    test.use(options);

    test("the bar asks each kind of decision beside the Base, and no button is out of reach", async ({
      page,
    }) => {
      const { socket } = await showTable(page, tableView(6, { ...influences, hand: twelve }));
      const cards = page.getByRole("region", { name: "Your hand" }).getByRole("button");
      await expect(cards).toHaveCount(12);
      const hand = await Promise.all((await cards.all()).map(boxOf));
      expect(outsideWindow(page, Object.fromEntries(hand.entries()))).toEqual([]);

      const station = base(page).getByRole("img", { name: "Terran Outpost" });
      const room = await boxOf(grid(page));
      const buttons = bar(page).getByRole("button");
      const asked = [
        [tableView(4).pending, 3],
        [generic, 1],
        [flip, 1],
        [buildView().pending, 1],
        [manyBoxes, 8],
      ] as const;
      for (const [index, [pending, count]] of asked.entries()) {
        const kind = `${pending?.kind ?? ""}, ${String(count)} buttons`;
        update(socket, index + 2, tableView(6, { ...influences, pending, hand: twelve }));
        await expect(buttons, kind).toHaveCount(count);
        // A Flip is picked in Players.
        await page.getByRole("tab", { name: "Base" }).click();
        await expect(bar(page).getByText("You decide:"), kind).toBeInViewport({ ratio: 1 });
        await expect(station, kind).toBeInViewport({ ratio: 0.99 });
        expect(await boxOf(grid(page)), `${kind}: the Base stays`).toEqual(room);
        const regions = await visibleRegions(page);
        expect(overlaps(regions), kind).toEqual([]);
        expect(
          Object.keys(regions).filter((region) => regions[region].cut),
          kind,
        ).toEqual([]);
        for (const button of await buttons.all()) {
          // Eight boxes are more than the bar holds: it scrolls to the others.
          if (pending === manyBoxes) await button.scrollIntoViewIfNeeded();
          await expect(button, kind).toBeInViewport({ ratio: 1 });
          const { left, top, right, bottom } = await boxOf(button);
          expect(Math.min(right - left, bottom - top), kind).toBeGreaterThanOrEqual(TAP_MIN_PX);
        }
      }

      update(
        socket,
        7,
        tableView(6, { ...influences, pending: buildView().pending, hand: twelve }),
      );
      await page.getByRole("button", { name: "Build Depot" }).first().dispatchEvent("click");
      await places(page).and(page.getByLabel("Place Depot at 1,0")).click();
      await expect(buttons).toHaveText(["Confirm", "Back", "Do not Build"]);
      for (const button of await buttons.all()) {
        await expect(button, "the turn of a Build").toBeInViewport({ ratio: 1 });
      }
      expect(await boxOf(grid(page)), "the turn of a Build: the Base stays").toEqual(room);
    });
  });
}

const atLeastATap = async (page: Page) => {
  for (const place of await places(page).all()) {
    const { left, top, right, bottom } = await boxOf(place);
    expect(Math.min(right - left, bottom - top)).toBeGreaterThanOrEqual(TAP_MIN_PX - 0.1);
  }
};

for (const device of DEVICES.filter(({ name }) => ["360x640", "390x844"].includes(name))) {
  test.describe(`a Build by taps at ${device.name}`, () => {
    test.use(device.options);

    test("Module, place, turn, Confirm, and the Base stays where it is", async ({ page }) => {
      const { hand, pending } = buildView();
      const { sent } = await showTable(page, tableView(4, { hand, pending }));
      const decided = () => sent.filter(({ type }) => type === "game.decide");
      const room = await boxOf(grid(page));

      await page.getByRole("button", { name: "Build Depot" }).tap();
      await tapAnswer(page, "Build Depot");
      await expect(places(page)).toHaveCount(8);
      const station = base(page).getByRole("img", { name: "Terran Outpost" });
      const first = await boxOf(station);
      const expectNothingMoved = async (step: string) => {
        expect(await boxOf(grid(page)), step).toEqual(room);
        expect(await boxOf(station), step).toEqual(first);
      };
      expect(await boxOf(grid(page)), "a Module is picked").toEqual(room);
      await atLeastATap(page);
      const controls = await boxOf(page.getByRole("button", { name: "Zoom in" }));
      for (const place of await places(page).all()) {
        expect(overlaps({ place: await boxOf(place), controls })).toEqual([]);
      }

      await places(page).and(page.getByLabel("Place Depot at 1,0")).tap();
      await expectNothingMoved("a place is picked");
      await atLeastATap(page);
      const preview = base(page).getByRole("button", { name: "Turn Depot" });
      await expect(preview).toHaveAttribute("data-turns", "0");
      const { left, top } = await boxOf(preview);
      await page.touchscreen.tap(left + 20, top + 20);
      await expect(preview).toHaveAttribute("data-turns", "2");
      await expectNothingMoved("it is turned");

      const status = bar(page).getByRole("status");
      await expect(status).toContainText("Price: 1 Credit.");
      await expect(status).toContainText("Orbs formed: yellow, red.");
      await expect(status).toBeInViewport({ ratio: 1 });
      for (const button of await bar(page).getByRole("button").all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      }
      expect(decided()).toEqual([]);
      await bar(page)
        .getByRole("button", { name: /^Confirm: / })
        .tap();
      await expect.poll(decided).toHaveLength(1);
      expect(decided()[0].option).toBe("c-1:1,0,2");
    });

    test("Lunar Capital beside a Habitat: every place can be pressed and no button covers one", async ({
      page,
    }) => {
      const { hand, pending, players } = capitalView();
      const state = tableView(4);
      const [ann, ...others] = state.players;
      await showTable(page, {
        ...state,
        hand,
        pending,
        players: [{ ...ann, base: players[0].base }, ...others],
      });
      await page.getByRole("button", { name: "Build Lunar Capital" }).tap();
      await tapAnswer(page, "Build Lunar Capital");
      await expect(places(page)).toHaveCount(8);
      await atLeastATap(page);
      for (const place of await places(page).all())
        await expect(place).toBeInViewport({ ratio: 0.99 });
      await base(page).getByRole("button", { name: "Place Lunar Capital at 0,-1" }).tap();
      await expect(bar(page).getByRole("status")).toContainText("Orbs formed: red, blue.");
    });
  });
}

test.describe("a choice asked in a dialog at 360x640", () => {
  test.use(DEVICES.filter(({ name }) => name === "360x640")[0].options);

  test("dims the whole window: the rules of the bar do not move it", async ({ page }) => {
    const options = [{ id: "now", label: "Resolve it now", card: "station-0" }];
    await showTable(page, tableView(2, { pending: { id: "d7", seat: 0, kind: "defer", options } }));
    const dialog = page.getByRole("dialog", { name: /^Resolve the text/ });
    expect(await boxOf(dialog.locator(".."))).toEqual({ left: 0, top: 0, right: 360, bottom: 640 });
    await expect(dialog.getByRole("button", { name: "Resolve it now" })).toHaveCSS(
      "font-size",
      "16px",
    );
  });
});

test.describe("places far apart at 360x640", () => {
  test.use(DEVICES.filter(({ name }) => name === "360x640")[0].options);

  const farApart = tableView(4, {
    hand: buildView().hand,
    pending: {
      id: "d6",
      seat: 0,
      kind: "build",
      options: [buildOption("c-1", -6, 0, 0, 1, []), buildOption("c-1", 6, 0, 0, 1, [])],
    },
  });

  test("stay 44 px: the Base is not scrolled to the first, and a drag brings the others", async ({
    page,
  }) => {
    await showTable(page, farApart);
    await page.getByRole("button", { name: "Build Depot" }).tap();
    await tapAnswer(page, "Build Depot");
    await atLeastATap(page);
    const room = await boxOf(grid(page));
    const middle = async () => {
      const { left, right } = await boxOf(base(page).getByRole("img", { name: "Terran Outpost" }));
      return (left + right) / 2;
    };
    expect(await middle()).toBeCloseTo((room.left + room.right) / 2, 0);

    const far = base(page).getByRole("button", { name: "Place Depot at 6,0" });
    await expect(far).not.toBeInViewport();
    const y = room.bottom - 10;
    await dragTouch(page, { x: room.right - 10, y }, { x: room.right - 190, y });
    await expect(far).toBeInViewport({ ratio: 1 });
    // Chromium takes the first tap soon after so fast a drag for the end of the drag.
    await expect(async () => {
      await far.tap();
      await expect(bar(page).getByRole("button", { name: /^Confirm: / })).toBeVisible({
        timeout: 200,
      });
    }).toPass();
    expect((await boxOf(base(page).getByRole("button", { name: "Turn Depot" }))).left).toBeLessThan(
      room.right,
    );
  });

  test("a place the keyboard goes to comes into view, and Fit brings the Base back", async ({
    page,
  }) => {
    await showTable(page, farApart);
    const station = base(page).getByRole("img", { name: "Terran Outpost" });
    await page.getByRole("button", { name: "Build Depot" }).focus();
    await page.keyboard.press("Enter");
    await expect(base(page).getByRole("button", { name: "Place Depot at -6,0" })).toBeInViewport({
      ratio: 0.99,
    });
    await page.getByRole("button", { name: "Fit Base" }).tap();
    const room = await boxOf(grid(page));
    const { left, right } = await boxOf(station);
    expect((left + right) / 2).toBeCloseTo((room.left + room.right) / 2, 0);
  });
});
