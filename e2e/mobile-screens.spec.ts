import type { Locator, Page } from "@playwright/test";
import type { GameView, LobbyGame } from "../src/protocol/messages.ts";
import { expect, test } from "./fixtures.ts";
import { DEVICES } from "./mobile/devices.ts";
import {
  type Box,
  controlsTooSmallToPress,
  setSafeArea,
  showLobby,
  showPane,
  showTable,
  tableView,
  update,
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

async function sidewaysScroll(page: Page): Promise<number> {
  return await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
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
      const none = { sideways: 0, small: [], zoomed: 0 };

      await page.goto("./");
      await expect(page.getByRole("textbox", { name: "Name" })).toBeVisible();
      expect(await faults(), "name").toEqual(none);

      const { socket } = await showLobby(page, { jev: true, games: [openGame] });
      await expect(page.getByRole("button", { name: "Join" })).toBeVisible();
      await expect(page.getByRole("combobox", { name: "Non-human brain" })).toBeVisible();
      expect(await faults(), "lobby").toEqual(none);

      const joined = { ...openGame, humans: [...openGame.humans, "Ann"] };
      socket.send(JSON.stringify({ type: "lobby.state", games: [joined] }));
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
      expect(await sidewaysScroll(page)).toBe(0);
    });
  });
}
