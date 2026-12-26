import type { Page } from "@playwright/test";
import type { GameView } from "../src/protocol/messages.ts";
import { exchange, flip, target } from "./phone/choices.ts";
import {
  late,
  longNames,
  openTable,
  six,
  waitingOn,
  wideNames,
  type Moment,
} from "./phone/games.ts";
import { buildPending, player, view } from "../src/client/testing/view-fixture.ts";
import { expect, test } from "./fixtures.ts";

// The picture table draws a scripted game over the real built client: the
// socket is answered by the spec, so the table can be shown with any seats
// and any length of log.
const NAMES = ["Ann", "Bea", "Cy", "Dee", "Eve", "Flo"];

async function showTable(
  page: Page,
  seats: number,
  events: number,
  query = "",
  scripted: Partial<GameView> = {},
  decisions: { decision: string; option: string }[] = [],
  /** The server answers a choice by asking the same again as a new decision. */
  again = false,
): Promise<void> {
  const state = view({
    config: { seats, influences: false, kickstarter: false },
    players: Array.from({ length: seats }, (_, seat) =>
      player(seat, {
        name: NAMES[seat],
        credits: 7,
        colonists: 4,
        achievements: ["atom", "dog"],
        handSize: 3,
      }),
    ),
    hand: Array.from({ length: 3 }, (_, i) => ({ instance: `h${String(i)}`, cardId: "mod-depot" })),
    supply: Array.from({ length: seats + 3 }, (_, i) => ({
      instance: `s${String(i)}`,
      cardId: "mod-depot",
    })),
    pending: buildPending,
    ...scripted,
  });
  const log = Array.from({ length: events }, (_, i) => ({
    type: "turn_started",
    seat: i % seats,
    turn: i + 1,
    text: `Player ${String((i % seats) + 1)} started turn ${String(i + 1)}.`,
  }));
  await page.routeWebSocket("**/ws", (socket) => {
    socket.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as {
        type: string;
        decision?: string;
        option?: string;
      };
      if (message.type === "game.decide" && message.decision && message.option) {
        decisions.push({ decision: message.decision, option: message.option });
        const seq = decisions.length + 1;
        const pending = { ...state.pending, id: `again-${String(seq)}` };
        const next = { game: "g1", seq, view: { ...state, pending }, events: log.slice(-1) };
        if (again) socket.send(JSON.stringify({ type: "game.update", ...next }));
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
        JSON.stringify({ type: "game.update", game: "g1", seq: 1, view: state, events: log }),
      );
    });
  });
  await page.goto(`./${query}`);
  await page.getByRole("textbox", { name: "Name" }).fill("Ann");
  await page.getByRole("button", { name: "Enter the lobby" }).click();
  const ready =
    query === ""
      ? page.getByRole("region", { name: "Opponents" })
      : page.getByRole("button", { name: "Do not Build", exact: true });
  await expect(ready).toBeVisible();
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
}

test("a mouse click on a candidate Module sends its D11 option", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  const decisions: { decision: string; option: string }[] = [];
  await showTable(
    page,
    3,
    0,
    "",
    {
      players: [
        player(0, { name: "Ann" }),
        player(1, {
          name: "Bea",
          base: {
            ...player(1).base,
            modules: [{ instance: "candidate", cardId: "mod-depot", x: 1, y: 0, q: 0 }],
          },
        }),
        player(2, { name: "Cy" }),
      ],
      pending: {
        id: "steal",
        seat: 0,
        kind: "steal_module",
        options: [
          {
            id: "candidate",
            label: "Steal Depot at 1,0 from Player 2",
            card: "candidate",
            target: 1,
          },
        ],
      },
    },
    decisions,
  );
  await page.getByRole("button", { name: "Steal Depot at 1,0 from Bea" }).click();
  await expect.poll(() => decisions).toEqual([{ decision: "steal", option: "candidate" }]);
});

/** The engine's Flip of `size` Stations among `count`. */
function flipOf(count: number, size: 1 | 2): Partial<GameView> {
  const options = Array.from({ length: 2 ** count }, (_, mask) => {
    const seats = [...NAMES.keys()].filter((seat) => (mask & (1 << seat)) !== 0);
    const stations = seats.map((seat) => `Player ${String(seat + 1)}'s Station`);
    return { id: String(mask), label: `Flip ${stations.join(", ")}`, seats };
  }).filter(({ seats }) => seats.length === size);
  return { pending: { id: "flip", seat: 0, kind: "flip", options } };
}

test("a Flip by the keyboard: a chosen Station shows it and moves nothing, and the bar names the pair", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const decisions: { decision: string; option: string }[] = [];
  await showTable(page, 6, 0, "", flipOf(6, 2), decisions);
  const station = page.getByRole("button", { name: "Bea's Station" });
  const look = () =>
    station.evaluate((element) => {
      const { backgroundColor, borderTopStyle } = getComputedStyle(element);
      const { height, width } = element.getBoundingClientRect();
      return { backgroundColor, borderTopStyle, box: [height, width] };
    });
  const send = page.getByRole("region", { name: "Your decision" }).getByRole("button");
  await expect(send).toHaveText("Choose two Stations");
  await expect(send).toBeDisabled();
  const before = await look();
  await station.focus();
  await page.keyboard.press("Enter");
  await expect(station).toHaveAttribute("aria-pressed", "true");
  await expect(station).toBeFocused();
  const after = await look();
  expect(after.backgroundColor).not.toBe(before.backgroundColor);
  expect(after.borderTopStyle).toBe("double");
  expect(after.box).toEqual(before.box);
  await expect(send).toHaveText("Choose one more Station");
  await expect(send).toBeDisabled();
  await page.getByRole("button", { name: "Flo's Station" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Cy's Station" })).toBeDisabled();
  await expect(send).toHaveText("Flip Bea’s and Flo’s Stations");
  await send.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => decisions).toEqual([{ decision: "flip", option: "34" }]);
});

for (const [width, height, name] of [
  [1280, 720, "Richard White"],
  [1024, 768, "Richard White"],
  // A name that takes two lines in its button. The rail may scroll then, but nothing moves.
  [1280, 720, "Theodora Finch-Hatton"],
  [1024, 768, "Theodora Finch-Hatton"],
] as const) {
  test(`choosing a Station moves no panel beside ${name}'s at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const names = ["Ann Brown", "Richard Brown", "Richard Green", "Bob", name, "Richard Black"];
    const players = names.map((who, seat) => player(seat, { name: who, kind: "bot" }));
    await showTable(page, 6, 0, "", { players, ...flipOf(6, 2) });
    const rail = page.getByRole("region", { name: "Opponents" });
    const last = rail.getByRole("button", { name: "Richard Black's Station" });
    if (name === "Richard White") await expect(last).toBeInViewport({ ratio: 1 });
    /** Where each button lies in the rail, however far it is scrolled. */
    const places = () =>
      rail.evaluate((node) =>
        [...node.querySelectorAll("button")].map((button) => {
          const { top, height } = button.getBoundingClientRect();
          return [Math.round(top + node.scrollTop), Math.round(height)];
        }),
      );
    const before = await places();
    for (const who of names) {
      const station = rail.getByRole("button", { name: `${who}'s Station` });
      await station.press("Enter");
      await expect(station).toHaveAttribute("aria-pressed", "true");
      expect(await places(), who).toEqual(before);
      await station.press("Enter");
    }
    if (name === "Richard White") await expect(last).toBeInViewport({ ratio: 1 });
  });
}

