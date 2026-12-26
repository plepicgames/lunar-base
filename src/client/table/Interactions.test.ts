import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import type { GameState } from "../connection.ts";
import { player, view } from "../testing/view-fixture.ts";
import { Table } from "./Table.tsx";

afterEach(() => {
  cleanup();
});

type Pending = NonNullable<GameView["pending"]>;

/** Ann's Base: a Terran Outpost and a Fusion Reactor; a Depot in her hand. */
function withPending(pending: Pending): GameView {
  const base = {
    station: {
      instance: "station-0",
      cardId: "stn-terran-outpost",
      side: "terran_outpost" as const,
      named: null,
      revealed: false,
    },
    modules: [
      { instance: "m-fr", cardId: "mod-fusion-reactor", x: 1, y: 0, q: 0 as const },
      { instance: "m-depot", cardId: "mod-depot", x: -1, y: 0, q: 0 as const },
    ],
    orbs: { red: 0, blue: 0, yellow: 0, wild: 0 },
  };
  return view({
    players: [player(0, { base }), player(1)],
    hand: [{ instance: "c-1", cardId: "mod-depot" }],
    pending,
  });
}

function mount(gameView: GameView) {
  const onDecide = vi.fn();
  const game: GameState = { game: "g1", seq: 1, view: gameView, events: [], log: [] };
  render(createElement(Table, { game, onDecide, leaving: { disabled: false, leave: vi.fn() } }));
  return onDecide;
}

/** The buttons of a dialog that send. The last one sets the choice aside and sends nothing. */
function answersOf(dialog: HTMLElement): HTMLElement[] {
  const buttons = within(dialog).getAllByRole("button");
  expect(buttons.pop()?.textContent).toBe("Hide and look at the table");
  return buttons;
}

const mainAction: Pending = {
  id: "d2",
  seat: 0,
  kind: "main_action",
  options: [
    { id: "station-0:0", label: "Terran Outpost: Draft", card: "station-0", box: 0 },
    { id: "station-0:1", label: "Terran Outpost: Build", card: "station-0", box: 1 },
    { id: "station-0:2", label: "Terran Outpost: Resell x2, Draw", card: "station-0", box: 2 },
    { id: "m-fr:0", label: "Fusion Reactor: Build, Draw, Discard", card: "m-fr", box: 0 },
  ],
};

