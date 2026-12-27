import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { GameState } from "../connection.ts";
import { tagShape } from "../cards/Tag.tsx";
import { player, view } from "../testing/view-fixture.ts";
import { fanStep } from "./Hand.tsx";
import { HAND_CARD_WIDTH } from "./sizing.ts";
import { Table } from "./Table.tsx";

type View = ReturnType<typeof view>;
type Pending = NonNullable<View["pending"]>;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount(gameView: View) {
  const onDecide = vi.fn();
  const game: GameState = { game: "g1", seq: 1, view: gameView, events: [], log: [] };
  render(createElement(Table, { game, onDecide, leaving: { disabled: false, leave: vi.fn() } }));
  return onDecide;
}

const ann = player(0);
const bea = player(1);
const supply = [
  { instance: "s-1", cardId: "mod-depot" },
  { instance: "s-2", cardId: "mod-depot" },
  { instance: "s-3", cardId: "mod-depot" },
];
const hand = [
  { instance: "h-1", cardId: "mod-depot" },
  { instance: "h-2", cardId: "mod-depot" },
  { instance: "h-3", cardId: "mod-depot" },
];

describe("Card decisions in the Supply", () => {
  test("D4: each Supply card an option names is a button with its label and presses that option", () => {
    const pending: Pending = {
      id: "d4",
      seat: 0,
      kind: "draft",
      options: [
        { id: "s-1", card: "s-1", label: "Draft Depot (first)" },
        { id: "s-3", card: "s-3", label: "Draft Depot (third)" },
      ],
    };
    const onDecide = mount(view({ players: [ann, bea], hand, supply, pending }));
    const region = screen.getByRole("region", { name: "Supply" });
    const buttons = within(region).getAllByRole("button");
    expect(buttons).toHaveLength(4);
    expect(within(region).getByRole("button", { name: "Draft Depot (first)" })).toBeTruthy();
    expect(within(region).getByRole("button", { name: "Draft Depot (third)" })).toBeTruthy();
    // The third Supply card is not offered: it keeps its card name and does not glow.
    expect(buttons[1]?.hasAttribute("data-decision-option")).toBe(false);

    fireEvent.click(within(region).getByRole("button", { name: "Draft Depot (third)" }));
    expect(onDecide).toHaveBeenCalledExactlyOnceWith("d4", "s-3");
    // The offered cards are not in the decision bar as well.
    const bar = screen.getByRole("region", { name: "Your decision" });
    expect(within(bar).queryAllByRole("button")).toHaveLength(0);
  });
});