for (const [seats, width, height] of [
  [6, 1024, 768],
  [6, 1280, 720],
  [5, 1280, 720],
  [4, 1280, 720],
  [6, 1366, 768],
  [6, 1440, 900],
  [6, 1920, 1080],
  [6, 1180, 820],
  [6, 820, 1180],
]) {
  test(`${String(seats)} Stations to Flip are all in view at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    // The longest second line: a named Station that turns to the Outpost, and three Achievements.
    const players = NAMES.slice(0, seats).map((name, seat) => {
      const { base } = player(seat);
      const station = { ...base.station, cardId: "stn-selene-labs", side: "named" as const };
      const achievements = ["atom", "dog", "dome"] as GameView["players"][number]["achievements"];
      return player(seat, { name, kind: "bot", achievements, base: { ...base, station } });
    });
    await showTable(page, seats, 6, "", { players, ...flipOf(seats, 1) });
    const rail = page.getByRole("region", { name: "Opponents" });
    // Under 1024 px wide your own lies under your counters. Its name begins with "You: ".
    const buttons = page.getByRole("button", { name: /^(You: )?Flip .+ → / });
    await expect(buttons).toHaveCount(seats);
    // Nothing was scrolled: the last Station can be pressed as the page opens.
    for (const button of await buttons.all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
      expect(await button.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    }
    await expect(rail.getByRole("button", { name: /^View / })).toHaveCount(seats - 1);
    // The Base gives way instead of being cut: its whole region shows without scrolling.
    await expect(page.getByRole("region", { name: "Base" })).toBeInViewport({ ratio: 0.999 });
    expect(
      await page.evaluate(() => {
        const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement;
        return [scrollWidth - clientWidth, scrollHeight - clientHeight];
      }),
    ).toEqual([0, 0]);
  });
}

// The fullest rail a target can have: six Bases of the late game, each with the two Stations it Flips.
for (const [width, height] of [
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1180, 820],
  [820, 1180],
]) {
  test(`six targets are all in view at ${String(width)}x${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const { view: asked } = target(await six());
    await showTable(page, 6, 6, "", asked);
    const rail = page.getByRole("region", { name: "Opponents" });
    const buttons = page.getByRole("button", { name: /: Target / });
    await expect(buttons).toHaveCount(6);
    await expect(buttons.nth(1)).toHaveText("Flip Ann's + Cy's Stations");
    for (const button of await buttons.all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
      expect(await button.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    }
    expect(await rail.evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
  });
}

// Names of 20 letters: a label takes the lines that the rail has for it.
for (const [width, height] of [
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
  [1180, 820],
]) {
  test(`six names of 20 letters: every choice on a player is in view at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const game = await six();
    for (const [ask, count, first] of [
      [target(game), 6, "You: Flip Bea Moonwalker of Ty's + Flo Moonwalker of Ty's Stations"],
      [flip(game, 1), 6, "You: Flip Ann Moonwalker of Ty's Station"],
      [exchange(game), 5, "Exchange with Bea Moonwalker of Ty's Station"],
    ] as const) {
      const tab = await page.context().newPage();
      await tab.setViewportSize({ width, height });
      const { view: asked } = longNames(ask);
      await showTable(tab, 6, 6, "", asked);
      const rail = tab.getByRole("region", { name: "Opponents" });
      const buttons = rail.locator("button[title]");
      await expect(buttons).toHaveCount(count);
      await expect(buttons.first()).toContainText(first);
      for (const button of await buttons.all()) await expect(button).toBeInViewport({ ratio: 1 });
      const found = await rail.evaluate((node) => ({
        scrolls: node.scrollHeight - node.clientHeight,
        // The sides of the Stations: their type, and that each takes one line where height is short.
        sides: [...node.querySelectorAll("button[title] > span + span")].map((side) => {
          const { fontSize } = getComputedStyle(side);
          return [
            Number.parseFloat(fontSize) >= 13,
            innerWidth > 1440 || side.getBoundingClientRect().height < 20,
          ];
        }),
      }));
      expect(found.scrolls).toBe(0);
      const sides = count === 6 && first.endsWith("Station") ? 6 : 0;
      expect(found.sides).toEqual(Array.from({ length: sides }, () => [true, true]));
      await tab.close();
    }
  });
}

// Each name is shortened on its own, so that a touch player sees every player a choice names.
for (const [width, height] of [
  [820, 1180],
  [1024, 768],
  [1280, 720],
]) {
  test(`every player in a choice can be recognised by 20 wide letters at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const game = await six();
    const server = await openTable(page, wideNames(waitingOn(game, 1)));
    for (const [ask, count, each] of [
      [target(game), 6, 2],
      [flip(game, 1), 6, 1],
      [exchange(game), 5, 1],
    ] as const) {
      for (const alike of [false, true]) {
        const { view, events } = wideNames(ask, alike);
        const { pending } = view;
        if (pending === null || !("id" in pending)) throw new Error("no decision");
        const id = `${pending.id}-${String(alike)}`;
        server.update({ view: { ...view, pending: { ...pending, id } }, events });
        const buttons = page.locator("section button[title]");
        await expect(buttons).toHaveCount(count);
        await expect(buttons.first()).toHaveAttribute("title", alike ? /W[A-F]\b/ : /[A-F]W/);
        const names = view.players.map(({ name }) => name);
        for (const button of await buttons.all()) {
          await expect(button).toBeInViewport({ ratio: 1 });
          // The accessible name is the whole sentence.
          const said = (await button.getAttribute("aria-label")) ?? (await button.innerText());
          expect(names.filter((name) => said.includes(name)).length).toBeGreaterThanOrEqual(each);
          const shown = await button.evaluate((node) => {
            const label = node.querySelector("span")?.getBoundingClientRect();
            const inside = (part: Element) => {
              const { left, right, top, bottom } = part.getBoundingClientRect();
              return (
                label !== undefined &&
                left >= label.left - 1 &&
                right <= label.right + 1 &&
                top >= label.top - 1 &&
                bottom <= label.bottom + 1
              );
            };
            return [...node.querySelectorAll("[data-short-name]")].map((name) => ({
              whole: inside(name),
              // Two letters and the ellipsis, or the letter that tells it from the others.
              start: name.getBoundingClientRect().width >= 36,
              keys: [...name.querySelectorAll("[data-key]")].map(
                (key) => inside(key) && key.scrollWidth <= key.clientWidth + 1,
              ),
            }));
          });
          expect(shown).toEqual(
            Array.from({ length: each }, () => ({
              whole: true,
              start: true,
              keys: alike ? [true] : [],
            })),
          );
        }
      }
    }
  });
}

// The height that the rail has left goes to the small Bases.
for (const [width, height, four, all] of [
  [1024, 768, 90, 32],
  [1280, 720, 75, 24],
  [1366, 768, 90, 32],
  [1440, 900, 100, 58],
  [1920, 1080, 120, 52],
  [1180, 820, 75, 42],
]) {
  test(`the small Bases use the height of the rail at ${String(width)}x${String(height)}`, async ({
    page,
    context,
  }) => {
    for (const [tab, game, least] of [
      [page, await late(), four],
      [await context.newPage(), await six(), all],
    ] as const) {
      await tab.setViewportSize({ width, height });
      await showTable(tab, game.view.players.length, 6, "", game.view);
      const rail = tab.getByRole("region", { name: "Opponents" });
      for (const preview of await rail.getByRole("button", { name: /^View / }).all())
        await expect.poll(async () => (await preview.boundingBox())?.height).toBeGreaterThan(least);
      expect(await rail.evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
    }
  });
}

const ORDINARY = ["Alice", "Martin", "Robert", "Sophie", "Daniel", "Thomas"];
for (const [width, height] of [
  [1024, 768],
  [1280, 720],
]) {
  for (const [who, names] of [
    ["six ordinary names", ORDINARY],
    ["two of one name", ORDINARY.with(2, "Martin")],
    ["two non-human players of one name", ["Ann", "Bot 3", "Bot 3", "Dee", "Eve", "Flo"]],
  ] as const) {
    test(`six targets with ${who} are all in view at ${String(width)}x${String(height)}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const { view: asked } = target(await six());
      const players = asked.players.map((one, seat) => ({ ...one, name: names[seat] }));
      await showTable(page, 6, 6, "", { ...asked, players });
      const rail = page.getByRole("region", { name: "Opponents" });
      const buttons = rail.getByRole("button", { name: /: Target / });
      await expect(buttons).toHaveCount(6);
      for (const button of await buttons.all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      }
      expect(await rail.evaluate((node) => node.scrollHeight - node.clientHeight)).toBe(0);
    });
  }
}

test("six targets leave the Base its size at 820x1180", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  const { view: asked } = target(await six());
  await showTable(page, 6, 6, "", asked);
  const box = (name: string) => page.getByRole("region", { name, exact: true }).boundingBox();
  await expect.poll(async () => (await box("Opponents"))?.height).toBeLessThanOrEqual(341);
  expect((await box("Base"))?.height).toBeGreaterThanOrEqual(426);
  const card = await page.getByTestId("base-card").first().boundingBox();
  expect(Math.round(card?.width ?? 0)).toBeGreaterThanOrEqual(52);
});

for (const [width, height, name] of [
  [1440, 900, "Wilhelmina Longnames"],
  [1440, 900, "W".repeat(20)],
  [820, 1180, "W".repeat(20)],
] as const) {
  test(`the pointer stays beside ${name} at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const players = ["Ann", name, "Cy"].map((one, seat) =>
      player(seat, { name: one, kind: "bot" }),
    );
    await showTable(page, 3, 0, "", { players, pending: { seat: 1, kind: "build" } });
    const found = await page.locator("[data-deciding] [data-pointer]").evaluate((pointer) => {
      const before = pointer.previousElementSibling;
      if (before === null) throw new Error("no name");
      const [one, other] = [pointer.getBoundingClientRect(), before.getBoundingClientRect()];
      return {
        gap: Math.round(one.left - other.right),
        beside: one.top >= other.top && one.bottom <= other.bottom,
        drawn: getComputedStyle(pointer).backgroundColor,
      };
    });
    expect(found).toEqual({ gap: 4, beside: true, drawn: "rgb(252, 182, 31)" });
  });
}

for (const { width, height } of [
  { width: 1024, height: 768 },
  { width: 820, height: 1180 },
]) {
  test(`six names of the widest letters answer on every target and wrap in the log at ${String(width)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const decisions: { decision: string; option: string }[] = [];
    // One word of the longest name a player can have, in the widest letter.
    const names = NAMES.map((name) => name.charAt(0) + "W".repeat(19));
    const label = (seat: number, who: (at: number) => string) =>
      `Target ${who(seat)}: Flip ${who((seat + 5) % 6)}'s Station, ${who((seat + 1) % 6)}'s Station`;
    await showTable(
      page,
      6,
      6,
      "",
      {
        players: names.map((name, seat) => player(seat, { name })),
        config: { seats: 6, influences: true, kickstarter: false },
        influencesInGame: [
          "Quarantine",
          "Lunar Alliance",
          "Entropic Cascade",
          "Terran Embargo",
          "Terran Crackdown",
          "Laika's Paradise",
          "Space Cowboy Capitalism",
          "Runaway Bureaucracy",
        ],
        pending: {
          id: "six",
          seat: 0,
          kind: "target",
          options: names.map((_, seat) => ({
            id: String(seat),
            label: label(seat, (at) => `Player ${String(at + 1)}`),
            target: seat,
            seats: [(seat + 5) % 6, (seat + 1) % 6],
          })),
        },
      },
      decisions,
      true,
    );
    for (const seat of names.keys()) {
      const button = page.getByRole("button", { name: label(seat, (at) => names[at]) });
      await button.scrollIntoViewIfNeeded();
      expect(await button.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
      // Its lines may end in an ellipsis: the title says the whole label.
      await expect(button).toHaveAttribute(
        "title",
        label(seat, (at) => names[at]),
      );
      await button.click();
      // The next click answers the next decision, once the mouse may.
      const lines = page.getByRole("region", { name: "Log" }).getByRole("listitem");
      await expect(lines).toHaveCount(names.length + seat + 1);
      await expect(page.locator("[data-arming]")).toHaveCount(0);
    }
    await expect
      .poll(() => decisions.map(({ option }) => option))
      .toEqual(["0", "1", "2", "3", "4", "5"]);
    const log = page.getByRole("region", { name: "Log" });
    await expect(log).toContainText(`Turn 6 · ${names[5]}`);
    for (const region of [log, page.getByRole("region", { name: "Opponents" })]) {
      expect(await region.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    }
    expect(
      await page.evaluate(() => {
        const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement;
        return [scrollWidth - clientWidth, scrollHeight - clientHeight];
      }),
    ).toEqual([0, 0]);
    // However long the names, the decision and the hand stay on the page.
    for (const name of ["Your decision", "Your hand"]) {
      await expect(page.getByRole("region", { name })).toBeInViewport({ ratio: 0.99 });
    }
    await page.screenshot({
      path: test.info().outputPath(`six-long-names-${String(width)}.png`),
    });
  });
}

test("six players in a low window: two of one name can be told apart in the rail", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const twin = "W".repeat(20);
  const names = ["Ann", twin, twin, "Bot 4", "Bot 4", "Flo"];
  await showTable(page, 6, 0, "", { players: names.map((name, seat) => player(seat, { name })) });
  const opponents = page.getByRole("region", { name: "Opponents" });
  for (const name of [`${twin} (seat 2)`, `${twin} (seat 3)`, "Bot 4 (seat 4)", "Bot 4 (seat 5)"]) {
    const shown = opponents.getByRole("group", { name }).getByText(name, { exact: true });
    await expect(shown).toBeVisible();
    expect(await shown.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  }
  expect(await opponents.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
});

/** Each region's box, the page's scroll size, the board's scroll range and each opponent's box. */
async function measure(page: Page) {
  return await page.evaluate(() => {
    const region = (name: string) => {
      const element = document.querySelector(`section[aria-label="${name}"]`);
      if (element === null) throw new Error(`no ${name}`);
      return element;
    };
    const box = (element: Element) => {
      const { top, bottom, left, right, width, height } = element.getBoundingClientRect();
      return { top, bottom, left, right, width, height, area: width * height };
    };
    const board = region("Base");
    return {
      opponents: box(region("Opponents")),
      supply: box(region("Supply")),
      base: box(region("Base")),
      log: box(region("Log")),
      decision: box(region("Your decision")),
      hand: box(region("Your hand")),
      you: box(region("Ann (you)")),
      rail: [...region("Opponents").querySelectorAll("section[data-seat]")].map(box),
      groupsInHand: region("Your hand").querySelectorAll('[role="group"]').length,
      page: {
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
      },
      boardRange: board.scrollHeight - board.clientHeight,
    };
  });
}

const WIDE = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

// From 1024 px wide: opponents in a rail on the left, the Base with Supply beside it, the decision
// and the hand in the centre, your counters above the Log on the right.
for (const { width, height } of [WIDE[0], { width: 1024, height: 768 }]) {
  test(`the picture table has three columns at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await showTable(page, 4, 0);
    const found = await measure(page);

    for (const centre of [found.supply, found.base, found.decision, found.hand]) {
      expect(found.opponents.right).toBeLessThanOrEqual(centre.left + 0.5);
      expect(centre.right).toBeLessThanOrEqual(Math.min(found.you.left, found.log.left) + 0.5);
    }
    expect(found.base.right).toBeLessThanOrEqual(found.supply.left + 0.5);
    expect(found.supply.top).toBeCloseTo(found.base.top, 0);
    expect(found.supply.bottom).toBeLessThanOrEqual(found.hand.top + 0.5);
    expect(found.base.bottom).toBeLessThanOrEqual(found.decision.top + 0.5);
    expect(found.decision.bottom).toBeLessThanOrEqual(found.hand.top + 0.5);
    expect(found.you.bottom).toBeLessThanOrEqual(found.log.top + 0.5);
    // The opponents are stacked: one left edge, each below the one before.
    expect(found.rail).toHaveLength(3);
    expect(new Set(found.rail.map((opponent) => opponent.left)).size).toBe(1);
    for (const [index, opponent] of found.rail.entries()) {
      if (index > 0) expect(opponent.top).toBeGreaterThanOrEqual(found.rail[index - 1].bottom);
    }
  });
}

test("below 1024 px wide the table keeps the stacked arrangement", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await showTable(page, 4, 0);
  const found = await measure(page);
  expect(found.opponents.bottom).toBeLessThanOrEqual(found.supply.top + 0.5);
  // Your counters lie right of the hand, in its row.
  expect(found.you.left).toBeGreaterThanOrEqual(found.hand.right - 0.5);
  expect(found.you.top).toBeLessThan(found.hand.bottom);
  expect(found.you.bottom).toBeGreaterThan(found.hand.top);
});