describe("D2 Main Action box", () => {
  test("lists the boxes grouped by card with its image; a press sends the option", () => {
    const onDecide = mount(withPending(mainAction));
    const bar = screen.getByRole("region", { name: "Your decision" });
    expect(within(bar).getAllByRole("button")).toHaveLength(4);

    const station = within(bar).getByRole("group", { name: "Terran Outpost" });
    expect(within(station).getAllByRole("button")).toHaveLength(3);
    expect(within(station).getByRole("img", { name: "Terran Outpost" })).toBeTruthy();
    const reactor = within(bar).getByRole("group", { name: "Fusion Reactor" });
    expect(within(reactor).getAllByRole("button")).toHaveLength(1);
    // Two cards offer a box: each group shows its card once, and a button shows the box alone.
    expect(within(station).getByText("Terran Outpost")).toBeTruthy();
    expect(within(reactor).getByText("Fusion Reactor")).toBeTruthy();
    expect(
      within(bar)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Draft", "Build", "Resell x2, Draw", "Build, Draw, Discard"]);

    fireEvent.click(
      within(reactor).getByRole("button", { name: "Fusion Reactor: Build, Draw, Discard" }),
    );
    expect(onDecide).toHaveBeenCalledWith("d2", "m-fr:0");
  });

  test("one card alone is shown by its image, and a button keeps its whole name", () => {
    const options = mainAction.options.slice(0, 3);
    mount(withPending({ ...mainAction, options }));
    const bar = screen.getByRole("region", { name: "Your decision" });
    expect(within(bar).queryByText(/Terran Outpost/)).toBeNull();
    expect(within(bar).getByRole("img", { name: "Terran Outpost" })).toBeTruthy();
    expect(within(bar).getByRole("button", { name: "Terran Outpost: Draft" }).textContent).toBe(
      "Draft",
    );
  });

  test("a label in other words is shown whole", () => {
    const options = [{ id: "a", label: "Do something else", card: "station-0" }];
    mount(withPending({ ...mainAction, options }));
    expect(screen.getByRole("button", { name: "Do something else" }).textContent).toBe(
      "Do something else",
    );
  });

  test("highlights exactly the cards of your Base that have a box", () => {
    mount(withPending(mainAction));
    const cards = within(screen.getByRole("region", { name: "Base" })).getAllByTestId("base-card");
    const marked = cards.filter((card) => card.hasAttribute("data-highlighted"));
    expect(marked.map((card) => within(card).getByRole("img").getAttribute("alt"))).toEqual([
      "Terran Outpost",
      "Fusion Reactor",
    ]);
    expect(cards).toHaveLength(3);
    // The tag says where the bar's buttons come from; the card itself is no button.
    expect(cards.map((card) => card.querySelector("[data-tag]")?.textContent)).toEqual([
      "Action",
      "Action",
      undefined,
    ]);
    expect(marked.map((card) => within(card).queryAllByRole("button"))).toEqual([[], []]);
  });

  test("a press on a marked card goes to its first box in the bar and sends nothing", () => {
    const onDecide = mount(withPending(mainAction));
    const [station, reactor, depot] = within(
      screen.getByRole("region", { name: "Base" }),
    ).getAllByTestId("base-card");
    // jsdom has no pointer capture.
    HTMLElement.prototype.setPointerCapture = vi.fn();
    const press = (card: HTMLElement) => {
      fireEvent.pointerDown(card, { button: 0 });
      fireEvent.click(card);
    };
    press(reactor);
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Fusion Reactor: Build, Draw, Discard",
    );
    press(station);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Terran Outpost: Draft");
    press(depot);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Terran Outpost: Draft");
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("nothing is highlighted while another seat decides", () => {
    mount(withPending({ seat: 1, kind: "main_action" }));
    expect(document.querySelectorAll("[data-highlighted]")).toHaveLength(0);
  });
});

describe("D3 do one", () => {
  const choose: Pending = {
    id: "d3",
    seat: 0,
    kind: "choose_one",
    options: [
      { id: "0", label: "Draw x2", card: "m-fr" },
      { id: "1", label: "Discard", card: "m-fr" },
    ],
  };

  test("a dialog shows the card and one button per option, with focus inside", () => {
    const onDecide = mount(withPending(choose));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("img", { name: "Fusion Reactor" })).toBeTruthy();
    expect(answersOf(dialog)).toHaveLength(2);
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
    expect(onDecide).toHaveBeenCalledWith("d3", "1");
  });

  test("a card in the hand is found too", () => {
    mount(
      withPending({
        id: "d3",
        seat: 0,
        kind: "choose_one",
        options: [{ id: "0", label: "Draw x2", card: "c-1" }],
      }),
    );
    expect(within(screen.getByRole("dialog")).getByRole("img", { name: "Depot" })).toBeTruthy();
  });

  test("with no card named, the dialog still has its buttons", () => {
    mount(
      withPending({
        id: "d3",
        seat: 0,
        kind: "choose_one",
        options: [{ id: "0", label: "Draw x2" }],
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByRole("img")).toBeNull();
    expect(answersOf(dialog)).toHaveLength(1);
  });

  test("another seat's choice has no dialog", () => {
    mount(withPending({ seat: 1, kind: "choose_one" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("D7 resolve now or later", () => {
  const defer: Pending = {
    id: "d9",
    seat: 0,
    kind: "defer",
    options: [
      { id: "now", label: "Resolve the text of Depot now", card: "m-depot" },
      { id: "later", label: "Resolve the text of Depot after the current card", card: "m-depot" },
    ],
  };

  test("a dialog shows the built Module and two buttons, each sending its option", () => {
    const now = mount(withPending(defer));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("img", { name: "Depot" })).toBeTruthy();
    const buttons = answersOf(dialog);
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Resolve the text of Depot now",
      "Resolve the text of Depot after the current card",
    ]);
    fireEvent.click(buttons[0]);
    expect(now).toHaveBeenCalledExactlyOnceWith("d9", "now");
    cleanup();
    const later = mount(withPending(defer));
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button")[1]);
    expect(later).toHaveBeenCalledExactlyOnceWith("d9", "later");
  });
});

describe("Other decision kinds", () => {
  test("an unknown kind keeps the generic buttons and shows no dialog", () => {
    const onDecide = mount(
      withPending({
        id: "d5",
        seat: 0,
        kind: "something_new",
        options: [
          { id: "a", label: "Alpha" },
          { id: "b", label: "Beta" },
        ],
      }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    const bar = screen.getByRole("region", { name: "Your decision" });
    expect(
      within(bar)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Alpha", "Beta"]);
    fireEvent.click(within(bar).getByRole("button", { name: "Beta" }));
    expect(onDecide).toHaveBeenCalledWith("d5", "b");
  });
});

describe("Target decisions", () => {
  test("D9 marks only offered players, including yourself, and sends the chosen option", () => {
    const onDecide = mount(
      view({
        players: [player(0), player(1), player(2, { name: "Cal" })],
        pending: {
          id: "target",
          seat: 0,
          kind: "target",
          options: [
            { id: "0", label: "Player 1 Discards", target: 0 },
            { id: "2", label: "Player 3 Discards", target: 2 },
          ],
        },
      }),
    );
    const strip = screen.getByRole("region", { name: "Opponents" });
    const yours = within(strip).getByRole("button", { name: "Ann Discards (you)" });
    expect(yours.textContent).toBe("Ann Discards (you)");
    expect(within(strip).getByRole("button", { name: "Cal Discards" })).toBeTruthy();
    expect(within(strip).queryByRole("button", { name: "Bea Discards" })).toBeNull();
    fireEvent.click(within(strip).getByRole("button", { name: "Cal Discards" }));
    expect(onDecide).toHaveBeenCalledWith("target", "2");
  });

  test("D11 focuses the first candidate Base and its Module sends its named option", () => {
    const onDecide = mount(
      view({
        players: [
          player(0),
          player(1, {
            base: {
              ...player(1).base,
              modules: [{ instance: "candidate", cardId: "mod-depot", x: 1, y: 0, q: 0 }],
            },
          }),
          player(2, { name: "Cal" }),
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
      }),
    );
    expect(screen.getByRole("heading", { name: "Bea's Base" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Your Base" }));
    expect(screen.getByRole("heading", { name: "Your Base" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View Bea's Base" }));
    const base = screen.getByRole("region", { name: "Base" });
    expect([...base.querySelectorAll("[data-tag]")].map((tag) => tag.textContent)).toEqual([
      "Steal",
    ]);
    fireEvent.click(within(base).getByRole("button", { name: "Steal Depot at 1,0 from Bea" }));
    expect(onDecide).toHaveBeenCalledWith("steal", "candidate");
  });

  test("every offered target shows its whole consequence by name, yours too", () => {
    const names = ["Ann", "Bea", "Cy", "Dee", "Eve", "Wilhelmina Longname"];
    const label = (seat: number, who: (at: number) => string) =>
      `Target ${who(seat)}: Flip ${[(seat + 5) % 6, (seat + 1) % 6]
        .map((at) => `${who(at)}'s Station`)
        .join(", ")}`;
    const onDecide = mount(
      view({
        players: names.map((name, seat) => player(seat, { name })),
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
      }),
    );
    const strip = screen.getByRole("region", { name: "Opponents" });
    const buttons = within(strip).getAllByRole("button", { name: /: Target / });
    // What shows leaves out the player whose panel it is on; the engine's label is read out after it.
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(
      names.map((_, seat) => `${buttons[seat].textContent}: ${label(seat, (at) => names[at])}`),
    );
    expect(buttons.map((button) => button.textContent)).toEqual([
      "You: Flip Wilhelmina Longname's + Bea's Stations",
      "Flip Ann's + Cy's Stations",
      "Flip Bea's + Dee's Stations",
      "Flip Cy's + Eve's Stations",
      "Flip Dee's + Wilhelmina Longname's Stations",
      "Flip Eve's + Ann's Stations",
    ]);
    fireEvent.click(buttons[5]);
    expect(onDecide).toHaveBeenCalledWith("six", "5");
  });

  test("with two players a target Flips one Station; a target without Stations shows its label", () => {
    const options: Extract<Pending, { options: unknown }>["options"] = [
      { id: "0", label: "Target Player 1: Flip Player 2's Station", target: 0, seats: [1] },
      { id: "1", label: "Look at Player 2's hand", target: 1 },
    ];
    mount(view({ pending: { id: "two", seat: 0, kind: "target", options } }));
    const button = (name: string) => screen.getByRole("button", { name }).textContent;
    expect(button("You: Flip Bea's Station: Target Ann: Flip Bea's Station")).toBe(
      "You: Flip Bea's Station",
    );
    expect(button("Look at Bea's hand")).toBe("Look at Bea's hand");
  });
});

describe("Flip decisions", () => {
  const named = (cardId: string) => {
    const { base } = player(1);
    return { base: { ...base, station: { ...base.station, cardId, side: "named" as const } } };
  };
  /** Ann, Bea with a named Station up, Cal, Dee. */
  const players = [
    player(0),
    player(1, { ...named("stn-selene-labs") }),
    player(2, { name: "Cal" }),
    player(3, { name: "Dee" }),
  ];
  const all = [0, 1, 2, 3];
  /** The engine's options: every set of Stations that `keep` lets through, by bitmask. */
  const sets = (keep: (size: number) => boolean) =>
    Array.from({ length: 2 ** all.length }, (_, mask) => {
      const seats = all.filter((seat) => (mask & (1 << seat)) !== 0);
      const names = seats.map((seat) => `Player ${String(seat + 1)}'s Station`);
      const label = seats.length === 0 ? "Flip no Stations" : `Flip ${names.join(", ")}`;
      return { id: String(mask), label, seats };
    }).filter(({ seats }) => keep(seats.length));
  const flip = (
    options: Extract<Pending, { options: unknown }>["options"],
    over: Partial<GameView> = {},
    id = "flip",
  ) => view({ players, pending: { id, seat: 0, kind: "flip", options }, ...over });

  const bar = () => within(screen.getByRole("region", { name: "Your decision" }));
  const barButtons = () => bar().queryAllByRole<HTMLButtonElement>("button");
  const asks = () =>
    screen.getByRole("region", { name: "Your decision" }).querySelector("p")?.textContent;
  /** The button of a Station, whose name goes on with the side that shows and the side it turns to. */
  const station = (name: string) =>
    screen.getByRole<HTMLButtonElement>("button", {
      name: new RegExp(`^(You: )?${name}: .+ → .+`),
    });
  const press = (name: string) => {
    fireEvent.click(station(name));
  };

  test("one Station: the panel sends at once and the bar has no button", () => {
    const onDecide = mount(flip(sets((size) => size === 1)));
    expect(asks()).toBe("Flip Stations. Choose a Station. Use the highlighted player panels.");
    expect(barButtons()).toHaveLength(0);
    const bea = station("Flip Bea's Station");
    expect(bea.hasAttribute("aria-pressed")).toBe(false);
    fireEvent.click(bea);
    expect(onDecide.mock.calls).toEqual([["flip", "2"]]);
  });

  test("each panel says whose Station it is and what it turns to", () => {
    mount(flip(sets((size) => size === 1)));
    const labs = station("Flip Bea's Station");
    expect(labs.textContent).toBe("Flip Bea's Station Selene Labs → Terran Outpost");
    expect(labs.getAttribute("aria-label")).toBe(
      "Flip Bea's Station: Selene Labs → Terran Outpost",
    );
    const side = "Terran Outpost → hidden side";
    expect(station("Flip Cal's Station").textContent).toBe(`Flip Cal's Station ${side}`);
  });

  test("your own hidden side is named to you, and an opponent's once it was seen", () => {
    const back = (seat: number, cardId: string | null, name: string) => {
      const { base } = player(seat);
      return player(seat, {
        name,
        base: { ...base, station: { ...base.station, named: cardId } },
      });
    };
    mount(
      flip(
        sets((size) => size === 1).filter(({ seats }) => seats[0] < 3),
        {
          players: [
            back(0, "stn-shackleton", "Ann"),
            back(1, "stn-imbrium", "Bea"),
            back(2, null, "Cal"),
          ],
        },
      ),
    );
    expect(station("Flip Ann's Station").textContent).toContain("Terran Outpost → Shackleton");
    expect(station("Flip Bea's Station").textContent).toContain("Terran Outpost → Imbrium");
    expect(station("Flip Cal's Station").textContent).toContain("Terran Outpost → hidden side");
  });

  test("exactly two: the bar waits for a pair, names it and sends it", () => {
    const onDecide = mount(flip(sets((size) => size === 2)));
    expect(asks()).toBe("Flip Stations. Choose two.");
    expect(barButtons().map(({ textContent }) => textContent)).toEqual(["Choose two Stations"]);
    expect(barButtons()[0].disabled).toBe(true);
    press("Bea's Station");
    expect(barButtons()[0].disabled).toBe(true);
    expect(barButtons()[0].textContent).toBe("Choose one more Station");
    expect(asks()).toBe("Flip Stations. Choose one more.");
    press("Cal's Station");
    // Both places are taken: only the two chosen can be pressed, to give one back.
    expect(
      ["Ann", "Bea", "Cal", "Dee"].map((name) => station(`${name}'s Station`).disabled),
    ).toEqual([true, false, false, true]);
    expect(barButtons()[0].disabled).toBe(false);
    expect(barButtons()[0].textContent).toBe("Flip Bea’s and Cal’s Stations");
    expect(asks()).toBe("Flip Stations. Two chosen.");
    press("Bea's Station");
    expect(asks()).toBe("Flip Stations. Choose one more.");
    expect(barButtons()[0].disabled).toBe(true);
    press("Ann's Station");
    expect(onDecide).not.toHaveBeenCalled();
    fireEvent.click(
      bar().getByRole("button", {
        name: "Flip your Station and Cal’s: Flip Ann's Station, Cal's Station",
      }),
    );
    expect(onDecide.mock.calls).toEqual([["flip", "5"]]);
  });

  test("any number: none is a choice, and from three on the count shows and the owners are read", () => {
    const none = mount(flip(sets(() => true)));
    expect(asks()).toBe("Flip Stations. You may choose none.");
    fireEvent.click(bar().getByRole("button", { name: "Flip no Stations" }));
    expect(none).toHaveBeenCalledExactlyOnceWith("flip", "0");
    cleanup();
    const three = mount(flip(sets(() => true)));
    press("Ann's Station");
    expect(barButtons()[0].textContent).toBe("Flip your Station");
    expect(
      bar().getByRole("button", { name: "Flip your Station: Flip Ann's Station" }),
    ).toBeTruthy();
    press("Cal's Station");
    press("Dee's Station");
    expect(
      ["Ann", "Bea", "Cal", "Dee"].map((name) =>
        station(`${name}'s Station`).getAttribute("aria-pressed"),
      ),
    ).toEqual(["true", "false", "true", "true"]);
    expect(barButtons()[0].textContent).toBe("Flip 3 Stations");
    fireEvent.click(
      bar().getByRole("button", {
        name: "Flip 3 Stations: Flip Ann's Station, Cal's Station, Dee's Station",
      }),
    );
    expect(three).toHaveBeenCalledExactlyOnceWith("flip", "13");
  });

  test("one or two but not none: nothing chosen is no answer", () => {
    const onDecide = mount(flip(sets((size) => size === 1 || size === 2)));
    expect(asks()).toBe("Flip Stations. Choose Stations.");
    expect(barButtons()[0].disabled).toBe(true);
    expect(barButtons()[0].textContent).toBe("Choose Stations");
    press("Cal's Station");
    fireEvent.click(bar().getByRole("button", { name: "Flip Cal’s Station" }));
    expect(onDecide.mock.calls).toEqual([["flip", "4"]]);
  });

  test("a pair that no option Flips cannot be sent, and an offered pair sends its own id", () => {
    const pairs = sets((size) => size === 2).filter(({ id }) => id === "3" || id === "6");
    expect(pairs.map(({ seats }) => seats)).toEqual([
      [0, 1],
      [1, 2],
    ]);
    const onDecide = mount(flip(pairs));
    press("Ann's Station");
    press("Cal's Station");
    expect(barButtons()[0].disabled).toBe(true);
    fireEvent.click(barButtons()[0]);
    expect(onDecide).not.toHaveBeenCalled();
    press("Ann's Station");
    press("Bea's Station");
    fireEvent.click(barButtons()[0]);
    expect(onDecide.mock.calls).toEqual([["flip", "6"]]);
  });

  test.each([
    ["no seats", {}],
    ["seats that are not a list", { seats: "1" }],
    ["seats that are not numbers", { seats: [1, "2"] }],
    ["a seat that is not in the game", { seats: [9] }],
  ])("an option with %s is a button of its own, never the empty choice", (_name, seats) => {
    const odd = { id: "odd", label: "Flip what Player 2 says", ...seats };
    const pair = sets((size) => size === 2);
    const onDecide = mount(flip([odd, ...pair]));
    expect(barButtons().map(({ textContent, disabled }) => [textContent, disabled])).toEqual([
      ["Choose two Stations", true],
      ["Flip what Bea says", false],
    ]);
    fireEvent.click(bar().getByRole("button", { name: "Flip what Bea says" }));
    expect(onDecide.mock.calls).toEqual([["flip", "odd"]]);
  });

  test("with no option that names Stations every option is a button in the bar", () => {
    mount(flip([{ id: "a", label: "Flip it" }]));
    expect(asks()).toBe("Flip Stations. Choose which Stations.");
    expect(barButtons().map(({ textContent }) => textContent)).toEqual(["Flip it"]);
  });

  test("the next decision starts with no Station chosen", () => {
    const state = (id: string): GameState => {
      const next = flip(
        sets(() => true),
        {},
        id,
      );
      return { game: "g1", seq: 1, view: next, events: [], log: [] };
    };
    const props = { onDecide: vi.fn(), leaving: { disabled: false, leave: vi.fn() } };
    const { rerender } = render(createElement(Table, { game: state("f1"), ...props }));
    press("Bea's Station");
    rerender(createElement(Table, { game: state("f2"), ...props }));
    expect(station("Bea's Station").getAttribute("aria-pressed")).toBe("false");
    expect(barButtons()[0].textContent).toBe("Flip no Stations");
  });
});

describe("Player names on every other control", () => {
  const options = [{ id: "x", label: "Take it from Player 2", card: "c-1" }];
  const named = "Take it from Bea";

  test.each([
    ["main_action", named],
    ["choose_one", named],
    // The words of the card's tag come first.
    ["discard", `Discard: ${named}`],
    ["something_new", named],
  ])("%s", (kind, name) => {
    const onDecide = mount(withPending({ id: "d", seat: 0, kind, options }));
    fireEvent.click(screen.getByRole("button", { name }));
    expect(onDecide).toHaveBeenCalledWith("d", "x");
  });

  test("an option that nothing on the table carries", () => {
    const onDecide = mount(
      withPending({
        id: "d",
        seat: 0,
        kind: "discard",
        options: [{ ...options[0], card: "gone" }],
      }),
    );
    const bar = screen.getByRole("region", { name: "Your decision" });
    fireEvent.click(within(bar).getByRole("button", { name: named }));
    expect(onDecide).toHaveBeenCalledWith("d", "x");
  });
});

describe("Two players with one name", () => {
  const players = [player(0), player(1, { name: "Bot 3" }), player(2, { name: "Bot 3" })];

  test("counters, targets and the log tell them apart, and the option ids stay", () => {
    const gameView = view({
      players,
      pending: {
        id: "steal",
        seat: 0,
        kind: "target",
        options: [1, 2].map((seat) => ({
          id: String(seat),
          label: `Steal from Player ${String(seat + 1)}`,
          target: seat,
        })),
      },
    });
    const log = ["Player 2 drew a card.", "Player 3 drew a card."];
    const game: GameState = { game: "g1", seq: 1, view: gameView, events: [], log };
    for (const seat of [1, 2]) {
      cleanup();
      const onDecide = vi.fn();
      render(
        createElement(Table, { game, onDecide, leaving: { disabled: false, leave: vi.fn() } }),
      );
      const name = `Steal from Bot 3 (seat ${String(seat + 1)})`;
      fireEvent.click(screen.getByRole("button", { name }));
      expect(onDecide.mock.calls).toEqual([["steal", String(seat)]]);
    }
    expect(screen.getByRole("group", { name: "Bot 3 (seat 2)" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Ann (you)" })).toBeTruthy();
    const lines = within(screen.getByRole("region", { name: "Log" })).getAllByRole("listitem");
    expect(lines.map((line) => line.textContent)).toEqual([
      "Bot 3 (seat 2) drew a card.",
      "Bot 3 (seat 3) drew a card.",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "View Bot 3 (seat 3)'s Base" }));
    expect(screen.getByRole("heading", { name: "Bot 3 (seat 3)'s Base" })).toBeTruthy();
  });

  test("the result names the winner by seat", () => {
    mount(view({ players, result: { reason: "victory", winners: [2], scores: [1, 2, 6] } }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/Bot 3 \(seat 3\) wins/)).toBeTruthy();
  });
});

test("a watcher who looks at another Base follows the decider again after that decision", () => {
  const players = ["Ann", "Bea", "Cy"].map((name, seat) => player(seat, { name }));
  const watching = (seat: number, kind: string, events: number) => {
    const text = "Player 1 drew a card.";
    const game: GameState = {
      game: "g1",
      seq: 1,
      view: view({ you: null, hand: [], players, pending: { seat, kind } }),
      events: [],
      history: Array.from({ length: events }, () => ({
        type: "turn_started" as const,
        seat: 0,
        turn: 1,
        text,
      })),
      log: [],
    };
    return createElement(Table, {
      game,
      onDecide: vi.fn(),
      leaving: { disabled: false, leave: vi.fn() },
    });
  };
  const { rerender } = render(watching(0, "agent", 1));
  const shown = () => {
    const base = screen.getByRole("region", { name: "Base" });
    return within(base).getByRole("heading").textContent;
  };
  const lookAtCy = () => {
    fireEvent.click(screen.getByRole("button", { name: "View Cy's Base" }));
    expect(shown()).toBe("Cy's Base");
  };
  expect(shown()).toBe("Ann's Base");
  lookAtCy();
  // The decision is still open: only somebody's connection changed.
  rerender(watching(0, "agent", 1));
  expect(shown()).toBe("Cy's Base");
  // Ann decides again, and it is the same kind.
  rerender(watching(0, "agent", 2));
  expect(shown()).toBe("Ann's Base");
  lookAtCy();
  rerender(watching(1, "agent", 3));
  expect(shown()).toBe("Bea's Base");
});