describe("Card decisions in the hand", () => {
  test("a card is 110 px wide where nothing answers media queries", () => {
    vi.stubGlobal("matchMedia", undefined);
    mount(view({ players: [ann, bea], hand, supply }));
    const list = within(screen.getByRole("region", { name: "Your hand" })).getByRole("list");
    expect(list.style.height).toBe("220px");
  });

  test("D5: only your hand cards are buttons, and none while another seat decides", () => {
    const pending: Pending = {
      id: "d5",
      seat: 0,
      kind: "discard",
      options: hand.map((card) => ({
        id: card.instance,
        card: card.instance,
        label: `Discard ${card.instance}`,
      })),
    };
    const onDecide = mount(view({ players: [ann, bea], hand, supply, pending }));
    const mine = screen.getByRole("region", { name: "Your hand" });
    expect(within(mine).getByRole("button", { name: "Discard h-2" })).toBeTruthy();
    const supplyRegion = screen.getByRole("region", { name: "Supply" });
    expect(supplyRegion.querySelectorAll("[data-decision-option]")).toHaveLength(0);
    fireEvent.click(within(mine).getByRole("button", { name: "Discard h-2" }));
    expect(onDecide).toHaveBeenCalledExactlyOnceWith("d5", "h-2");
  });

  test("another seat's decision leaves no card an option button", () => {
    mount(view({ players: [ann, bea], hand, supply, pending: { seat: 1, kind: "discard" } }));
    expect(document.querySelectorAll("[data-decision-option]")).toHaveLength(0);
  });

  test("D1: playable Agents are buttons, other cards are not, and going on stays in the bar", () => {
    const pending: Pending = {
      id: "d1",
      seat: 0,
      kind: "agent",
      options: [
        { id: "h-2", card: "h-2", label: "Play Second, pay 2", price: 2 },
        { id: "go_on", label: "Go on to the Main Action" },
      ],
    };
    const goOn = mount(view({ players: [ann, bea], hand, supply, pending }));
    const mine = screen.getByRole("region", { name: "Your hand" });
    expect(mine.querySelectorAll("[data-decision-option]")).toHaveLength(1);
    expect(within(mine).getByRole("button", { name: "Play · 2: Play Second, pay 2" })).toBeTruthy();
    expect(within(mine).queryByRole("button", { name: "Go on to the Main Action" })).toBeNull();

    const bar = screen.getByRole("region", { name: "Your decision" });
    expect(within(bar).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(within(bar).getByRole("button", { name: "Go on to the Main Action" }));
    expect(goOn).toHaveBeenCalledExactlyOnceWith("d1", "go_on");

    // A decision is answered once, so the other answer needs a table of its own.
    cleanup();
    const play = mount(view({ players: [ann, bea], hand, supply, pending }));
    fireEvent.click(screen.getByRole("button", { name: "Play · 2: Play Second, pay 2" }));
    expect(play).toHaveBeenCalledExactlyOnceWith("d1", "h-2");
  });

  test("a Main Action box stays in the bar although its option names a card", () => {
    const pending: Pending = {
      id: "d2",
      seat: 0,
      kind: "main_action",
      options: [{ id: "station-0:0", card: "station-0", box: 0, label: "Terran Outpost: Draw" }],
    };
    mount(view({ players: [ann, bea], hand, pending }));
    const bar = screen.getByRole("region", { name: "Your decision" });
    expect(within(bar).getByRole("button", { name: "Terran Outpost: Draw" })).toBeTruthy();
    expect(document.querySelectorAll("[data-decision-option]")).toHaveLength(0);
  });
});

describe("Card tags", () => {
  /** The tag drawn on each card of a region by instance, null without one. */
  const tags = (region: string) =>
    [
      ...screen.getByRole("region", { name: region }).querySelectorAll<HTMLElement>("[data-card]"),
    ].map((card) => [card.dataset.card, card.querySelector("[data-tag]")?.textContent ?? null]);

  test("an Agent says what it costs, free ones too; one without an option says nothing", () => {
    const four = [...hand, { instance: "h-4", cardId: "mod-depot" }];
    const onDecide = mount(
      view({
        players: [ann, bea],
        hand: four,
        pending: {
          id: "d1",
          seat: 0,
          kind: "agent",
          options: [
            { id: "h-1", card: "h-1", label: "Play Depot, pay 2", price: 2 },
            { id: "h-2", card: "h-2", label: "Play Depot, pay 0", price: 0 },
            // A price that is missing or no number is not shown as zero.
            { id: "h-4", card: "h-4", label: "Play Depot, pay 7", price: "7" },
            { id: "go_on", label: "Go on to the Main Action" },
          ],
        },
      }),
    );
    expect(tags("Your hand")).toEqual([
      ["h-1", "Play · 2"],
      ["h-2", "Play · 0"],
      ["h-3", null],
      ["h-4", "Play"],
    ]);
    // The button's name begins with what the tag shows, and two equal cards keep their own option.
    const paid = screen.getByRole("button", { name: "Play · 2: Play Depot, pay 2" });
    expect(paid.querySelector("[data-tag]")?.getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Play · 0: Play Depot, pay 0" }));
    expect(onDecide).toHaveBeenCalledExactlyOnceWith("d1", "h-2");
  });

  test.each([
    ["draft", "Supply", supply, "Draft"],
    ["resell", "Supply", supply, "Resell"],
    ["discard", "Your hand", hand, "Discard"],
  ])("%s without a price is the verb alone", (kind, region, cards, verb) => {
    const options = cards.map(({ instance }) => ({
      id: instance,
      card: instance,
      label: `${verb} ${instance}`,
    }));
    mount(
      view({ players: [ann, bea], hand, supply, pending: { id: "d", seat: 0, kind, options } }),
    );
    expect(tags(region)).toEqual(cards.map(({ instance }) => [instance, verb]));
  });

  test("in a Draft where one card has a price the free ones say 0", () => {
    const five = [
      ...supply,
      { instance: "s-4", cardId: "inf-quarantine" },
      { instance: "s-5", cardId: "agt-investor" },
    ];
    const options = five.map(({ instance }, at) => ({
      id: instance,
      card: instance,
      label: `Draft ${instance}`,
      // A price that is no number is unknown, not zero, and so is an Influence without one.
      ...[{ price: 3 }, {}, { price: "7" }, {}, {}][at],
    }));
    const pending = { id: "d4", seat: 0, kind: "draft", options };
    mount(view({ players: [ann, bea], supply: five, pending }));
    expect(tags("Supply")).toEqual([
      ["s-1", "Draft · 3"],
      ["s-2", "Draft · 0"],
      ["s-3", "Draft"],
      ["s-4", "Draft"],
      ["s-5", "Draft · 0"],
    ]);
  });

  test("a Resell shows no number, because it earns a Credit", () => {
    const options = [{ id: "s-1", card: "s-1", label: "Resell Depot", price: 1 }];
    mount(
      view({
        players: [ann, bea],
        supply,
        pending: { id: "d8", seat: 0, kind: "resell", options },
      }),
    );
    expect(tags("Supply")[0]).toEqual(["s-1", "Resell"]);
  });

  test("the next decision never shows the price of the one before, and a watcher sees no tag", () => {
    const asked = (id: string, extra: object): Pending => ({
      id,
      seat: 0,
      kind: "agent",
      options: [{ id: "h-1", card: "h-1", label: "Play Depot", ...extra }],
    });
    const show = (gameView: View) =>
      createElement(Table, {
        game: { game: "g1", seq: 1, view: gameView, events: [], log: [] },
        onDecide: vi.fn(),
        leaving: { disabled: false, leave: vi.fn() },
      });
    const { rerender } = render(show(view({ hand, pending: asked("a", { price: 2 }) })));
    expect(tags("Your hand")[0]).toEqual(["h-1", "Play · 2"]);
    rerender(show(view({ hand, pending: asked("b", {}) })));
    expect(tags("Your hand")[0]).toEqual(["h-1", "Play"]);
    rerender(show(view({ hand, pending: { seat: 1, kind: "agent" } })));
    expect(document.querySelectorAll("[data-tag]")).toHaveLength(0);
  });

  test("the tag is one line, two short lines, or a strip, by the room its card has", () => {
    const shapes = (tag: Parameters<typeof tagShape>[0], checked = false) =>
      [110, 64, 44, 30, 18].map((room) => tagShape(tag, checked, room));
    expect(shapes({ verb: "Play", price: 2 })).toEqual(["line", "line", "line", "strip", "strip"]);
    expect(shapes({ verb: "Draft", price: 3 })).toEqual([
      "line",
      "line",
      "stack",
      "strip",
      "strip",
    ]);
    expect(shapes({ verb: "Resell" })).toEqual(["line", "line", "line", "strip", "strip"]);
    expect(shapes({ verb: "Discard" })).toEqual(["line", "line", "strip", "strip", "strip"]);
    expect(shapes({ verb: "Build", price: 12 }, true)).toEqual([
      "line",
      "stack",
      "strip",
      "strip",
      "strip",
    ]);
  });

  test("a tag that hangs over a card of the hand has a shorter line before it takes two", () => {
    const shapes = (tag: Parameters<typeof tagShape>[0], checked = false) =>
      [54, 46, 40, 18].map((room) => tagShape(tag, checked, room, true));
    expect(shapes({ verb: "Play", price: 12 })).toEqual(["line", "tight", "stack", "strip"]);
    expect(shapes({ verb: "Build", price: 12 })).toEqual(["line", "tight", "stack", "strip"]);
    expect(shapes({ verb: "Discard" })).toEqual(["line", "tight", "strip", "strip"]);
    // Its check mark lies at the foot of the card and takes no width.
    expect(shapes({ verb: "Build", price: 12 }, true)).toEqual(["line", "tight", "stack", "strip"]);
  });

  test("in a crowded hand every card but the last, which nothing covers, has a strip", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(405);
    const ten = Array.from({ length: 10 }, (_, index) => ({
      instance: `h-${String(index)}`,
      cardId: "mod-depot",
    }));
    const options = ten.map(({ instance }) => ({ id: instance, card: instance, label: instance }));
    mount(view({ hand: ten, pending: { id: "d5", seat: 0, kind: "discard", options } }));
    const shapes = [...document.querySelectorAll<HTMLElement>("[data-tag]")].map(
      (tag) => tag.dataset.tag,
    );
    expect(shapes).toEqual([...Array.from({ length: 9 }, () => "strip"), "line"]);
  });
});

describe("Hand layout", () => {
  test("a hand of 12 stays inside the hand region at 1280 wide", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
    const twelve = Array.from({ length: 12 }, (_, index) => ({
      instance: `h-${String(index)}`,
      cardId: "mod-depot",
    }));
    mount(view({ players: [ann, bea], hand: twelve }));
    const mine = screen.getByRole("region", { name: "Your hand" });
    const slots = [...mine.querySelectorAll("li")];
    expect(slots).toHaveLength(12);
    const lefts = slots.map((slot) => Number.parseFloat(slot.style.left));
    for (const left of lefts) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + HAND_CARD_WIDTH).toBeLessThanOrEqual(1280);
    }
    expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
  });

  test("the fan overlaps only as much as it must", () => {
    expect(fanStep(1, 1280, 110)).toBe(0);
    expect(fanStep(3, 1280, 110)).toBe(118);
    expect(fanStep(12, 1280, 110)).toBeCloseTo((1280 - 110) / 11);
    expect(fanStep(12, 1280, 110)).toBeLessThan(110);
    expect(fanStep(12, 100, 110)).toBe(0);
  });
});