test("your counters lie above the Log and the hand row holds only cards", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await showTable(page, 4, 0);
  const found = await measure(page);
  expect(found.you.left).toBeGreaterThanOrEqual(found.log.left - 0.5);
  expect(found.you.right).toBeLessThanOrEqual(found.log.right + 0.5);
  expect(found.you.bottom).toBeLessThanOrEqual(found.log.top + 0.5);
  expect(Math.abs(found.hand.left - found.base.left)).toBeLessThanOrEqual(1);
  // The hand spans the Base and Supply.
  expect(Math.abs(found.hand.right - found.supply.right)).toBeLessThanOrEqual(1);
  expect(found.groupsInHand).toBe(0);
});

// The scene of the report: four players, seven Supply cards, the first Main
// Action of the game. The Base measured 832x151 px before the rails.
test("at 1280x720 with four players the Base has twice its old area", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await showTable(page, 4, 0, "", {
    pending: {
      id: "d2",
      seat: 0,
      kind: "main_action",
      options: [
        { id: "station-0:0", label: "Terran Outpost: Draft", card: "station-0", box: 0 },
        { id: "station-0:1", label: "Terran Outpost: Build", card: "station-0", box: 1 },
        { id: "station-0:2", label: "Terran Outpost: Resell x2, Draw", card: "station-0", box: 2 },
      ],
    },
  });
  const { base } = await measure(page);
  expect(base.area).toBeGreaterThanOrEqual(2 * 832 * 151);
  expect(Math.min(base.top, base.left)).toBeGreaterThanOrEqual(0);
  expect(base.bottom).toBeLessThanOrEqual(720);
  expect(base.right).toBeLessThanOrEqual(1280);
});

for (const { width, height } of WIDE.slice(1)) {
  test(`the whole Base is on screen at ${String(width)}x${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await showTable(page, 4, 0);
    const found = await measure(page);
    expect(Math.min(found.base.top, found.base.left)).toBeGreaterThanOrEqual(0);
    expect(found.base.bottom).toBeLessThanOrEqual(height);
    expect(found.base.right).toBeLessThanOrEqual(width);
    expect(found.page.height).toBeLessThanOrEqual(height);
    expect(found.page.width).toBeLessThanOrEqual(width);
    expect(found.boardRange).toBeLessThanOrEqual(1);
  });
}

/** The first Supply card's size and the two piles' widths. */
async function measureSupply(page: Page) {
  return await page.evaluate(() => {
    const supply = document.querySelector('section[aria-label="Supply"]');
    if (supply === null) throw new Error("no Supply");
    const cards = [...supply.querySelectorAll("[data-card]")];
    const piles = ["deck", "discard"].map((pile) => {
      const image = supply.querySelector(`[data-pile="${pile}"] img`);
      if (image === null) throw new Error(`no ${pile}`);
      return image;
    });
    const { width, height } = cards[0].getBoundingClientRect();
    return {
      card: { width, height },
      piles: piles.map((pile) => pile.getBoundingClientRect().width),
    };
  });
}

// Supply is a strip under 1024 px wide and a column from there on; its cards grow with the window.
for (const { width, height, card, pile } of [
  { width: 1000, height: 900, card: 44, pile: 31 },
  { width: 1024, height: 768, card: 44, pile: 24 },
  { width: 1024, height: 900, card: 44, pile: 24 },
  { width: 1279, height: 720, card: 44, pile: 24 },
  { width: 1280, height: 720, card: 44, pile: 31 },
  { width: 1440, height: 850, card: 44, pile: 31 },
  { width: 1439, height: 900, card: 44, pile: 31 },
  { width: 1440, height: 900, card: 66, pile: 46 },
  { width: 1759, height: 1080, card: 66, pile: 46 },
  { width: 1920, height: 1080, card: 86, pile: 56 },
  { width: 2560, height: 1440, card: 112, pile: 56 },
]) {
  test(`a Supply card is ${String(card)} px and a pile ${String(pile)} px wide at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    // From another size, so that the change of the window is seen too.
    await page.setViewportSize({ width: 1100, height: 600 });
    await showTable(page, 4, 0);
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => await measureSupply(page))
      .toEqual({ card: { width: card, height: 2 * card }, piles: [pile, pile] });
  });
}

