import type { Locator, Page } from "@playwright/test";
import type { GameView, LobbyGame } from "../src/protocol/messages.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import {
  LONGEST_NAME as LONGEST,
  type Box,
  boxOf,
  controlsTooSmallToPress,
  partsOutOfReach,
  setSafeArea,
  showLobby,
  showPane,
  showTable,
  sidewaysScroll,
  tableView,
  update,
  withLongestNames,
} from "./mobile/table.ts";

// Row M10 of docs/working/mobile/plan.md: the dialogs and the screens outside the table.

const openGame: LobbyGame = {
  id: "g1",
  creator: "Bea of Tranquillity",
  seats: 4,
  bots: 1,
  humans: ["Bea of Tranquillity"],
  humansWanted: 3,
  options: { influences: true, kickstarter: true, botBrain: "builtin" },
};

const longGame: LobbyGame = { ...openGame, creator: LONGEST, humans: [LONGEST] };

const cards = (prefix: string, count: number, cardId = "mod-depot") =>
  Array.from({ length: count }, (_, i) => ({ instance: `${prefix}${String(i)}`, cardId }));

const table = (overrides: Partial<GameView> = {}) =>
  tableView(6, { discard: cards("d", 24), discardCount: 24, ...overrides });

const asks = (kind: string, labels: readonly string[], card?: string): GameView["pending"] => ({
  id: kind,
  seat: 0,
  kind,
  options: labels.map((label, i) => ({ id: String(i), label, ...(card ? { card } : {}) })),
});

const choices = {
  "Choose one: Depot": {
    pending: asks(
      "choose_one",
      ["Depot: Take 2 colonists", "Depot: Draw 2 cards, then Discard 1 card from your hand"],
      "h0",
    ),
  },
  "Defend against Agent: Spybot.py": {
    pending: asks("defence", ["Quarantine: ignore the Agent", "Blackout: ignore the Agent", "No"]),
    play: [{ instance: "p0", cardId: "agt-spybot-py" }],
  },
  "Order immediate effects": {
    pending: asks(
      "order",
      ["Depot", "Fusion Reactor", "Asteroid Grinder", "Inflatable Habitat", "Bacon Printer"].map(
        (name) => `Resolve ${name} next`,
      ),
    ),
  },
} satisfies Record<string, Partial<GameView>>;

/** What of the top dialog is outside the window without its unsafe edges, or scrolled out of view. */
async function cutParts(page: Page, unsafe: Box): Promise<string[]> {
  return await page.evaluate((edges) => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    if (dialog === undefined) return ["no dialog is open"];
    const safe = {
      left: edges.left,
      top: edges.top,
      right: window.innerWidth - edges.right,
      bottom: window.innerHeight - edges.bottom,
    };
    const parts = [dialog, ...dialog.querySelectorAll("button:not([data-zoom-card])")];
    return parts.flatMap((part) => {
      const box = part.getBoundingClientRect();
      const clips = [safe];
      // The dialog is fixed, so only what lies in it can cut a part of it.
      for (let at = part.parentElement; at && dialog.contains(at); at = at.parentElement) {
        if (getComputedStyle(at).overflow !== "visible") clips.push(at.getBoundingClientRect());
      }
      const whole = clips.every(
        (clip) =>
          box.left >= clip.left - 0.5 &&
          box.top >= clip.top - 0.5 &&
          box.right <= clip.right + 0.5 &&
          box.bottom <= clip.bottom + 0.5,
      );
      return whole ? [] : [part === dialog ? "the dialog" : part.textContent];
    });
  }, unsafe);
}

