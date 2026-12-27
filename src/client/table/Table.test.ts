import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { App } from "../App.tsx";
import type { GameState } from "../connection.ts";
import { FakeWebSocket } from "../testing/fake-socket.ts";
import { buildPending, player, view } from "../testing/view-fixture.ts";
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
  // Says that it was sent.
  const onLeave = vi.fn(() => true);
  const leaving = { disabled: false, leave: onLeave };
  const game: GameState = { game: "g1", seq: 1, view: gameView, events: [], log };
  const result = render(createElement(Table, { game, onDecide, leaving }));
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
    result.rerender(
      createElement(Table, {
        game,
        onDecide: vi.fn(),
        leaving: { disabled: false, leave: vi.fn() },
      }),
    );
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
    expect(within(bea).getByLabelText("Cards in hand: 5").textContent).toBe("Hand5");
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
    result.rerender(
      createElement(Table, {
        game,
        onDecide: vi.fn(),
        leaving: { disabled: false, leave: vi.fn() },
      }),
    );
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

  test("every seat says its public Orbs in one order, zeros too, and follows the next view", () => {
    const orbs = (red: number, blue: number, yellow: number, wild: number) => ({
      base: { ...player(0).base, orbs: { red, blue, yellow, wild } },
    });
    const seats = (bea: ReturnType<typeof orbs>) => [
      player(0, orbs(4, 5, 2, 1)),
      player(1, bea),
      player(2, { name: "Cy", ...orbs(11, 3, 1, 1) }),
    ];
    const { result } = mount(threeSeats({ players: seats(orbs(0, 0, 0, 0)) }));
    const shown = (name: string) => {
      const group = within(screen.getByRole("group", { name })).getByRole("group", {
        name: /^Orbs/,
      });
      const drawn = [...group.querySelectorAll("[data-orb]")].map((orb) => orb.textContent);
      return [group.getAttribute("aria-label"), ...drawn];
    };
    expect(shown("Ann (you)")).toEqual([
      "Orbs. Red 4, blue 5, yellow 2, wild 1",
      ...["R4", "B5", "Y2", "W1"],
    ]);
    expect(shown("Bea")).toEqual([
      "Orbs. Red 0, blue 0, yellow 0, wild 0",
      ...["R0", "B0", "Y0", "W0"],
    ]);
    expect(shown("Cy")[0]).toBe("Orbs. Red 11, blue 3, yellow 1, wild 1");

    // A Steal took Orbs from one Base: the next view alone says what is left. A watcher sees all.
    const next = threeSeats({ you: null, hand: [], players: seats(orbs(2, 0, 10, 0)) });
    const game: GameState = { game: "g1", seq: 2, view: next, events: [], log: [] };
    result.rerender(
      createElement(Table, {
        game,
        onDecide: vi.fn(),
        leaving: { disabled: false, leave: vi.fn() },
      }),
    );
    expect(shown("Bea")).toEqual([
      "Orbs. Red 2, blue 0, yellow 10, wild 0",
      ...["R2", "B0", "Y10", "W0"],
    ]);
    expect(shown("Ann")[0]).toBe("Orbs. Red 4, blue 5, yellow 2, wild 1");
    expect(screen.queryByRole("group", { name: "Ann (you)" })).toBeNull();
  });

  test("a connected seat says so to a screen reader only, and a lost one shows it", () => {
    const away = player(2, { name: "Cy", kind: "bot", connected: false });
    mount(threeSeats({ players: [player(0), player(1), away] }));
    const bea = opponent("Bea");
    expect(within(bea).getByText("human")).toBeTruthy();
    expect(within(bea).getByText("connected").hasAttribute("data-heard")).toBe(true);
    const cy = opponent("Cy");
    expect(within(cy).getByText("non-human")).toBeTruthy();
    expect(within(cy).getByText("● away").hasAttribute("data-heard")).toBe(false);
    expect(cy.textContent).not.toContain("connected");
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
    // In a window 1024 px wide the number of a pile stands apart from its name.
    expect(within(supply).getByLabelText("Deck 31 cards").textContent).toBe("Deck 31");
    expect(within(supply).getByLabelText("Discard 2 cards").textContent).toBe("Discard 2");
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
  test("with your Build pending it says so and has one button per option; a press decides", () => {
    const { onDecide } = mount(threeSeats({ pending: buildPending }));
    const bar = screen.getByRole("region", { name: "Your decision" });
    // These options carry no placement, so no Module in the hand answers.
    expect(within(bar).getByRole("status").textContent.trim()).toBe("Build.");
    expect(bar.getAttribute("data-kind")).toBe("build");
    expect(within(bar).getAllByRole("button")).toHaveLength(3);
    fireEvent.click(
      within(bar).getByRole("button", { name: "Build Depot at 2,0 turned right, pay 1" }),
    );
    expect(onDecide).toHaveBeenCalledWith("d7", "c-1:2,0,1");
  });

  /** The bar's sentence while you are asked, without its buttons. */
  const asks = () => {
    const bar = screen.getByRole("region", { name: "Your decision" });
    return bar.querySelector("p")?.textContent.trim();
  };
  const cy = player(2, { name: "Cy" });
  const rover = { instance: "m-rover", cardId: "mod-rover-1", x: 1, y: 0, q: 0 as const };
  /** Ann may be asked for any kind: a card in her hand and in Supply, a Module on Bea's Base. */
  const anyKind = (kind: string, options: readonly Record<string, unknown>[]) =>
    threeSeats({
      players: [player(0), player(1, { base: { ...player(1).base, modules: [rover] } }), cy],
      supply: [{ instance: "s-1", cardId: "mod-depot" }],
      pending: {
        id: "d1",
        seat: 0,
        kind,
        options: options.map((option, at) => ({
          id: String(at),
          label: `Do ${String(at)}`,
          ...option,
        })),
      },
    });
  const place = { card: "c-1", x: 0, y: 1, q: 0, price: 1, orbs: [] };

  test.each([
    ["main_action", { card: "station-0", box: 0 }, "Choose a Main Action."],
    ["agent", { card: "c-1" }, "Play an Agent. Click a glowing card in your hand."],
    ["draft", { card: "s-1" }, "Draft a card. Click a glowing card in Supply."],
    ["discard", { card: "c-1" }, "Discard a card. Click a glowing card in your hand."],
    ["resell", { card: "s-1" }, "Resell a card. Click a glowing card in Supply."],
    ["build", place, "Build. Pick a Module in your hand."],
    ["target", { target: 1 }, "Choose a player. Use the highlighted player panels."],
    ["flip", { seats: [1] }, "Flip Stations. Choose a Station. Use the highlighted player panels."],
    [
      "steal_module",
      { card: "m-rover", target: 1 },
      "Steal a Module. Click a glowing Module on an opponent's Base.",
    ],
    ["exchange_station", { target: 1 }, "Exchange Stations. Use the highlighted player panels."],
    ["choose_one", {}, "Choose one."],
    ["defer", { card: "c-1" }, "Now or later."],
    ["defence", { card: "c-1" }, "Defend against an effect."],
    ["order", { card: "s-1" }, "Choose the order."],
    ["something_new", { card: "c-1" }, "Choose an option."],
    // Names that every object inherits are kinds nobody knows, too.
    ["constructor", {}, "Choose an option."],
    ["toString", {}, "Choose an option."],
  ])("your %s is asked in a sentence", (kind, option, sentence) => {
    mount(anyKind(kind, [option, option]));
    expect(asks()).toBe(sentence);
    const bar = screen.getByRole("region", { name: "Your decision" });
    expect(bar.getAttribute("data-kind")).toBe(kind);
    // Yours is marked, and what is asked is in bold.
    expect(bar.hasAttribute("data-yours")).toBe(true);
    const bold = within(bar).getAllByText(/./, { selector: "p strong" });
    expect(sentence.startsWith(bold[0].textContent)).toBe(true);
  });

  test("the bar is not marked as yours while another player decides", () => {
    mount(threeSeats({ players: [player(0), player(1), cy], pending: { seat: 2, kind: "draft" } }));
    const bar = screen.getByRole("region", { name: "Decision" });
    expect(bar.hasAttribute("data-yours")).toBe(false);
    expect(bar.querySelector("strong")).toBeNull();
  });

  test.each([
    ["agent", { card: "gone" }, "Play an Agent. Choose here."],
    ["draft", { card: "gone" }, "Draft a card. Choose here."],
    ["discard", { card: "gone" }, "Discard a card. Choose here."],
    ["resell", { card: "gone" }, "Resell a card. Choose here."],
    ["target", {}, "Choose a player. Choose here."],
    ["steal_module", { card: "gone", target: 1 }, "Steal a Module. Choose here."],
    ["exchange_station", {}, "Exchange Stations. Choose here."],
    ["exchange_station", { target: 9 }, "Exchange Stations. Choose here."],
  ])("your %s with nothing on the table to click points at the bar", (kind, option, sentence) => {
    const { onDecide } = mount(anyKind(kind, [option, option]));
    expect(asks()).toBe(sentence);
    const bar = screen.getByRole("region", { name: "Your decision" });
    fireEvent.click(within(bar).getByRole("button", { name: "Do 1" }));
    expect(onDecide).toHaveBeenCalledWith("d1", "1");
  });

  test("an Agent to play and a button to go on: the sentence points at the card", () => {
    mount(anyKind("agent", [{ card: "c-1" }, { label: "Go on to the Main Action" }]));
    expect(asks()).toBe("Play an Agent. Click a glowing card in your hand.");
    const bar = screen.getByRole("region", { name: "Your decision" });
    expect(within(bar).getAllByRole("button")).toHaveLength(1);
  });

  test.each([
    ["agent", [{ card: "c-1" }, { card: "c-1" }], "a second option of one card"],
    ["target", [{ target: 1 }, { target: 1 }], "a second option of one player"],
    ["draft", [{ card: "s-1" }, { card: "c-1" }], "a card that lies elsewhere"],
  ])("your %s: the bar keeps what the table cannot carry", (kind, options, _what) => {
    const { onDecide } = mount(anyKind(kind, options));
    const bar = within(screen.getByRole("region", { name: "Your decision" }));
    expect(bar.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["Do 1"]);
    expect(screen.getAllByRole("button", { name: /Do 0$/ })).toHaveLength(1);
    fireEvent.click(bar.getByRole("button", { name: "Do 1" }));
    expect(onDecide.mock.calls).toEqual([["d1", "1"]]);
  });

  test("a Module to steal marks the player who has it, and nobody else", () => {
    const theft = { card: "m-rover", target: 1 };
    mount(anyKind("steal_module", [theft, { ...theft, target: 2 }]));
    const marked = screen
      .getAllByRole("button", { name: /^View .*'s Base$/ })
      .filter((button) => button.closest("[data-targeted]") !== null);
    expect(marked.map((button) => button.getAttribute("aria-label"))).toEqual(["View Bea's Base"]);
    const bar = within(screen.getByRole("region", { name: "Your decision" }));
    expect(bar.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["Do 1"]);
  });

  test("a main action of a card that is on no Base is a button without a card", () => {
    mount(anyKind("main_action", [{ card: "station-0" }, { card: "s-1" }]));
    const bar = within(screen.getByRole("region", { name: "Your decision" }));
    expect(bar.getAllByRole("group")).toHaveLength(1);
    expect(bar.getAllByRole("button")).toHaveLength(2);
  });

  test("an exchange with one player who is gone keeps that option in the bar only", () => {
    mount(anyKind("exchange_station", [{ target: 1 }, { target: 9 }]));
    expect(asks()).toBe("Exchange Stations. Use the highlighted player panels.");
    expect(screen.getAllByRole("button", { name: "Do 0" })).toHaveLength(1);
    const bar = screen.getByRole("region", { name: "Your decision" });
    expect(
      within(bar)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Do 1"]);
  });

  test.each([
    ["main_action", "Bea is choosing a Main Action."],
    ["agent", "Bea may play an Agent."],
    ["draft", "Bea is drafting a card."],
    ["discard", "Bea is discarding."],
    ["resell", "Bea is reselling."],
    ["build", "Bea is building."],
    ["target", "Bea is choosing a target."],
    ["flip", "Bea is flipping Stations."],
    ["steal_module", "Bea is choosing a Module to steal."],
    ["exchange_station", "Bea is exchanging Stations."],
    ["choose_one", "Bea is choosing one."],
    ["defer", "Bea is deciding when."],
    ["defence", "Bea is deciding on a defence."],
    ["order", "Bea is choosing an order."],
    ["something_new", "Bea is deciding."],
    ["constructor", "Bea is deciding."],
  ])("another player's %s names who decides, in no button", (kind, sentence) => {
    // It is Ann's turn: the player who decides is not always the active one.
    mount(threeSeats({ pending: { seat: 1, kind } }));
    const bar = screen.getByRole("region", { name: "Decision" });
    expect(within(bar).getByRole("status").textContent).toBe(sentence);
    expect(within(bar).queryByRole("button")).toBeNull();
  });

  test("a watcher reads that they watch, and who decides", () => {
    const { result } = mount(
      threeSeats({ you: null, hand: [], pending: { seat: 0, kind: "discard" } }),
    );
    const bar = screen.getByRole("region", { name: "Decision" });
    expect(bar.textContent).toBe("Watching · Ann is discarding.");
    result.unmount();
    mount(threeSeats({ you: null, hand: [] }));
    expect(screen.getByRole("region", { name: "Decision" }).textContent).toBe(
      "Watching · Waiting for the next decision.",
    );
  });

  test("nothing pending says so", () => {
    mount(threeSeats());
    expect(screen.getByRole("region", { name: "Decision" }).textContent).toBe(
      "Waiting for the next decision.",
    );
  });
});

describe("Whose turn", () => {
  const TITLE = "Lunar Base";
  const YOURS = "Your decision · Lunar Base";
  const main: View["pending"] = {
    id: "d2",
    seat: 0,
    kind: "main_action",
    options: [{ id: "box", label: "Terran Outpost: Draft", card: "station-0", box: 0 }],
  };
  const target: View["pending"] = {
    id: "d3",
    seat: 0,
    kind: "target",
    options: [{ id: "1", label: "Player 2 Discards", target: 1 }],
  };
  const table = (gameView: View, interrupted = false) => {
    const game: GameState = { game: "g1", seq: 1, view: gameView, events: [], log: [] };
    return createElement(Table, {
      game,
      onDecide: vi.fn(),
      leaving: { disabled: false, leave: vi.fn() },
      interrupted,
    });
  };
  /** The names of the groups described as deciding. */
  const deciding = () =>
    screen
      .queryAllByRole("group", { description: "Deciding" })
      .map((group) => group.getAttribute("aria-label"));

  beforeEach(() => {
    document.title = TITLE;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("the marker and the title follow the decision, not the turn, and leave the focus alone", () => {
    const { rerender } = render(table(threeSeats({ pending: main })));
    expect([deciding(), document.title]).toEqual([["Ann (you)"], YOURS]);
    const control = screen.getByRole("button", { name: "View Cy's Base" });
    control.focus();

    // It is still Ann's turn while Bea defends.
    rerender(table(threeSeats({ pending: { seat: 1, kind: "defence" } })));
    expect([deciding(), document.title]).toEqual([["Bea"], TITLE]);
    expect(document.activeElement).toBe(control);

    rerender(table(threeSeats({ pending: main })));
    expect([deciding(), document.title]).toEqual([["Ann (you)"], YOURS]);
    expect(document.activeElement).toBe(control);

    const result = { reason: "victory" as const, winners: [1], scores: [2, 6, 2] };
    rerender(table(threeSeats({ pending: null, result })));
    expect([deciding(), document.title]).toEqual([[], TITLE]);
  });

  test("the title is given back while the connection is down and when the table goes", () => {
    const { rerender, unmount } = render(table(threeSeats({ pending: main })));
    rerender(table(threeSeats({ pending: main }), true));
    expect(document.title).toBe(TITLE);
    rerender(table(threeSeats({ pending: main })));
    expect(document.title).toBe(YOURS);
    unmount();
    expect(document.title).toBe(TITLE);
  });

  test("the plain table has the title too, the phone table and a watcher have not", () => {
    window.history.replaceState(null, "", "/?plain=1");
    const plain = render(table(threeSeats({ pending: main })));
    expect(document.title).toBe(YOURS);
    plain.unmount();

    window.history.replaceState(null, "", "/");
    const watcher = render(table(threeSeats({ pending: main, you: null, hand: [] })));
    expect(document.title).toBe(TITLE);
    watcher.unmount();

    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    window.history.replaceState(null, "", "/?shell=phone");
    render(table(threeSeats({ pending: main })));
    expect(screen.queryByRole("region", { name: "Opponents" })).toBeNull();
    expect(document.title).toBe(TITLE);
  });

  test("a window that turns to the phone table and back gives its own title back in between", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    document.title = "Friday game";
    const { rerender } = render(table(threeSeats({ pending: main })));
    expect(document.title).toBe(YOURS);
    window.history.replaceState(null, "", "/?shell=phone");
    rerender(table(threeSeats({ pending: main })));
    expect(screen.queryByRole("region", { name: "Opponents" })).toBeNull();
    expect(document.title).toBe("Friday game");
    window.history.replaceState(null, "", "/");
    rerender(table(threeSeats({ pending: main })));
    expect(document.title).toBe(YOURS);
    rerender(table(threeSeats()));
    expect(document.title).toBe("Friday game");
  });

  test("the player who decides and the players to choose from are marked apart", () => {
    mount(threeSeats({ pending: target }));
    expect(deciding()).toEqual(["Ann (you)"]);
    const targeted = document.querySelectorAll("[data-targeted]");
    expect(targeted).toHaveLength(1);
    expect(targeted[0].contains(opponent("Bea"))).toBe(true);
    expect(targeted[0].querySelector("[data-deciding]")).toBeNull();
  });

  test("another player's Base says that you only view it, and has the way back", () => {
    mount(threeSeats({ pending: main }));
    const base = screen.getByRole("region", { name: "Base" });
    expect(base.dataset.other).toBeUndefined();
    expect(within(base).queryByText("Viewing")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View Cy's Base" }));
    expect(base.dataset.other).toBe("");
    expect(within(base).getByText("Viewing")).toBeTruthy();
    expect(within(base).getByRole("heading", { name: "Cy's Base" })).toBeTruthy();
    fireEvent.click(within(base).getByRole("button", { name: "Your Base" }));
    expect(base.dataset.other).toBeUndefined();
  });

  test("a watcher's Base that changes by itself keeps the focus and starts fitted", () => {
    const watched = (seat: number) =>
      threeSeats({ you: null, hand: [], pending: { seat, kind: "draft" } });
    const { rerender } = render(table(watched(1)));
    const base = screen.getByRole("region", { name: "Base" });
    const zoom = within(base).getByRole("button", { name: "Zoom in" });
    zoom.focus();
    fireEvent.click(zoom);
    const area = within(base).getByTestId("base-viewport");
    fireEvent.keyDown(area, { key: "ArrowRight" });
    expect(area.dataset.fitted).toBe("false");
    // The same Base again: the player's own zoom stays.
    rerender(table(watched(1)));
    expect(area.dataset.fitted).toBe("false");
    rerender(table(watched(2)));
    expect(within(base).getByRole("heading").textContent).toBe("Cy's Base");
    expect(document.activeElement).toBe(zoom);
    expect(within(base).getByTestId("base-viewport").dataset.fitted).toBe("true");
  });

  test("a watcher sees the Base of the player who decides, or one they chose while that decision is open", () => {
    const watched = (pending: View["pending"]) => threeSeats({ you: null, hand: [], pending });
    const { rerender } = render(table(watched({ seat: 2, kind: "defence" })));
    const base = screen.getByRole("region", { name: "Base" });
    const shown = () => within(base).getByRole("heading").textContent;
    expect(shown()).toBe("Cy's Base");
    expect(within(base).queryByRole("button", { name: "Your Base" })).toBeNull();
    expect(base.dataset.other).toBeUndefined();
    // With nobody deciding it is the player whose turn it is.
    rerender(table(watched(null)));
    expect(shown()).toBe("Ann's Base");
    fireEvent.click(screen.getByRole("button", { name: "View Bea's Base" }));
    expect(shown()).toBe("Bea's Base");
    rerender(table(watched(null)));
    expect(shown()).toBe("Bea's Base");
    rerender(table(watched({ seat: 2, kind: "draft" })));
    expect(shown()).toBe("Cy's Base");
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

  test("the result closes a card opened from the plain table's log", () => {
    window.history.replaceState(null, "", "/?plain=1");
    const built = {
      type: "module_built",
      seat: 1,
      card: { instance: "c1", cardId: "mod-depot" },
      text: "Player 2 built Depot.",
    } as unknown as GameState["events"][number];
    const table = (gameView: GameState["view"]) =>
      createElement(Table, {
        game: { game: "g1", seq: 1, view: gameView, events: [built], log: [built.text] },
        onDecide: vi.fn(),
        leaving: { disabled: false, leave: vi.fn() },
      });
    const { rerender } = render(table(threeSeats()));
    fireEvent.click(screen.getByRole("button", { name: "Depot" }));
    expect(screen.getByRole("dialog", { name: "Depot" })).toBeTruthy();
    const result = { winners: [0], reason: "victory" as const, scores: [1, 0, 0] };
    rerender(table(threeSeats({ pending: null, result })));
    expect(screen.queryByRole("dialog", { name: "Depot" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Game result" })).toBeTruthy();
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
    const choice = screen.getByRole("dialog", { name: "Now or later" });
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
    result.rerender(
      createElement(Table, {
        game,
        onDecide: vi.fn(),
        leaving: { disabled: false, leave: vi.fn() },
      }),
    );
    expect(screen.getByRole("dialog", { name: "Now or later" })).toBeTruthy();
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

  test("Leave game in the dialog leaves once and closes the dialog", () => {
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
    result.rerender(
      createElement(Table, {
        game,
        onDecide: vi.fn(),
        leaving: { disabled: false, leave: onLeave },
      }),
    );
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
    expect(screen.getByRole("status").textContent).toBe("Bea wins");
    expect(leaveButtons()).toHaveLength(0);
    expect(onLeave).not.toHaveBeenCalled();
  });

  test("with the result closed the bar says why a game without a winner ended", () => {
    mount(threeSeats({ result: { reason: "step_limit", winners: [], scores: [0, 0, 0] } }));
    fireEvent.click(screen.getByRole("button", { name: "Explore the table" }));
    expect(screen.getByRole("status").textContent).toBe(
      "The game was stopped: it ran past its step limit. Nobody won.",
    );
  });

  test("Escape closes the result and Show result opens it again", () => {
    mount(ended());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(resultDialog()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show result" }));
    expect(resultDialog()).toBeTruthy();
  });

  test("the result opens on itself, named by its title and described by who won", () => {
    mount(ended());
    const dialog = screen.getByRole("dialog", { name: "Game result", description: "Bea wins" });
    expect(document.activeElement).toBe(dialog);
    const [explore, , back] = within(dialog).getAllByRole("button");
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(back);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).not.toBe(back);
    expect(dialog.contains(document.activeElement)).toBe(true);
    // Focus that strays to the table is brought back.
    screen.getByRole("button", { name: "View Bea's Base" }).focus();
    expect(document.activeElement).toBe(dialog);
    explore.focus();
    expect(document.activeElement).toBe(explore);
  });

  test("a closed result gives the focus to Show result, and opens on itself again", () => {
    mount(ended());
    const closes = [
      () => fireEvent.click(screen.getByRole("button", { name: "Explore the table" })),
      () => fireEvent.keyDown(document, { key: "Escape" }),
    ];
    for (const close of closes) {
      close();
      const show = screen.getByRole("button", { name: "Show result" });
      expect(document.activeElement).toBe(show);
      fireEvent.click(show);
      expect(document.activeElement).toBe(resultDialog());
    }
  });

  test("a result that came while Leave game was asked gives the focus to Show result", () => {
    const { result } = mount(threeSeats());
    fireEvent.click(screen.getByRole("button", { name: "Leave game" }));
    const game: GameState = { game: "g1", seq: 2, view: ended(), events: [], log: [] };
    result.rerender(
      createElement(Table, {
        game,
        onDecide: vi.fn(),
        leaving: { disabled: false, leave: vi.fn() },
      }),
    );
    expect(document.activeElement).toBe(resultDialog());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Show result" }));
  });

  test("a result closed in one game opens by itself in the next", () => {
    const { result } = mount(ended());
    const next = (id: string, gameView: View) => {
      const game: GameState = { game: id, seq: 2, view: gameView, events: [], log: [] };
      result.rerender(
        createElement(Table, {
          game,
          onDecide: vi.fn(),
          leaving: { disabled: false, leave: vi.fn() },
        }),
      );
    };
    fireEvent.click(screen.getByRole("button", { name: "Explore the table" }));
    next("g1", ended());
    expect(resultDialog()).toBeNull();
    next("g2", threeSeats());
    next("g2", ended());
    expect(resultDialog()).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    // Straight from one finished game to another.
    next("g3", ended());
    expect(resultDialog()).toBeTruthy();
  });

  test("Back to lobby while exploring leaves once, without a confirmation", () => {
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