test("a Supply card zooms and carries its option at 1440x900", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const decisions: { decision: string; option: string }[] = [];
  const pending = {
    id: "d4",
    seat: 0,
    kind: "draft",
    options: [{ id: "s0", card: "s0", label: "Draft Depot (first)" }],
  };
  await showTable(page, 4, 0, "", { pending }, decisions);
  const supply = page.getByRole("region", { name: "Supply" });

  await supply.locator('[data-card="s1"]').focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("dialog", { name: "Depot" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await supply.getByRole("button", { name: "Draft Depot (first)" }).click();
  await expect.poll(() => decisions).toEqual([{ decision: "d4", option: "s0" }]);
});

/** For each tag of a region: its text, and how far its words reach over what shows of the card. */
async function measureTags(page: Page, region: string) {
  return await page.evaluate((name) => {
    const cards = [
      ...document.querySelectorAll(`section[aria-label="${name}"] [data-decision-option]`),
    ];
    // The ring of a glowing neighbour is 3 px wide.
    const ring = 3;
    // In the hand a tag hangs over the card.
    const hangs = name === "Your hand" ? 8.5 : 0;
    return cards.map((card, at) => {
      const tag = card.querySelector("[data-tag]");
      if (tag === null) throw new Error("no tag");
      const own = card.getBoundingClientRect();
      const next = cards.at(at + 1)?.getBoundingClientRect().left ?? Infinity;
      const parts = [...tag.children]
        .filter(
          (part) => part.textContent !== " · " && !part.matches("[data-hangs] > [data-check]"),
        )
        .map((part) => ({ text: part.textContent, box: part.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 0 && box.height > 0);
      const words = parts.map(({ box }) => box);
      const shows = Math.min(own.right, next > own.left ? next - ring : Infinity);
      return {
        text: tag.textContent,
        // The verb and the price that are drawn, whatever the text says.
        drawn: parts.map(({ text }) => text),
        shape: tag.getAttribute("data-tag"),
        covered: Math.max(0, ...words.map(({ right }) => Math.ceil(right - shows - 0.5))),
        outside: words.some(({ left, top, bottom }) => {
          return left < own.left || top < own.top - hangs || bottom > own.bottom;
        }),
        // The price stands beside the verb, not under it.
        beside: words.every(({ top }) => Math.abs(top - words[0].top) < 1),
        low: words.every(({ top }) => top > (own.top + own.bottom) / 2),
        type: Number.parseFloat(getComputedStyle(tag).fontSize),
      };
    });
  }, region);
}

for (const { width, height, narrow } of [
  { width: 1024, height: 768, narrow: "line" },
  { width: 1280, height: 720, narrow: "line" },
  { width: 1180, height: 820, narrow: "line" },
  { width: 820, height: 1180, narrow: "tight" },
]) {
  test.describe(`tags at ${String(width)}x${String(height)}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    test("every price of ten overlapping cards can be read before a press", async ({ page }) => {
      const hand = Array.from({ length: 10 }, (_, at) => ({
        instance: `h${String(at)}`,
        cardId: "agt-investor",
      }));
      const options = hand.map(({ instance }, at) => ({
        id: instance,
        card: instance,
        label: `Play Investor ${String(at)}, pay ${String(at + 3)}`,
        price: at + 3,
      }));
      const pending = { id: "d1", seat: 0, kind: "agent", options };
      const decisions: { decision: string; option: string }[] = [];
      await showTable(page, 4, 0, "", { hand, pending }, decisions);
      const tags = await measureTags(page, "Your hand");
      expect(tags.map(({ text }) => text)).toEqual(hand.map((_, at) => `Play · ${String(at + 3)}`));
      expect(tags.map(({ drawn }) => drawn)).toEqual(hand.map((_, at) => ["Play", String(at + 3)]));
      expect(tags.map(({ covered }) => covered)).toEqual(hand.map(() => 0));
      expect(tags.some(({ outside, type }) => outside || type < 11)).toBe(false);
      expect(tags.filter(({ shape, type }) => shape === "line" && type < 12)).toEqual([]);
      expect(tags[0].shape).toBe("line");
      // Two digits: "Play · 11".
      expect(tags[8].shape).toBe(narrow);

      // The pointer rests on the right end of the second card while the keyboard is on the first.
      const next = page.locator('[data-card="h1"]');
      await next.hover({ position: { x: 10, y: 60 } });
      await page.waitForTimeout(200);
      const beside = await next.boundingBox();
      if (beside === null) throw new Error("no second card");
      await page.mouse.move(beside.x + beside.width - 6, beside.y + 60, { steps: 4 });
      const first = page.getByRole("button", { name: "Play Investor 0, pay 3" });
      await first.focus();
      await page.keyboard.press("Shift");
      await expect
        .poll(async () => (await first.locator("[data-tag]").boundingBox())?.height)
        .toBe(20);
      // Both have risen, the focused one shows its tag on one line, and it lies on top.
      const slot = (card: string) => page.locator(`[data-instance="${card}"]`);
      const order = (card: string) =>
        slot(card).evaluate((element) => Number(getComputedStyle(element).zIndex));
      expect(await order("h0")).toBeGreaterThan(await order("h1"));
      const price = await first.locator("[data-tag] > :last-child").boundingBox();
      if (price === null) throw new Error("no price");
      const top = await page.evaluate(
        ([x, y]) =>
          document.elementFromPoint(x, y)?.closest("[data-card]")?.getAttribute("data-card"),
        [price.x + price.width / 2, price.y + price.height / 2],
      );
      expect(top).toBe("h0");
      await page.mouse.move(1, 1);
      await first.tap({ position: { x: 10, y: 30 } });
      await expect.poll(() => decisions).toEqual([{ decision: "d1", option: "h0" }]);
    });

    test("the zoom view of a hovered card shows its price, clear of the other controls", async ({
      page,
    }) => {
      const hand = [{ instance: "h0", cardId: "agt-investor" }];
      const options = [{ id: "h0", card: "h0", label: "Play Investor, pay 2", price: 2 }];
      await showTable(page, 4, 0, "", {
        hand,
        pending: { id: "d1", seat: 0, kind: "agent", options },
      });
      await page.locator('[data-card="h0"]').hover({ position: { x: 10, y: 60 } });
      const zoom = page.getByRole("dialog", { name: "Investor" });
      await expect(zoom.locator("[data-tag]")).toHaveText("Play · 2");
      const tag = await zoom.locator("[data-tag]").boundingBox();
      const help = await page.getByRole("button", { name: "Help" }).boundingBox();
      if (tag === null || help === null) throw new Error("no price or no Help");
      expect(tag.y >= help.y + help.height || tag.y + tag.height <= help.y).toBe(true);
      // The risen card and its zoom view lie above the buttons that zoom the Base.
      const zIndex = (selector: string) =>
        page.locator(selector).evaluate((element) => getComputedStyle(element).zIndex);
      expect(await zIndex('[data-instance="h0"]')).toBe("2");
      expect(await zIndex(':has(> [aria-label="Fit Base"])')).toBe("auto");
    });

    test("a picked Module leaves the price of its neighbour in view", async ({ page }) => {
      const hand = Array.from({ length: 10 }, (_, at) => ({
        instance: `h${String(at)}`,
        cardId: "mod-depot",
      }));
      const options = hand.map(({ instance }, at) => ({
        id: `${instance}:1,0,0`,
        label: `Build Depot ${String(at)}`,
        card: instance,
        ...{ x: 1, y: 0, q: 0, price: 2, orbs: [] },
      }));
      await showTable(page, 4, 0, "", {
        hand,
        pending: { id: "d6", seat: 0, kind: "build", options },
      });
      const picked = page.locator('[data-card="h3"]');
      const rest = await page.locator('[data-instance="h4"]').boundingBox();
      // By the mouse, which stays on the card.
      await picked.click({ position: { x: 10, y: 60 } });
      await expect(picked).toHaveAttribute("aria-pressed", "true");
      await expect.poll(async () => (await picked.boundingBox())?.y).toBe(rest?.y);
      const tags = await measureTags(page, "Your hand");
      expect(tags.map(({ covered }) => covered)).toEqual(hand.map(() => 0));
      expect(tags[3].text).toBe("✓ Build · 2");
      const order = await page
        .locator('[data-instance="h3"]')
        .evaluate((element) => getComputedStyle(element).zIndex);
      expect(order).toBe("auto");
    });

    test("the verb of ten cards to discard is whole", async ({ page }) => {
      const hand = Array.from({ length: 10 }, (_, at) => ({
        instance: `h${String(at)}`,
        cardId: "mod-depot",
      }));
      const options = hand.map(({ instance }) => ({
        id: instance,
        card: instance,
        label: `Discard ${instance}`,
      }));
      await showTable(page, 4, 0, "", {
        hand,
        pending: { id: "d5", seat: 0, kind: "discard", options },
      });
      const tags = await measureTags(page, "Your hand");
      for (const { drawn, covered, outside } of tags) {
        expect([drawn, covered, outside]).toEqual([["Discard"], 0, false]);
      }
      // In the narrowest hand the word is in smaller type.
      expect(tags[0].shape).toBe(narrow);
      await page.getByRole("button", { name: "Discard h0" }).focus();
      await page.keyboard.press("Shift");
      const raised = page.locator('[data-card="h0"] [data-tag]');
      await expect.poll(async () => (await raised.boundingBox())?.height).toBe(20);
    });

    for (const [kind, price, text] of [
      ["draft", { price: 3 }, "Draft · 3"],
      ["draft", { price: 0 }, "Draft · 0"],
      ["draft", {}, "Draft"],
      ["resell", {}, "Resell"],
    ] as const) {
      test(`"${text}" fits a Supply card`, async ({ page }) => {
        const options = ["s0", "s1"].map((card) => ({ id: card, card, label: card, ...price }));
        await showTable(page, 4, 0, "", { pending: { id: "d", seat: 0, kind, options } });
        const tags = await measureTags(page, "Supply");
        expect(tags).toHaveLength(2);
        for (const tag of tags) {
          expect([tag.text, tag.covered, tag.outside, tag.beside]).toEqual([text, 0, false, true]);
          // One line of a priced tag needs smaller type on the narrow cards.
          expect(tag.type).toBeGreaterThanOrEqual("price" in price ? 11 : 12);
          expect(tag.drawn).toEqual(text.split(" · "));
          // The printed name is in the upper half.
          expect(tag.low).toBe(true);
        }
      });
    }
  });
}

test("the picture table is as wide as the window at 1920x1080", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await showTable(page, 4, 0);
  const found = await measure(page);
  expect(found.opponents.left).toBeLessThanOrEqual(16);
  expect(found.log.right).toBeGreaterThanOrEqual(1904);
});

test("the plain table keeps 72rem at 1920x1080", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await showTable(page, 4, 0, "?plain=1");
  const main = await page.locator("main").boundingBox();
  expect(main?.width).toBeLessThanOrEqual(1152);
});

for (const { width, height } of WIDE) {
  test(`the Base is the largest region at ${String(width)}x${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await showTable(page, 4, 0);
    const { base, opponents, supply, log, decision, hand, you } = await measure(page);
    for (const other of [opponents, supply, log, decision, hand, you]) {
      expect(base.area).toBeGreaterThan(other.area);
    }
  });
}

test("View Bea's Base shows it and Your Base returns", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await showTable(page, 4, 0);
  const heading = page.getByRole("region", { name: "Base" }).getByRole("heading");
  await page.getByRole("button", { name: "View Bea's Base" }).click();
  await expect(heading).toHaveText("Bea's Base");
  await page.getByRole("button", { name: "Your Base", exact: true }).click();
  await expect(heading).toHaveText("Your Base");
});

for (const [width, height] of [
  [1024, 768],
  [1280, 720],
  [2560, 1440],
  [820, 1180],
]) {
  test(`the chip of another Base and the mark of who decides move nothing at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const places = (selector: string) =>
      page.locator(selector).evaluateAll((found) =>
        found.map((element) => {
          const { x, y, width: wide, height: high } = element.getBoundingClientRect();
          return [x, y, wide, high];
        }),
      );
    const names = "section[data-seat], section[data-seat] > header span";
    // Names as long as a name can be: the room is short.
    const players = NAMES.map((name, seat) =>
      player(seat, { name: `${name} Moonwalker of Tycho`.slice(0, 20), kind: "bot" }),
    );
    const cy = "Cy Moonwalker of Tyc";
    await showTable(page, 6, 0, "", { players, pending: { seat: 2, kind: "build" } });
    const rail = page.getByRole("region", { name: "Opponents" });
    await expect(rail.getByRole("group", { name: cy, description: "Deciding" })).toBeVisible();
    // The same panels with nobody marked.
    const marked = await places(names);
    await page.locator("[data-deciding]").evaluate((panel) => {
      panel.removeAttribute("data-deciding");
    });
    expect(await places(names)).toEqual(marked);

    const area = '[data-testid="base-viewport"]';
    const yours = await places(`section[aria-label="Base"] ${area}`);
    await page.getByRole("button", { name: `View ${cy}'s Base` }).click();
    const base = page.getByRole("region", { name: "Base", exact: true });
    await expect(base.getByText("Viewing")).toBeVisible();
    expect(await places(`section[aria-label="Base"] ${area}`)).toEqual(yours);
    const heading = base.getByRole("heading");
    expect(await heading.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  });
}

test("with six players the last opponent's target button sends its option at 1280x720", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const decisions: { decision: string; option: string }[] = [];
  const pending = {
    id: "d9",
    seat: 0,
    kind: "target",
    options: NAMES.slice(1).map((name, index) => ({
      id: `t${String(index + 1)}`,
      label: `Target ${name}`,
      target: index + 1,
    })),
  };
  await showTable(page, 6, 0, "", { pending }, decisions);
  await page
    .getByRole("region", { name: "Opponents" })
    .getByRole("button", { name: "Target Flo" })
    .click();
  await expect.poll(() => decisions).toEqual([{ decision: "d9", option: "t5" }]);
});

/**
 * For each player in the rail: the pairs of its counters that overlap, the Orbs drawn, the parts
 * that are cut or outside the panel, and whether the rail shows all of it.
 */
async function measureRail(
  page: Page,
  panels = 'section[aria-label="Opponents"] section[data-seat]',
) {
  return await page.evaluate((selector) => {
    return [...document.querySelectorAll(selector)].map((section) => {
      const rail = section.closest('section[aria-label="Opponents"]') ?? document.documentElement;
      const clip = rail.getBoundingClientRect();
      const { top, bottom, left, right } = section.getBoundingClientRect();
      const counters = [...section.querySelectorAll(':scope > div > [role="group"]')].map(
        (counter) => ({ name: counter.ariaLabel, box: counter.getBoundingClientRect() }),
      );
      const overlaps = counters.flatMap((one, index) =>
        counters
          .slice(index + 1)
          .filter(
            ({ box }) =>
              one.box.left < box.right &&
              box.left < one.box.right &&
              one.box.top < box.bottom &&
              box.top < one.box.bottom,
          )
          .map((other) => `${String(one.name)} and ${String(other.name)}`),
      );
      const orbs = [...section.querySelectorAll("[data-orb]")];
      const cut = [...orbs, ...section.querySelectorAll('[role="group"], [role="group"] img')]
        // The Deck back is cut on purpose: its number is not.
        .filter((part) => part.closest('[aria-label^="Cards in hand"]') === null)
        .filter((part) => {
          const box = part.getBoundingClientRect();
          const inside = box.left >= left && box.right <= right && box.bottom <= bottom;
          // The dial's ring reaches a little over its box; its number is measured below.
          const wide = part.ariaLabel?.startsWith("Credits ") !== true;
          return !inside || (wide && part.scrollWidth > part.clientWidth + 1);
        })
        .map((part) => part.ariaLabel ?? part.textContent);
      // Drawn, not only in the text: each Orb's letter and count, the hand's number, the icons.
      const drawn = (selector: string) =>
        [...section.querySelectorAll(selector)].filter((part) => {
          const { width, height } = part.getBoundingClientRect();
          return width > 4 && height > 4 && part.checkVisibility({ visibilityProperty: true });
        });
      const number = section.querySelector('[aria-label^="Cards in hand"] > * > span:last-child');
      if (number === null) throw new Error("no hand");
      const digits = document.createRange();
      digits.selectNodeContents(number);
      const hand = section.querySelector('[aria-label^="Cards in hand"]')?.getBoundingClientRect();
      const text = digits.getBoundingClientRect();
      // "Hand" stands before it or over it.
      const word = section
        .querySelector('[aria-label^="Cards in hand"] > span')
        ?.getBoundingClientRect();
      if (word === undefined || hand === undefined) throw new Error("no word");
      const wordWhole =
        word.width > 4 &&
        word.left >= hand.left - 1 &&
        word.right <= hand.right + 1 &&
        word.top >= hand.top - 1 &&
        (word.right <= text.left || word.bottom <= text.top + 1);
      const handShown =
        text.width > 4 &&
        text.left >= hand.left - 1 &&
        text.right <= hand.right + 1 &&
        wordWhole &&
        number.checkVisibility({ visibilityProperty: true });
      // The dial's number ends before the ticks of its ring, which begin at 31 of 40.
      const ring = section.querySelector("[data-credit-tick]")?.closest("svg");
      const credits = ring?.nextElementSibling?.getBoundingClientRect();
      if (ring == null || credits === undefined) throw new Error("no dial");
      const room = (ring.getBoundingClientRect().width * 62) / 80 - credits.width;
      const crowded = orbs.some(
        (orb, at) =>
          at > 0 && orbs[at - 1].getBoundingClientRect().right > orb.getBoundingClientRect().left,
      );
      const shown = top >= clip.top && bottom <= clip.bottom;
      return {
        counters: counters.length,
        orbs: drawn("[data-orb] > *")
          .map((part) => part.textContent)
          .join(" "),
        hand: handShown ? number.textContent : "not drawn",
        icons: drawn('img[alt^="Achievement "]').length,
        creditsClear: room >= 0,
        overlaps,
        cut,
        crowded,
        shown,
      };
    });
  }, panels);
}

// Credits, Colonists, Hand, Orbs and Achievements, clear of each other and on screen.
const WHOLE = {
  counters: 5,
  orbs: "R 11 B 10 Y 3 W 0",
  hand: "10",
  icons: 5,
  creditsClear: true,
  overlaps: [],
  cut: [],
  crowded: false,
  shown: true,
};
// Welfare raises the achievements target to 6: five icons are an ordinary
// count before a victory. Longevity raises the colonists to 12, so 10 is one too.
const FIVE_ICONS = {
  targets: { credits: 20, colonists: 12, achievements: 6 },
  players: NAMES.map((name, seat) =>
    player(seat, {
      name,
      kind: "bot",
      credits: 14,
      colonists: 10,
      achievements: ["atom", "dog", "rocket", "dna", "brain"],
      handSize: 10,
      base: { ...player(seat).base, orbs: { red: 11, blue: 10, yellow: 3, wild: 0 } },
    }),
  ),
};

test("with six players five achievements do not reach the hand at 1280x720", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await showTable(page, 6, 0, "", FIVE_ICONS);
  expect(await measureRail(page)).toEqual(Array.from({ length: 5 }, () => WHOLE));
});