for (const device of DEVICES) {
  test.describe(device.name, () => {
    test.use(device.options);
    const touch = device.options.hasTouch;

    test("the screens before the table fit, and a finger can press and type", async ({ page }) => {
      const faults = async () => ({
        sideways: await sidewaysScroll(page),
        small: touch ? await controlsTooSmallToPress(page) : [],
        // Safari zooms the page into a field with smaller text.
        zoomed: await page
          .locator("input, select")
          .evaluateAll(
            (fields) =>
              fields.filter((field) => Number.parseFloat(getComputedStyle(field).fontSize) < 16)
                .length,
          ),
      });
      const none = { sideways: [], small: [], zoomed: 0 };

      await page.goto("./");
      await expect(page.getByRole("textbox", { name: "Name" })).toBeVisible();
      expect(await faults(), "name").toEqual(none);

      const { socket } = await showLobby(page, { jev: true, games: [openGame] });
      await expect(page.getByRole("button", { name: "Join" })).toBeVisible();
      await expect(page.getByRole("combobox", { name: "Non-human brain" })).toBeVisible();
      expect(await faults(), "lobby").toEqual(none);

      const show = (...games: LobbyGame[]) => {
        socket.send(JSON.stringify({ type: "lobby.state", games }));
      };
      show(longGame);
      await expect(page.getByText(LONGEST)).toBeVisible();
      expect(await faults(), "lobby, the longest name").toEqual(none);
      expect(await partsOutOfReach(page.getByRole("button", { name: "Join" }), 3)).toEqual([]);

      show({ ...longGame, humans: [...longGame.humans, "Ann"] });
      await expect(page.getByRole("heading", { name: "Waiting for players" })).toBeVisible();
      expect(await faults(), "waiting").toEqual(none);
    });

    test("each dialog lies in the window, scrolls inside and keeps its buttons in view", async ({
      page,
    }) => {
      const unsafe = !touch
        ? { left: 0, top: 0, right: 0, bottom: 0 }
        : device.class === "short"
          ? { left: 47, top: 0, right: 47, bottom: 21 }
          : { left: 0, top: 47, right: 0, bottom: 34 };
      const { socket } = await showTable(page, table());
      if (touch) await setSafeArea(page, unsafe);

      // A mouse left on a card would open its zoom view over the dialog.
      const press = async (button: Locator) => {
        if (touch) return await button.tap();
        await button.click();
        await page.mouse.move(0, 0);
      };
      const dialog = page.getByRole("dialog").last();
      const expectToFit = async (name: string, last?: string) => {
        await expect(dialog).toHaveAccessibleName(name);
        expect(await cutParts(page, unsafe), name).toEqual([]);
        if (touch) expect(await controlsTooSmallToPress(page, '[role="dialog"]')).toEqual([]);
        if (last === undefined) return;
        const end = dialog.locator(last).last();
        await end.scrollIntoViewIfNeeded();
        await expect(end).toBeInViewport({ ratio: 0.9 });
        expect(await cutParts(page, unsafe), `${name}, scrolled to its end`).toEqual([]);
      };

      await showPane(page, "Supply");
      // Not a tap: that shows the top card first.
      await page.getByRole("button", { name: "View Discard pile" }).dispatchEvent("click");
      await expectToFit("Discard pile", "[data-zoom-card]");
      await press(dialog.getByRole("button", { name: "Close" }));

      await showPane(page, "Menu");
      await press(page.getByRole("button", { name: "Help", exact: true }));
      await expectToFit("Rulebook help", "li");
      await press(dialog.getByRole("button", { name: "Close" }));

      await press(page.getByRole("button", { name: "Leave game", exact: true }));
      await expectToFit("Leave game?");
      await press(dialog.getByRole("button", { name: "Stay" }));

      let seq = 1;
      const send = (state: Partial<GameView>, events?: object[]) => {
        seq += 1;
        update(socket, seq, table(state), events);
      };
      for (const [name, asked] of Object.entries(choices)) {
        send(asked);
        await expectToFit(name);
      }

      const seen = {
        type: "hand_seen",
        looker: 0,
        opponent: 1,
        cards: cards("o", 12),
        text: "Ann looked at Bea's hand.",
      };
      send({ pending: null }, [seen]);
      await expectToFit("Bea's hand", "[data-zoom-card]");
      await press(dialog.getByRole("button", { name: "Close" }));

      const revealed = {
        type: "influences_revealed",
        seat: 5,
        cards: cards("i", 4, "inf-quarantine"),
        text: "Flo revealed 4 Influences.",
      };
      const result = { reason: "victory", winners: [5], scores: [0, 0, 0, 0, 0, 1] } as const;
      send({ pending: null, result }, [revealed]);
      await expectToFit("Game result", "p");
    });

    test("the longest names fit on the table, its dialogs and the result", async ({ page }) => {
      const long = (overrides: Partial<GameView>) => withLongestNames(table(overrides));
      const text = `${LONGEST} drafted Depot.`;
      const drafted = { type: "card_drafted", seat: 1, card: cards("l", 1)[0], text };
      const { socket } = await showTable(page, table());
      update(socket, 2, long({ pending: { seat: 1, kind: "agent" } as GameView["pending"] }), [
        drafted,
      ]);
      await showPane(page, "Players");
      const look = page.getByRole("button", { name: `View ${LONGEST}'s Base` }).first();
      await look.dispatchEvent("click");
      await expect(page.getByRole("heading", { name: `${LONGEST}'s Base` })).toBeVisible();
      for (const pane of ["Base", "Players", "Log"]) {
        await showPane(page, pane);
        expect(await sidewaysScroll(page), pane).toEqual([]);
      }

      const seen = { type: "hand_seen", looker: 0, opponent: 1, cards: cards("o", 2), text };
      update(socket, 3, long({ pending: null }), [seen]);
      const hand = page.getByRole("dialog", { name: `${LONGEST}'s hand` });
      await expect(hand).toBeVisible();
      expect(await sidewaysScroll(page), "a seen hand").toEqual([]);
      await hand.getByRole("button", { name: "Close" }).click();

      const winners = [1, 2, 3, 4, 5];
      const result = { reason: "victory", winners, scores: [0, 1, 1, 1, 1, 1] } as const;
      update(socket, 4, long({ pending: null, result }));
      const won = `${Array(4).fill(LONGEST).join(", ")} and ${LONGEST} share the victory`;
      await expect(page.getByRole("heading", { name: won })).toBeAttached();
      expect(await sidewaysScroll(page), "the result").toEqual([]);
      const scores = page.getByRole("region", { name: "Result" }).getByText(/^score \d$/);
      await expect(scores).toHaveCount(6);
      const { room, below, edge } = await scores.first().evaluate((score) => {
        let part = score.parentElement ?? document.body;
        while (part.parentElement && getComputedStyle(part).overflowY !== "auto")
          part = part.parentElement;
        const { clientHeight: room, scrollHeight } = part;
        return { room, below: scrollHeight - room, edge: getComputedStyle(part).maskImage };
      });
      expect(room, "the room of the scores").toBeGreaterThanOrEqual(120);
      // The headline can fill the room: then nothing else says that the scores lie under it.
      if (device.class !== "wide" && below > 0) expect(edge, "the cut edge").toContain("gradient");
      for (const score of await scores.all()) {
        await score.scrollIntoViewIfNeeded();
        await expect(score).toBeInViewport({ ratio: 1 });
        expect(await partsOutOfReach(score), "a score").toEqual([]);
      }
      for (const name of ["Explore the table", "Back to lobby"]) {
        expect(await partsOutOfReach(page.getByRole("button", { name }), 3), name).toEqual([]);
      }
    });

    if (!touch) return;

    test("a finger anywhere on a card name in the log opens that card", async ({ page }) => {
      const { socket } = await showTable(page, table());
      const drafted = (cardId: string, name: string) => ({
        type: "card_drafted",
        seat: 1,
        card: { instance: cardId, cardId },
        text: `Bea drafted ${name}.`,
      });
      // Long enough to wrap on a phone: names above each other in one line.
      const influences = {
        "inf-quarantine": "Quarantine",
        "inf-lunar-alliance": "Lunar Alliance",
        "inf-entropic-cascade": "Entropic Cascade",
        "inf-terran-embargo": "Terran Embargo",
      };
      const revealed = {
        type: "influences_revealed",
        seat: 1,
        cards: Object.keys(influences).map((cardId) => ({ instance: cardId, cardId })),
        text: `Bea revealed ${Object.values(influences).join(", ")}.`,
      };
      const depot = drafted("mod-depot", "Depot");
      const reactor = drafted("mod-fusion-reactor", "Fusion Reactor");
      update(socket, 2, table(), [revealed, depot, reactor, depot]);
      await showPane(page, "Log");

      const links = page.getByRole("region", { name: "Log" }).getByRole("button");
      const sent = [...Object.values(influences), "Depot", "Fusion Reactor", "Depot"];
      await expect.poll(async () => (await links.allTextContents()).slice(-7)).toEqual(sent);
      for (const link of (await links.all()).slice(-7)) {
        await link.scrollIntoViewIfNeeded();
        expect(await partsOutOfReach(link), (await link.textContent()) ?? "").toEqual([]);
      }

      await links.nth(-3).scrollIntoViewIfNeeded();
      const first = await boxOf(links.nth(-3));
      await page.touchscreen.tap(first.left + 10, first.bottom - 4);
      await expect(page.getByRole("dialog", { name: "Depot" })).toBeVisible();
    });

    if (device.class !== "compact" && device.class !== "short") return;

    test("Back to lobby is in view on every pane once the result is closed", async ({ page }) => {
      const result = { reason: "victory", winners: [1], scores: [0, 1, 0, 0, 0, 0] } as const;
      const { sent, socket } = await showTable(page, table());
      const back = page
        .getByRole("region", { name: "Decision", exact: true })
        .getByRole("button", { name: "Back to lobby" });
      await expect(back).toHaveCount(0);
      update(socket, 2, table({ pending: null, result }));
      await page.getByRole("button", { name: "Explore the table" }).tap();

      for (const pane of ["Base", "Supply", "Players", "Log", "Menu"]) {
        await showPane(page, pane);
        await expect(back, pane).toBeInViewport({ ratio: 1 });
      }
      expect(await controlsTooSmallToPress(page, '[aria-label="Decision"]')).toEqual([]);
      await showPane(page, "Base");
      await back.tap();
      await expect.poll(() => sent.at(-1)?.type).toBe("game.leave");
    });
  });
}
