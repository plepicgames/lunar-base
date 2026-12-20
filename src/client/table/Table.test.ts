import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { App } from "../App.tsx";
import type { GameState } from "../connection.ts";
import { Shell } from "../Shell.tsx";
import { FakeWebSocket } from "../testing/fake-socket.ts";
import { buildPending, player, view } from "../testing/view-fixture.ts";
import { PlayerChip } from "./Counters.tsx";
import { Table } from "./Table.tsx";

type View = ReturnType<typeof view>;

const token = "0123456789abcdef0123456789abcdef";

let restore: () => void;
beforeEach(() => {
  restore = FakeWebSocket.install();
});
afterEach(() => {
  cleanup();
  restore();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

/** Ann (you, seat 0), Bea and Cy. */
function threeSeats(overrides: Partial<View> = {}): View {
  return view({
    players: [
      player(0),
      player(1, { credits: 7, colonists: 4, achievements: ["atom", "dog"], handSize: 5 }),
      player(2, { name: "Cy", kind: "bot", credits: 12, colonists: 9, handSize: 1 }),
    ],
    config: { seats: 3, influences: false, kickstarter: false },
    ...overrides,
  });
}

function mount(gameView: View, log: readonly string[] = []) {
  const onDecide = vi.fn();
  const onLeave = vi.fn();
  const game: GameState = { game: "g1", seq: 1, view: gameView, events: [], log };
  const result = render(createElement(Table, { game, onDecide, onLeave }));
  return { onDecide, onLeave, result };
}

function opponent(name: string): HTMLElement {
  const strip = screen.getByRole("region", { name: "Opponents" });
  return within(strip).getByRole("group", { name });
}

describe("Opponents strip", () => {
  test("Credit dial announces its value and target and follows the next view", () => {
    const { result } = mount(threeSeats());
    const before = within(opponent("Bea")).getByRole("group", { name: "Credits 7 of 20" });
    expect(within(before).getByText("7")).toBeTruthy();
    expect(within(before).getByText("20", { selector: "span" })).toBeTruthy();
    expect(before.querySelector("svg")).toBeTruthy();
    expect(before.querySelectorAll("[data-credit-tick]")).toHaveLength(21);
    expect(before.querySelector('[data-credit-tick="7"]')?.getAttribute("data-current")).toBe(
      "true",
    );
    const markerBefore = before.querySelector("svg g")?.getAttribute("style");

    const game: GameState = {
      game: "g1",
      seq: 2,
      view: threeSeats({
        targets: { credits: 27, colonists: 10, achievements: 5 },
        players: [player(0), player(1, { credits: 12 }), player(2, { name: "Cy" })],
      }),
      events: [],
      log: [],
    };
    result.rerender(createElement(Table, { game, onDecide: vi.fn(), onLeave: vi.fn() }));
    const after = within(opponent("Bea")).getByRole("group", {
      name: "Credits 12 of 27",
    });
    expect(within(after).getByText("12")).toBeTruthy();
    expect(within(after).getByText("27", { selector: "span" })).toBeTruthy();
    expect(after.querySelector("svg g")?.getAttribute("style")).not.toBe(markerBefore);
    expect(after.querySelectorAll("[data-credit-tick]")).toHaveLength(28);
    expect(after.querySelector('[data-credit-tick="12"]')?.getAttribute("data-current")).toBe(
      "true",
    );
  });

  test("each opponent shows Credits, colonists and achievements against the targets and the hand size", () => {
    mount(threeSeats());
    const strip = screen.getByRole("region", { name: "Opponents" });
    expect(within(strip).queryByRole("group", { name: "Ann" })).toBeNull();

    const bea = opponent("Bea");
    expect(within(bea).getByLabelText("Credits 7 of 20").textContent).toContain("7/20");
    expect(within(bea).getByLabelText("Colonists 4 of 10").textContent).toContain("4/10");
    expect(within(bea).getByLabelText("Achievements 2 of 5").textContent).toContain("2/5");
    expect(within(bea).getByLabelText("Hand 5 cards").textContent).toContain("5");
    expect(within(bea).getByRole("img", { name: "Deck back" })).toBeTruthy();
    expect(bea.textContent).toContain("human");

    const cy = opponent("Cy");
    expect(within(cy).getByLabelText("Credits 12 of 20")).toBeTruthy();
    expect(within(cy).getByLabelText("Colonists 9 of 10")).toBeTruthy();
    expect(cy.textContent).toContain("non-human");
  });

  test("the targets change when the view's targets change", () => {
    const { result } = mount(threeSeats());
    expect(within(opponent("Bea")).getByLabelText("Credits 7 of 20")).toBeTruthy();
    const targets = { credits: 27, colonists: 14, achievements: 6 };
    const game: GameState = {
      game: "g1",
      seq: 2,
      view: threeSeats({ targets }),
      events: [],
      log: [],
    };
    result.rerender(createElement(Table, { game, onDecide: vi.fn(), onLeave: vi.fn() }));
    const bea = opponent("Bea");
    expect(within(bea).getByLabelText("Credits 7 of 27").textContent).toContain("7/27");
    expect(within(bea).getByLabelText("Colonists 4 of 14").textContent).toContain("4/14");
    expect(within(bea).getByLabelText("Achievements 2 of 6").textContent).toContain("2/6");
  });

  test("achievements show as their icons and a disconnected seat is marked", () => {
    mount(
      threeSeats({
        players: [
          player(0),
          player(1, { achievements: ["atom", "dog"], connected: false }),
          player(2, { name: "Cy", kind: "bot" }),
        ],
      }),
    );
    const bea = opponent("Bea");
    const icons = within(bea).getAllByRole("img", { name: /Achievement/ });
    expect(icons.map((icon) => icon.getAttribute("src"))).toEqual([
      "/brand/achievements/atom.webp",
      "/brand/achievements/dog.webp",
    ]);
    expect(bea.textContent).toContain("away");
  });

  test("two fixtures that differ only in an opponent's hand cards render the same markup", () => {
    // The wire format carries no opponent cards; a hand smuggled into the player
    // object must change nothing, so the markup can only depend on the size.
    const withHand = (cards: readonly { instance: string; cardId: string }[]) => {
      const gameView = threeSeats();
      const bea = { ...gameView.players[1], hand: cards } as unknown as View["players"][number];
      return { ...gameView, players: [gameView.players[0], bea, gameView.players[2]] } as View;
    };
    const markup = (gameView: View) => {
      const { result } = mount(gameView);
      const html = opponent("Bea").outerHTML;
      result.unmount();
      return html;
    };
    const first = markup(withHand([{ instance: "x1", cardId: "mod-depot" }]));
    const second = markup(withHand([{ instance: "y9", cardId: "mod-lab" }]));
    expect(first).toBe(second);
    expect(first).not.toMatch(/mod-depot|mod-lab|instance="x1"|instance="y9"/);
  });

  test("an opponent's markup says nothing about Influences", () => {
    mount(threeSeats({ config: { seats: 3, influences: true, kickstarter: false } }));
    for (const name of ["Bea", "Cy"]) {
      expect(opponent(name).textContent).not.toMatch(/influence/i);
    }
  });
});

describe("Player chip", () => {
  const targets = { credits: 27, colonists: 14, achievements: 6 };
  const bea = player(1, { credits: 7, colonists: 4, achievements: ["atom", "dog"], handSize: 5 });
  function chip(each: View["players"][number], you = false) {
    const onOpen = vi.fn();
    const { container } = render(createElement(PlayerChip, { player: each, targets, you, onOpen }));
    return { button: screen.getByRole("button"), onOpen, markup: () => container.innerHTML };
  }

  test("shows the name, the progress against the targets and the hand size", () => {
    const { button } = chip(bea);
    expect(button.getAttribute("aria-label")).toBe(
      "Bea: Credits 7 of 27, Colonists 4 of 14, Achievements 2 of 6, Hand 5 cards",
    );
    const shown = [...button.querySelectorAll("span")]
      .filter((each) => each.childElementCount === 0)
      .map((each) => each.textContent);
    expect(shown).toEqual(["Bea", "7/27", "4/14", "2/6", "5"]);
  });

  test("yours says so", () => {
    const { button } = chip(player(0), true);
    expect(button.textContent).toMatch(/^You/);
    expect(button.getAttribute("aria-label")).toMatch(/^Ann \(you\): Credits 3 of 27,/);
  });

  test("a press opens the player", () => {
    const { button, onOpen } = chip(bea);
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  test("says nothing about Influences or the cards of a hand (R2.3)", () => {
    const hand = [{ instance: "x1", cardId: "inf-power" }];
    const { markup } = chip({ ...bea, hand } as View["players"][number]);
    expect(markup()).not.toMatch(/influence|inf-|x1/i);
  });
});

describe("Your counters", () => {
  test("use the same counters, against the targets, below the hand", () => {
    mount(
      threeSeats({
        players: [
          player(0, { credits: 12, colonists: 6, achievements: ["atom", "dog", "dna"] }),
          player(1),
          player(2, { name: "Cy", kind: "bot" }),
        ],
      }),
    );
    const mine = screen.getByRole("group", { name: "Ann (you)" });
    expect(within(mine).getByLabelText("Credits 12 of 20").textContent).toContain("12/20");
    expect(within(mine).getByLabelText("Colonists 6 of 10").textContent).toContain("6/10");
    expect(within(mine).getByLabelText("Achievements 3 of 5").textContent).toContain("3/5");
  });
});

describe("Supply, Deck and Discard pile", () => {
  test("the plain table uses the public Discard count when Transparency hides cards", () => {
    window.history.replaceState(null, "", "/?plain=1");
    mount(threeSeats({ discardCount: 16, discard: [] }));
    expect(screen.getByText("Discard 16")).toBeTruthy();
  });
  test("shows one Card per Supply card and the counts of the Deck and the Discard pile", () => {
    mount(
      threeSeats({
        supply: [
          { instance: "s-1", cardId: "mod-depot" },
          { instance: "s-2", cardId: "mod-depot" },
          { instance: "s-3", cardId: "mod-depot" },
        ],
        deck: 31,
        discardCount: 2,
        discard: [
          { instance: "d-1", cardId: "mod-depot" },
          { instance: "d-2", cardId: "mod-depot" },
        ],
      }),
    );
    const supply = screen.getByRole("region", { name: "Supply" });
    expect(within(supply).getAllByRole("button")).toHaveLength(5);
    expect(within(supply).getAllByRole("img", { name: "Depot" })).toHaveLength(4);
    expect(within(supply).getByText("Deck 31")).toBeTruthy();
    expect(within(supply).getByText("Discard 2")).toBeTruthy();
  });
});

describe("Regions", () => {
  test("the Base area, the log, the decision bar and your hand are present", () => {
    mount(threeSeats(), ["Ann built a Depot."]);
    expect(screen.getByRole("region", { name: "Base" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Your hand" })).toBeTruthy();
    const log = screen.getByRole("region", { name: "Log" });
    expect(within(log).getByText("Ann built a Depot.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Decision" })).toBeTruthy();
  });
});

describe("Decision bar", () => {
  test("with your decision pending it has the kind and one button per option; a press decides", () => {
    const { onDecide } = mount(threeSeats({ pending: buildPending }));
    const bar = screen.getByRole("region", { name: "Your decision" });
    expect(bar.textContent).toContain("build");
    expect(within(bar).getAllByRole("button")).toHaveLength(3);
    fireEvent.click(
      within(bar).getByRole("button", { name: "Build Depot at 2,0 turned right, pay 1" }),
    );
    expect(onDecide).toHaveBeenCalledWith("d7", "c-1:2,0,1");
  });

  test("another seat's decision names that player and the kind and has no button", () => {
    mount(threeSeats({ pending: { seat: 1, kind: "build" } }));
    const bar = screen.getByRole("region", { name: "Decision" });
    expect(within(bar).queryByRole("button")).toBeNull();
    expect(bar.textContent).toContain("Bea");
    expect(bar.textContent).toContain("build");
  });

  test("nothing pending says so", () => {
    mount(threeSeats());
    expect(screen.getByRole("region", { name: "Decision" }).textContent).toContain("Nothing");
  });
});

describe("Plain table switch", () => {
  test("shows the picture table by default and the plain table at ?plain=1", () => {
    const first = mount(threeSeats());
    expect(screen.getByRole("region", { name: "Opponents" })).toBeTruthy();
    first.result.unmount();

    window.history.replaceState(null, "", "/?plain=1");
    mount(threeSeats());
    expect(screen.queryByRole("region", { name: "Opponents" })).toBeNull();
    expect(screen.getByText(/Turn 3/)).toBeTruthy();
    expect(screen.getByText("Deck 40")).toBeTruthy();
  });
});

describe("Rulebook help", () => {
  const defer = {
    id: "d7",
    seat: 0,
    kind: "defer" as const,
    options: [
      { id: "now", label: "Resolve now" },
      { id: "later", label: "Resolve later" },
    ],
  };

  test("Help opened over a choice holds focus and Escape returns to the choice", () => {
    const { onDecide } = mount(threeSeats({ pending: defer }));
    const choice = screen.getByRole("dialog", { name: "Resolve the text now or later" });
    const now = within(choice).getByRole("button", { name: "Resolve now" });
    expect(document.activeElement).toBe(now);

    fireEvent.keyDown(document, { key: "?" });
    const help = screen.getByRole("dialog", { name: "Rulebook help" });
    expect(help.contains(document.activeElement)).toBe(true);
    now.focus();
    expect(help.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(help.contains(document.activeElement)).toBe(true);
    expect(onDecide).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Rulebook help" })).toBeNull();
    expect(choice.contains(document.activeElement)).toBe(true);
  });

  test("a choice arriving while Help is open keeps focus in visible Help", () => {
    const { result } = mount(threeSeats());
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    const help = screen.getByRole("dialog", { name: "Rulebook help" });
    const game: GameState = {
      game: "g1",
      seq: 2,
      view: threeSeats({ pending: defer }),
      events: [],
      log: [],
    };
    result.rerender(createElement(Table, { game, onDecide: vi.fn(), onLeave: vi.fn() }));
    expect(screen.getByRole("dialog", { name: "Resolve the text now or later" })).toBeTruthy();
    expect(help.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(help.contains(document.activeElement)).toBe(true);
  });

  test("opens with ?, changes pages with arrows, closes with Escape and restores focus", () => {
    mount(threeSeats());
    const help = screen.getByRole("button", { name: "Help" });
    help.focus();
    fireEvent.keyDown(document, { key: "?" });
    const dialog = screen.getByRole("dialog", { name: "Rulebook help" });
    expect(within(dialog).getByRole("img", { name: "Rulebook page 4" })).toBeTruthy();
    expect(dialog.contains(document.activeElement)).toBe(true);
    const outside = screen.getByRole("button", { name: "View Bea's Base" });
    outside.focus();
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(within(dialog).getByRole("img", { name: "Rulebook page 21" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(within(dialog).getByRole("img", { name: "Rulebook page 4" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Rulebook help" })).toBeNull();
    expect(document.activeElement).toBe(help);
  });

  const handCard = () =>
    within(screen.getByRole("region", { name: "Your hand" })).getAllByRole("button")[0];
  const help = () => screen.queryByRole("dialog", { name: "Rulebook help" });

  test("? does nothing behind an open card, which gives the focus back to its own", () => {
    mount(threeSeats());
    const card = handCard();
    card.focus();
    fireEvent.keyDown(card, { key: " " });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "?" });
    expect(help()).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(card);
    fireEvent.keyDown(card, { key: "?" });
    expect(help()).not.toBeNull();
  });

  test("no key of Help acts on a locked screen", () => {
    const draw = (interrupted: boolean) => {
      const game: GameState = { game: "g1", seq: 1, view: threeSeats(), events: [], log: [] };
      const table = { game, onDecide: vi.fn(), onLeave: vi.fn(), interrupted };
      const interruption = interrupted ? "restarted" : "none";
      return createElement(Shell, {
        screen: "table",
        interruption,
        children: createElement(Table, table),
      });
    };
    const { rerender } = render(draw(true));
    fireEvent.keyDown(document, { key: "?" });
    expect(help()).toBeNull();
    rerender(draw(false));
    fireEvent.keyDown(document, { key: "?" });
    rerender(draw(true));
    fireEvent.keyDown(document, { key: "ArrowRight" });
    const pages = { name: /^Rulebook page/, hidden: true };
    expect(screen.getByRole("img", pages).getAttribute("alt")).toBe("Rulebook page 4");
  });

  test("the focus returns through dialogs that overlapped to the control it began on", () => {
    const { result } = mount(threeSeats());
    const card = handCard();
    card.focus();
    fireEvent.keyDown(card, { key: "?" });
    const show = (view: View) => {
      const game: GameState = { game: "g1", seq: 2, view, events: [], log: [] };
      result.rerender(createElement(Table, { game, onDecide: vi.fn(), onLeave: vi.fn() }));
    };
    show(threeSeats({ pending: defer }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(help()).toBeNull();
    show(threeSeats());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(card);
  });

  test("all seven page images name their printed rulebook page", () => {
    mount(threeSeats());
    fireEvent.click(screen.getByRole("button", { name: "Help" }));
    for (const page of [4, 21, 22, 23, 24, 25, 26]) {
      expect(screen.getByRole("img", { name: `Rulebook page ${String(page)}` })).toBeTruthy();
      if (page !== 26) fireEvent.keyDown(document, { key: "ArrowRight" });
    }
  });
});

describe("Leave game", () => {
  const leaveButtons = () => screen.queryAllByRole("button", { name: "Leave game" });
  const confirmation = () => screen.queryByRole("dialog", { name: "Leave game?" });
  const open = () => {
    fireEvent.click(screen.getByRole("button", { name: "Leave game" }));
    return screen.getByRole("dialog", { name: "Leave game?" });
  };

  test("a seated player has one Leave game button on the picture table and on the plain table", () => {
    const first = mount(threeSeats());
    expect(leaveButtons()).toHaveLength(1);
    expect(confirmation()).toBeNull();
    first.result.unmount();

    window.history.replaceState(null, "", "/?plain=1");
    mount(threeSeats());
    expect(leaveButtons()).toHaveLength(1);
    expect(confirmation()).toBeNull();
  });

  test("a watcher has no Leave game button", () => {
    const first = mount(threeSeats({ you: null }));
    expect(screen.getByRole("button", { name: "Help" })).toBeTruthy();
    expect(leaveButtons()).toHaveLength(0);
    first.result.unmount();

    window.history.replaceState(null, "", "/?plain=1");
    mount(threeSeats({ you: null }));
    expect(screen.getByRole("button", { name: "Help" })).toBeTruthy();
    expect(leaveButtons()).toHaveLength(0);
  });

  test("the button asks once: a modal dialog with the focus on Stay, and nothing is sent", () => {
    const { onLeave } = mount(threeSeats());
    const dialog = open();
    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.textContent).toContain("You cannot come back to this game.");
    expect(dialog.textContent).toContain("a non-human player takes your seat");
    const buttons = within(dialog).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(["Stay", "Leave game"]);
    expect(document.activeElement).toBe(buttons[0]);

    screen.getByRole("button", { name: "View Bea's Base" }).focus();
    expect(dialog.contains(document.activeElement)).toBe(true);
    buttons[1]?.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(buttons[0]);
    expect(onLeave).not.toHaveBeenCalled();
  });

  test("Stay and Escape close the dialog, send nothing and give the focus back", () => {
    const { onLeave } = mount(threeSeats());
    const button = screen.getByRole("button", { name: "Leave game" });
    const closes = [
      (dialog: HTMLElement) =>
        fireEvent.click(within(dialog).getByRole("button", { name: "Stay" })),
      () => fireEvent.keyDown(document, { key: "Escape" }),
    ];
    for (const close of closes) {
      button.focus();
      close(open());
      expect(confirmation()).toBeNull();
      expect(onLeave).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(button);
      expect(screen.getByRole("region", { name: "Opponents" })).toBeTruthy();
    }
  });

  test("Leave game in the dialog calls onLeave once and closes the dialog", () => {
    const { onLeave } = mount(threeSeats());
    fireEvent.click(within(open()).getByRole("button", { name: "Leave game" }));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(confirmation()).toBeNull();
  });

  test("a result arriving while the dialog is open shows the Result and sends nothing", () => {
    const { onLeave, result } = mount(threeSeats());
    open();
    const game: GameState = {
      game: "g1",
      seq: 2,
      view: threeSeats({ result: { reason: "victory", winners: [1], scores: [0, 1, 0] } }),
      events: [],
      log: [],
    };
    result.rerender(createElement(Table, { game, onDecide: vi.fn(), onLeave }));
    expect(confirmation()).toBeNull();
    expect(screen.getByRole("dialog", { name: "Game result" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to lobby" })).toBeTruthy();
    expect(leaveButtons()).toHaveLength(0);
    expect(onLeave).not.toHaveBeenCalled();
  });
});

describe("After the game ends", () => {
  const ended = () =>
    threeSeats({ result: { reason: "victory", winners: [1], scores: [0, 1, 0] } });
  const resultDialog = () => screen.queryByRole("dialog", { name: "Game result" });
  const leaveButtons = () => screen.queryAllByRole("button", { name: "Leave game" });

  test("the result is a modal dialog over the table, which stays drawn", () => {
    mount(ended());
    const dialog = resultDialog();
    expect(dialog?.getAttribute("aria-modal")).toBe("true");
    expect(within(dialog as HTMLElement).getByText("Bea wins")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Table" })).toBeTruthy();
    expect(leaveButtons()).toHaveLength(0);
  });

  test("Explore the table closes the result; the table, Show result and Back to lobby remain", () => {
    const { onLeave } = mount(ended());
    fireEvent.click(screen.getByRole("button", { name: "Explore the table" }));
    expect(resultDialog()).toBeNull();
    expect(screen.getByRole("region", { name: "Table" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show result" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("The game is over.");
    expect(leaveButtons()).toHaveLength(0);
    expect(onLeave).not.toHaveBeenCalled();
  });

  test("Escape closes the result and Show result opens it again", () => {
    mount(ended());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(resultDialog()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show result" }));
    expect(resultDialog()).toBeTruthy();
  });

  test("Back to lobby while exploring calls onLeave once, without a confirmation", () => {
    const { onLeave } = mount(ended());
    fireEvent.click(screen.getByRole("button", { name: "Explore the table" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("the plain table also stays drawn behind the result", () => {
    window.history.replaceState(null, "", "/?plain=1");
    mount(ended());
    fireEvent.click(screen.getByRole("button", { name: "Explore the table" }));
    expect(screen.getByRole("region", { name: "Table" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to lobby" })).toBeTruthy();
  });
});

describe("Picture table in the app", () => {
  test("pressing an option sends game.decide", () => {
    render(createElement(App));
    const socket = FakeWebSocket.current;
    act(() => {
      socket.open();
      socket.receive({ type: "welcome", protocol: 1, token, name: "Ann", jev: false });
      socket.receive({
        type: "game.update",
        game: "g1",
        seq: 1,
        view: threeSeats({ pending: buildPending }),
        events: [],
      });
    });
    fireEvent.click(screen.getByRole("button", { name: "Do not Build" }));
    expect(socket.messages.at(-1)).toEqual({
      type: "game.decide",
      game: "g1",
      decision: "d7",
      option: "skip",
    });
  });
});