// A watcher has no seat: all six players are in the rail, one more than a
// player sees there. The heights are 720 and the first above each denser rail.
test("a watcher of six players sees every player's counters without scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await showTable(page, 6, 0, "", { ...FIVE_ICONS, you: null, hand: [], pending: null });
  for (const height of [720, 768, 820, 851, 900, 1080, 1161, 1241, 1381]) {
    await page.setViewportSize({ width: 1280, height });
    await expect
      .poll(() => measureRail(page), { message: String(height) })
      .toEqual(Array.from({ length: 6 }, () => WHOLE));
    expect(await rangeOf(page, "Opponents"), String(height)).toBe(0);
  }
});

for (const [width, height] of [
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [2560, 1440],
  [1180, 820],
  [820, 1180],
] as const) {
  test(`the names of the Influences are links that take no height from the log at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const influencesInGame = [
      ...["Laika's Paradise", "Space Cowboy Capitalism", "Runaway Bureaucracy", "Transparency"],
      ...["Blood Moon", "Welfare", "Free Market", "Moonstone Cops"],
    ];
    await showTable(page, 6, 6, "", { ...FIVE_ICONS, influencesInGame });
    const names = page.getByRole("region", { name: "Influences in this game" }).getByRole("button");
    await expect(names).toHaveCount(8);
    // Each can be pressed where it is drawn: a click fails when something covers it.
    for (const name of await names.all()) {
      await name.click({ trial: true });
      // WCAG 2.5.8 asks this much of a target that is no part of a sentence.
      expect((await name.boundingBox())?.height).toBeGreaterThanOrEqual(24);
    }
    const heights = await page.evaluate(() => {
      const log = document.querySelector('section[aria-label="Log"]');
      const list = document.querySelector('section[aria-label="Influences in this game"] ul');
      if (log === null || list === null) throw new Error("no list or log");
      const measured = () => [list, log].map((one) => one.getBoundingClientRect().height);
      const links = measured();
      for (const item of list.children) item.textContent = String(item.textContent);
      return { links, plain: measured() };
    });
    expect(heights.links).toEqual(heights.plain);
    expect(heights.links[1]).toBeGreaterThan(100);
  });
}

/** How far a region scrolls. */
const rangeOf = (page: Page, name: string) =>
  page
    .getByRole("region", { name, exact: true })
    .evaluate((region) => region.scrollHeight - region.clientHeight);

for (const seats of [2, 3, 4, 5, 6]) {
  test(`every Orb is counted for ${String(seats)} players at every window`, async ({ page }) => {
    const players = FIVE_ICONS.players.slice(0, seats);
    const config = { seats, influences: true, kickstarter: false };
    await page.setViewportSize({ width: 1024, height: 768 });
    await showTable(page, seats, 6, "", { ...FIVE_ICONS, config, players });
    // Your panel has your Influences as well.
    const mine = 'section[aria-label="Ann (you)"]';
    for (const [width, height] of [
      [1024, 768],
      [1280, 720],
      [1366, 768],
      [1180, 820],
      // On both sides of a height at which a rail of four or five players gets denser.
      [1440, 850],
      [1440, 851],
      [1440, 900],
      [1440, 951],
      [1440, 980],
      [1440, 981],
      [1920, 1080],
      [1920, 1161],
      // The same with the larger text.
      [1920, 1311],
      [1920, 1440],
      [2560, 1310],
      [2560, 1311],
      [2560, 1440],
      [820, 1180],
    ]) {
      const size = `${String(width)}x${String(height)}`;
      await page.setViewportSize({ width, height });
      await expect
        .poll(() => measureRail(page), { message: size })
        .toEqual(Array.from({ length: seats - 1 }, () => WHOLE));
      expect(await rangeOf(page, "Opponents"), size).toBe(0);
      expect(await measureRail(page, mine), size).toEqual([{ ...WHOLE, counters: 6 }]);
    }
  });
}

for (const icons of [1, 2, 3, 4, 5]) {
  test(`your Influences with their badge fit beside ${String(icons)} achievements at the eight windows`, async ({
    page,
  }) => {
    const config = { seats: 4, influences: true, kickstarter: false };
    const players = FIVE_ICONS.players
      .slice(0, 4)
      .map((one) => ({ ...one, achievements: one.achievements.slice(0, icons) }));
    await showTable(page, 4, 6, "", { ...FIVE_ICONS, config, players });
    const panel = page.getByRole("group", { name: "Ann (you)" });
    await expect(panel.locator('[data-badge="influences"]')).toBeVisible();
    for (const [width, height, five = 1] of [
      // Five need a target of six. They took two lines before the badge too.
      [1024, 768, 2],
      [1280, 720],
      [1366, 768],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
      [1180, 820],
      [820, 1180],
    ]) {
      await page.setViewportSize({ width, height });
      const size = `${String(width)}x${String(height)}`;
      const found = await panel.evaluate((mine) => {
        const box = (selector: string) => {
          const part = mine.querySelector(selector);
          if (part === null) throw new Error(selector);
          return part.getBoundingClientRect();
        };
        const [won, held] = ['[aria-label^="Achievements "]', '[aria-label^="Influences "]'].map(
          box,
        );
        const tops = [...mine.querySelectorAll('img[alt^="Achievement "]')].map(
          (icon) => icon.getBoundingClientRect().top,
        );
        return {
          lines: new Set(tops).size,
          sameRow: won.top < held.bottom && held.top < won.bottom,
          apart: held.left - won.right >= 0,
          inside: held.right <= mine.getBoundingClientRect().right,
        };
      });
      expect(found, size).toEqual({
        lines: icons === 5 ? five : 1,
        sameRow: true,
        apart: true,
        inside: true,
      });
    }
  });
}

for (const [seats, you, width] of [
  [6, 0, 820],
  // Four opponents share one row from 768 px.
  [5, 0, 820],
  [5, 0, 768],
  [4, 0, 820],
  [3, 0, 820],
  // A watcher has every player in the rail.
  [6, null, 820],
  [5, null, 820],
] as const) {
  const rail = seats - (you === null ? 0 : 1);
  test(`${String(rail)} panels of ${String(seats)} players at ${String(width)}x1180 lie in even rows, clear of Help`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1180 });
    const players = FIVE_ICONS.players
      .slice(0, seats)
      .map((one) => ({ ...one, name: `${one.name} Moonwalker of Tycho`.slice(0, 20) }));
    const watcher = you === null ? { you, hand: [], pending: null } : {};
    await showTable(page, seats, 6, "", { ...FIVE_ICONS, players, ...watcher });
    expect(await measureRail(page)).toEqual(Array.from({ length: rail }, () => WHOLE));
    const found = await page.evaluate(() => {
      const region = document.querySelector('section[aria-label="Opponents"]');
      const help = [...document.querySelectorAll("button")].find(
        (button) => button.textContent === "Help",
      );
      if (region === null || help === undefined) throw new Error("no rail or no Help");
      const corner = help.getBoundingClientRect();
      const read = region.querySelectorAll(
        "header > span:not([data-heard]), [data-orb], [role=group] [role=group], button",
      );
      const covered = [...read].filter((part) => {
        const box = part.getBoundingClientRect();
        return (
          box.right > corner.left &&
          box.left < corner.right &&
          box.top < corner.bottom &&
          box.bottom > corner.top
        );
      });
      const tops = [...region.children].map((panel) => panel.getBoundingClientRect().top);
      return {
        height: region.getBoundingClientRect().height,
        rows: [...new Set(tops)].map((top) => tops.filter((one) => one === top).length),
        covered: covered.map((part) => part.textContent),
      };
    });
    expect(found.covered).toEqual([]);
    expect(found.height).toBeLessThanOrEqual(360);
    expect(found.rows).toEqual(rail > 4 ? [3, rail - 3] : [rail]);
  });
}

// Only four panels in one row are too narrow for the Deck back beside "Hand" and the number.
for (const [width, seats, backs] of [
  [768, 2, 2],
  [768, 5, 1],
  [819, 2, 2],
  [819, 5, 1],
] as const) {
  test(`"Hand" and its number are whole in the panels of ${String(seats)} players at ${String(width)}x1180`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1180 });
    const players = FIVE_ICONS.players.slice(0, seats);
    await showTable(page, seats, 6, "", { ...FIVE_ICONS, players });
    const panels = "section[data-seat]";
    expect(await measureRail(page, panels)).toEqual(Array.from({ length: seats }, () => WHOLE));
    const drawn = page.locator(`${panels} [aria-label^="Cards in hand"] img`);
    await expect(drawn.filter({ visible: true })).toHaveCount(backs);
  });
}

test("the counters can be read: text at 4.5 to 1 and lines and discs at 3 to 1", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const players = FIVE_ICONS.players.map((one, seat) => ({
    ...one,
    kind: seat === 0 ? ("human" as const) : one.kind,
    connected: seat !== 2,
  }));
  await showTable(page, 6, 0, "", { ...FIVE_ICONS, players });
  const found = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    if (pen === null) throw new Error("no canvas");
    // The colours are painted one over the other, as the browser does. The lowest is the picture
    // behind the table at its lightest: white under the 78% veil.
    const paint = (colours: readonly string[]) => {
      for (const colour of ["#fff", "rgb(16 21 51 / 78%)", ...colours]) {
        pen.fillStyle = colour;
        pen.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = [...pen.getImageData(0, 0, 1, 1).data].map((part) => {
        const share = part / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (one: number, other: number) =>
      (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);
    const under = (element: Element | null): string[] => {
      const list: string[] = [];
      for (let at = element; at !== null && at.matches("section *, section"); at = at.parentElement)
        if (at.parentElement?.closest("section") != null || at.matches("[data-seat]"))
          list.unshift(getComputedStyle(at).backgroundColor);
      return list;
    };
    const texts: [string, number][] = [];
    const marks: [string, number][] = [];
    for (const section of document.querySelectorAll("section[data-seat]")) {
      for (const node of section.querySelectorAll("span, b, text")) {
        const own = [...node.childNodes].some(({ nodeType }) => nodeType === Node.TEXT_NODE);
        // The number of the hand lies on the picture of a Deck back.
        if (!own || node.closest('[data-heard], [aria-label^="Cards in hand"]') !== null) continue;
        const style = getComputedStyle(node);
        const ink = node instanceof SVGElement ? style.fill : style.color;
        const ground = under(node);
        texts.push([
          node.textContent ?? "",
          Number(style.opacity) * ratio(paint([...ground, ink]), paint(ground)),
        ]);
      }
      const panel = under(section);
      for (const disc of section.querySelectorAll("[data-orb] > b"))
        marks.push([
          disc.textContent ?? "",
          ratio(paint([...panel, getComputedStyle(disc).backgroundColor]), paint(panel)),
        ]);
      for (const line of section.querySelectorAll('[aria-label^="Col"], [aria-label^="Ach"]'))
        marks.push([
          line.ariaLabel ?? "",
          ratio(paint([...panel, getComputedStyle(line).borderBottomColor]), paint(panel)),
        ]);
    }
    return { texts, marks };
  });
  expect(found.texts.map(([text]) => text)).toEqual(
    expect.arrayContaining([
      "Ann",
      "human",
      "non-human",
      "● away",
      "14",
      "10/12",
      "R",
      "11",
      "5/6",
    ]),
  );
  expect(found.texts.filter(([, contrast]) => contrast < 4.5)).toEqual([]);
  expect(found.marks).toHaveLength(6 * 6);
  expect(found.marks.filter(([, contrast]) => contrast < 3)).toEqual([]);
});

for (const [width, height, seats] of [
  // The smallest badges: a watcher of six in a low window.
  [1280, 720, 6],
  [1280, 720, 4],
  [820, 1180, 6],
  [1440, 900, 2],
] as const) {
  test(`the badges can be seen with ${String(seats)} panels at ${String(width)}x${String(height)}`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width, height });
    const players = FIVE_ICONS.players.slice(0, seats);
    await showTable(page, seats, 0, "", {
      ...FIVE_ICONS,
      players,
      ...{ you: null, hand: [], pending: null },
    });
    const reader = await context.newPage();
    for (const name of ["Colonists", "Achievements"]) {
      const badge = page.locator(`section[data-seat="1"] [aria-label^="${name}"] > img`);
      const shot = `data:image/png;base64,${(await badge.screenshot()).toString("base64")}`;
      const share = await reader.evaluate(async (source) => {
        const image = new Image();
        image.src = source;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const pen = canvas.getContext("2d");
        if (pen === null) throw new Error("no canvas");
        pen.drawImage(image, 0, 0);
        const { data } = pen.getImageData(0, 0, image.width, image.height);
        const light = Array.from({ length: data.length / 4 }, (_, at) => {
          const [r, g, b] = [...data.slice(at * 4, at * 4 + 3)].map((part) => {
            const one = part / 255;
            return one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        });
        // The first pixel is the panel: the shield does not reach the corner.
        return light.filter((one) => (one + 0.05) / (light[0] + 0.05) >= 3).length / light.length;
      }, shot);
      // The outline of the shield alone is about a sixth of the box.
      expect(share, `${name}: ${share.toFixed(3)}`).toBeGreaterThan(0.16);
    }
  });
}

/** The cards of the Base that are not wholly in what shows of the board. */
const cutCards = (page: Page) =>
  page.getByRole("region", { name: "Base", exact: true }).evaluate((base) => {
    const board = base.parentElement?.getBoundingClientRect();
    const area = base.querySelector('[data-testid="base-viewport"]')?.getBoundingClientRect();
    if (board === undefined || area === undefined) throw new Error("no board");
    const cards = [...base.querySelectorAll('[data-testid="base-card"]')];
    const cut = cards.filter((card) => {
      const { top, bottom, left, right } = card.getBoundingClientRect();
      return (
        top < Math.max(board.top, area.top) - 1 ||
        bottom > Math.min(board.bottom, area.bottom) + 1 ||
        left < Math.max(board.left, area.left) - 1 ||
        right > Math.min(board.right, area.right) + 1
      );
    });
    return { cards: cards.length > 5, cut: cut.length };
  });

for (const [names, rename] of [
  ["short names", (name: string) => name],
  ["long names", (name: string) => `${name} Moonwalker of Tycho`.slice(0, 20)],
  ["one name", (_: string, seat: number) => (seat === 1 || seat === 2 ? "Bot 3" : NAMES[seat])],
] as const) {
  for (const [kind, ask] of [
    ["target", target],
    ["Flip", (game: Moment) => flip(game, 1)],
  ] as const) {
    // Nine is what a turn deals six players: they lie in one row with the piles.
    for (const cards of [5, 9]) {
      test(`a ${kind} on six panels with ${names} cuts no card of the Base over ${String(cards)} in Supply at 820x1180`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: 820, height: 1180 });
        const { view: asked } = ask(await six());
        const players = asked.players.map((one, seat) => ({
          ...one,
          name: rename(one.name, seat),
        }));
        const supply = Array.from({ length: cards }, (_, at) => ({
          instance: `s${String(at)}`,
          cardId: "mod-depot",
        }));
        await showTable(page, 6, 6, "", { ...asked, players, supply });
        await expect.poll(() => cutCards(page)).toEqual({ cards: true, cut: 0 });
        const card = await page.getByTestId("base-card").first().boundingBox();
        expect(card?.width).toBeGreaterThanOrEqual(52);
      });
    }
  }
}

const CASES = [
  { width: 1280, seats: 3, events: 0 },
  { width: 1280, seats: 3, events: 200 },
  { width: 1024, seats: 6, events: 0 },
  { width: 1024, seats: 6, events: 200 },
];

for (const { width, seats, events } of CASES) {
  test(`the table fits ${String(width)}x720 with ${String(seats)} seats and ${String(events)} log events`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 });
    await showTable(page, seats, events);

    const metrics = await page.evaluate(() => {
      const box = (selector: string) => {
        const element = document.querySelector(selector);
        if (element === null) throw new Error(`no ${selector}`);
        const { top, bottom, left, right } = element.getBoundingClientRect();
        return { top, bottom, left, right };
      };
      const log = document.querySelector('section[aria-label="Log"]');
      return {
        page: document.documentElement.scrollHeight,
        wide: document.documentElement.scrollWidth,
        opponents: box('section[aria-label="Opponents"]'),
        decision: box('section[aria-label="Your decision"]'),
        mine: box('section[aria-label="Ann (you)"]'),
        log: box('section[aria-label="Log"]'),
        logScrolls: log === null ? false : log.scrollHeight > log.clientHeight,
      };
    });

    // Nothing is below the window: the page itself does not scroll.
    expect(metrics.page).toBeLessThanOrEqual(720);
    expect(metrics.wide).toBeLessThanOrEqual(width);
    // Public counters, the decision and your own counters are all on screen.
    expect(metrics.opponents.top).toBeGreaterThanOrEqual(0);
    expect(metrics.opponents.bottom).toBeLessThanOrEqual(720);
    expect(metrics.decision.bottom).toBeLessThanOrEqual(720);
    expect(metrics.mine.bottom).toBeLessThanOrEqual(720);
    expect(metrics.mine.right).toBeLessThanOrEqual(width);
    expect(metrics.log.bottom).toBeLessThanOrEqual(720);
    // A long log scrolls inside its column.
    if (events > 0) expect(metrics.logScrolls).toBe(true);

    // Every opponent's counters are visible without scrolling.
    for (const name of NAMES.slice(1, seats)) {
      await expect(page.getByRole("group", { name, exact: true })).toBeInViewport();
    }
    // The decision can be answered where it is.
    await expect(page.getByRole("button", { name: "Do not Build", exact: true })).toBeInViewport();
  });
}

for (const { width, seats } of CASES.filter(({ events }) => events === 0)) {
  test(`Leave game and Help cover no table region and not each other at ${String(width)}x720 with ${String(seats)} seats`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 });
    await showTable(page, seats, 0);
    await expect(page.getByRole("button", { name: "Leave game", exact: true })).toBeVisible();

    const found = await page.evaluate(() => {
      const one = (selector: string, text?: string) => {
        const element = [...document.querySelectorAll(selector)].find(
          (candidate) => text === undefined || candidate.textContent === text,
        );
        if (element === undefined) throw new Error(`no ${selector} ${text ?? ""}`);
        return element;
      };
      // What is drawn of an element: its box, cut by every ancestor that clips.
      const drawn = (element: Element) => {
        let { top, bottom, left, right } = element.getBoundingClientRect();
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          if (getComputedStyle(parent).overflow === "visible") continue;
          const clip = parent.getBoundingClientRect();
          top = Math.max(top, clip.top);
          bottom = Math.min(bottom, clip.bottom);
          left = Math.max(left, clip.left);
          right = Math.min(right, clip.right);
        }
        return { top, bottom, left, right };
      };
      const buttons = [one("button", "Leave game"), one("button", "Help")];
      const regions = ["Opponents", "Supply", "Base", "Log", "Your decision", "Your hand"];
      return buttons.map((button) => {
        const { top, bottom, left, right } = button.getBoundingClientRect();
        const others = [
          ...buttons.filter((other) => other !== button),
          ...document.querySelectorAll("footer a"),
          ...[...regions, "Ann (you)"].map((name) => one(`section[aria-label="${name}"]`)),
        ];
        const overlapped = others.filter((element) => {
          const box = drawn(element);
          return box.left < right && left < box.right && box.top < bottom && top < box.bottom;
        });
        return {
          name: button.textContent,
          box: { top, bottom, left, right },
          overlapped: overlapped.map((element) => element.ariaLabel ?? element.textContent),
          onTop: document.elementFromPoint((left + right) / 2, (top + bottom) / 2) === button,
          page: document.documentElement.scrollHeight,
        };
      });
    });

    for (const button of found) {
      expect(button.overlapped, `${button.name} overlaps`).toEqual([]);
      expect(button.onTop, `${button.name} is on top`).toBe(true);
      expect(Math.min(button.box.top, button.box.left)).toBeGreaterThanOrEqual(0);
      expect(button.box.right).toBeLessThanOrEqual(width);
      expect(Math.max(button.box.bottom, button.page)).toBeLessThanOrEqual(720);
    }
  });
}

// D2 groups the Main Action boxes by card; the bar must not take the board's room.
for (const [width, height] of [
  [1024, 720],
  [1024, 768],
  [1280, 720],
]) {
  test(`a D2 decision leaves the Base board usable at ${String(width)}x${String(height)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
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
    await showTable(page, 3, 0, "", {
      players: Array.from({ length: 3 }, (_, seat) =>
        player(seat, { name: NAMES[seat], handSize: 3, ...(seat === 0 ? { base } : {}) }),
      ),
      pending: {
        id: "d2",
        seat: 0,
        kind: "main_action",
        options: [
          { id: "station-0:0", label: "Terran Outpost: Draft", card: "station-0", box: 0 },
          { id: "station-0:1", label: "Terran Outpost: Build", card: "station-0", box: 1 },
          {
            id: "station-0:2",
            label: "Terran Outpost: Resell x2, Draw",
            card: "station-0",
            box: 2,
          },
          { id: "m-fr:0", label: "Fusion Reactor: Build, Draw, Discard", card: "m-fr", box: 0 },
        ],
      },
    });
    await expect(
      page.getByRole("button", { name: "Fusion Reactor: Build, Draw, Discard" }),
    ).toBeInViewport();
    // Every box is whole in the bar, which does not scroll.
    const region = page.getByRole("region", { name: "Your decision" });
    expect(await region.evaluate((bar) => bar.scrollHeight - bar.clientHeight)).toBe(0);
    const buttons = await region.getByRole("button").all();
    expect(buttons).toHaveLength(4);
    for (const button of buttons) await expect(button).toBeInViewport({ ratio: 1 });

    const board = await page.evaluate(() => {
      const element = document.querySelector('section[aria-label="Base"] [data-scale]');
      if (element === null) throw new Error("no Base");
      return { height: element.clientHeight, page: document.documentElement.scrollHeight };
    });
    // The board keeps the viewport the generic one-row bar leaves it (91px here),
    // not the 3px strip the vertical box list left; the page still fits.
    expect(board.height).toBeGreaterThanOrEqual(90);
    expect(board.page).toBeLessThanOrEqual(height);
  });
}

// The sentence wraps beside the one button of the bar: two lines are as high as the button, so the
// bar keeps its ordinary height and the Base stands still (decision-bar.spec.ts).
for (const { width, height, bar } of [
  // The two rows of a Build need 72 px here, and every decision has that height.
  { width: 1024, height: 720, bar: 72 },
  { width: 1024, height: 768, bar: 72 },
  { width: 1180, height: 820, bar: 72 },
  { width: 1280, height: 720, bar: 48 },
]) {
  for (const [kind, card] of [
    ["agent", "h0"],
    ["draft", "s0"],
    ["discard", "h0"],
    ["resell", "s0"],
  ]) {
    test(`${kind} with a button to go on is one row at ${String(width)}x${String(height)}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await showTable(page, 4, 0, "", {
        pending: {
          id: "d1",
          seat: 0,
          kind,
          options: [
            { id: card, label: "Depot, pay 1", card },
            { id: "go_on", label: "Go on to the Main Action" },
          ],
        },
      });
      const region = page.getByRole("region", { name: "Your decision" });
      const button = region.getByRole("button", { name: "Go on to the Main Action" });
      const [whole, sentence, control] = await Promise.all(
        [region, region.locator("p"), button].map((part) => part.boundingBox()),
      );
      if (whole === null || sentence === null || control === null) throw new Error("no bar");
      expect(whole.height).toBe(bar);
      expect(control.x).toBeGreaterThanOrEqual(sentence.x + sentence.width);
      expect(control.x + control.width).toBeLessThanOrEqual(whole.x + whole.width);
      expect(sentence.y).toBeGreaterThanOrEqual(whole.y);
      expect(sentence.y + sentence.height).toBeLessThanOrEqual(whole.y + whole.height);
    });
  }
}

test("the plain table scrolls like a page to reach its decision", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await showTable(page, 3, 0, "?plain=1");
  const decision = page.getByRole("button", { name: "Do not Build", exact: true });
  await expect(decision).toBeVisible();

  // Ordinary user scrolling, not a programmatic scroll a click would do.
  await page.mouse.move(640, 360);
  await page.mouse.wheel(0, 1200);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(decision).toBeInViewport();
});

test("wheel zoom keeps the Base in place without a console error", async ({ page }) => {
  // The board of the stacked table can scroll: the zoom must not move it. In a smaller window the
  // wheel scrolls the page (desk-zoom.spec.ts).
  await page.setViewportSize({ width: 1000, height: 900 });
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await showTable(page, 3, 0);
  const area = page.getByRole("region", { name: "Base" }).getByTestId("base-viewport");
  await area.scrollIntoViewIfNeeded();
  const board = page.locator('[aria-label="Base"]').locator("..");
  const beforeScroll = await board.evaluate((element) => element.scrollTop);
  const beforeScale = Number(await area.getAttribute("data-scale"));
  const box = await area.boundingBox();
  if (box === null) throw new Error("Base viewport has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -120);
  await expect
    .poll(async () => Number(await area.getAttribute("data-scale")))
    .toBeGreaterThan(beforeScale);
  expect(await board.evaluate((element) => element.scrollTop)).toBe(beforeScroll);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(errors).toEqual([]);
});
