import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import type { GameState } from "../connection.ts";
import { Table } from "../table/Table.tsx";
import { player, view } from "../testing/view-fixture.ts";
import { FLOAT_MS } from "./credits.ts";
import { FANCY_MS } from "./flight.ts";
import { RING_MS } from "./landing.ts";
import { STEP_MS } from "./queue.ts";
import { listen, resetNews } from "../scene/news.ts";
import { SWEEP_MS } from "./rhythm.ts";
import { BOLT_MS, STAMP_MS } from "./setpieces.ts";
import { fancyWanted, resetSwitches, setFancyWanted } from "./switches.ts";

type Events = GameState["events"];

/** A scene that hears nothing. */
const DEAF = { light() {}, plateau() {}, ring() {}, land() {} };

let reduced = false;

beforeEach(() => {
  vi.useFakeTimers();
  reduced = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduced && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  resetSwitches();
  resetNews();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const table = view({ players: [player(0), player(1)] });
const paid = (seat: number, delta: number): Events[number] => ({
  type: "credits_changed",
  seat,
  delta,
  credits: 3 + delta,
  text: "",
});

function game(gameView: GameView, events: Events, seq: number, restored = false): GameState {
  return { game: "g1", seq, view: gameView, events, restored, log: [], history: events };
}

function mount(first: Events = []) {
  const props = { onDecide: vi.fn(), leaving: { disabled: false, leave: vi.fn() } };
  const drawn = render(createElement(Table, { game: game(table, first, 1), ...props }));
  let seq = 1;
  const update = (events: Events, restored = false, next = table) => {
    seq += 1;
    drawn.rerender(createElement(Table, { game: game(next, events, seq, restored), ...props }));
  };
  return { update, unmount: drawn.unmount };
}

const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const floats = () => [...document.querySelectorAll<HTMLElement>("[data-credit-float]")];
const layer = () => document.querySelector<HTMLElement>("[data-moments]");

describe("Moments", () => {
  beforeEach(() => {
    setFancyWanted(true);
  });

  test("credits that a player pays fall from that player's counters as a number with its sign", () => {
    const { update } = mount();
    update([paid(1, -2)]);
    pass(0);
    expect(floats().map((float) => [float.dataset["creditFloat"], float.textContent])).toEqual([
      ["1", "−2"],
    ]);
    pass(FLOAT_MS);
    expect(floats()).toEqual([]);
  });

  test("the layer takes no press and no screen reader sees it", () => {
    const { update } = mount();
    update([paid(0, 1)]);
    pass(0);
    expect(layer()?.getAttribute("aria-hidden")).toBe("true");
    expect(layer()?.style.pointerEvents).toBe("none");
    expect(layer()?.parentElement).toBe(document.body);
  });

  test("the moments of one update start one after another", () => {
    const { update } = mount();
    update([paid(0, -1), paid(1, 2)]);
    pass(0);
    expect(floats().map((float) => float.textContent)).toEqual(["−1"]);
    pass(STEP_MS);
    expect(floats().map((float) => float.textContent)).toEqual(["−1", "+2"]);
  });

  test("the first render shows no moment, and neither does a restored history", () => {
    const { update } = mount([paid(0, 1)]);
    pass(STEP_MS);
    expect(floats()).toEqual([]);
    update([paid(0, 1), paid(1, 1)], true);
    pass(STEP_MS * 3);
    expect(floats()).toEqual([]);
  });

  test("an event with no moment starts nothing", () => {
    const { update } = mount();
    update([{ type: "game_started", seats: 2, startingSeat: 0, text: "" }]);
    pass(STEP_MS);
    expect(layer()).toBeNull();
  });

  test("with fancy visuals switched off nothing is shown", () => {
    setFancyWanted(false);
    const { update } = mount();
    update([paid(0, 1)]);
    pass(STEP_MS);
    expect(layer()).toBeNull();
  });

  test("where the system asks for less motion nothing is shown", () => {
    reduced = true;
    const { update } = mount();
    update([paid(0, 1)]);
    pass(STEP_MS);
    expect(layer()).toBeNull();
  });

  test("switching fancy visuals off ends the moments that run and those that wait", () => {
    const { update } = mount();
    update([paid(0, -1), paid(1, 2)]);
    pass(0);
    expect(floats()).toHaveLength(1);
    act(() => {
      setFancyWanted(false);
    });
    expect(layer()).toBeNull();
    pass(STEP_MS * 2);
    expect(floats()).toEqual([]);
  });

  test("leaving the table takes the layer away", () => {
    const { update, unmount } = mount();
    update([paid(0, -1), paid(1, 2)]);
    pass(0);
    unmount();
    expect(layer()).toBeNull();
    pass(STEP_MS * 2);
    expect(floats()).toEqual([]);
  });
});

describe("The Fancy visuals switch", () => {
  const settings = () => {
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    return within(screen.getByRole("group", { name: "Settings" }));
  };

  test("is on at first: a moment is shown", () => {
    const { update } = mount();
    update([paid(0, 1)]);
    pass(0);
    expect(floats()).toHaveLength(1);
  });

  test("switches the moments off and on during a game, and the browser keeps the choice", () => {
    const { update } = mount();
    const fancy = settings().getByRole("switch", { name: "Fancy visuals" });
    expect(fancy).toHaveProperty("checked", true);
    update([paid(0, 1)]);
    pass(0);
    expect(floats()).toHaveLength(1);
    fireEvent.click(fancy);
    expect(fancy).toHaveProperty("checked", false);
    expect(fancyWanted()).toBe(false);
    expect(window.localStorage.getItem("lunar-base.fancy")).toBe("off");
    expect(layer()).toBeNull();
    fireEvent.click(fancy);
    expect(window.localStorage.getItem("lunar-base.fancy")).toBe("on");
  });

  test("the settings close at Escape, at a second press and at a press elsewhere", () => {
    mount();
    const button = screen.getByRole("button", { name: "Settings" });
    const open = () => screen.queryByRole("group", { name: "Settings" }) !== null;
    fireEvent.click(button);
    expect([open(), button.getAttribute("aria-expanded")]).toEqual([true, "true"]);
    fireEvent.keyDown(window, { key: "Escape" });
    expect([open(), document.activeElement]).toEqual([false, button]);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(open()).toBe(false);
    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(open()).toBe(false);
  });

  test("off or on, a card slides to its place as it always did", () => {
    // jsdom has no layout: the Discard lies apart from everything else.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      return new DOMRect(this.closest('[data-pile="discard"]') === null ? 0 : 500, 20, 110, 220);
    });
    const discarded: Events = [
      { type: "card_discarded", seat: 0, card: { instance: "c-1", cardId: "mod-depot" }, text: "" },
    ];
    const after = view({ players: [player(0), player(1)], hand: [], discardCount: 1 });
    for (const fancy of [false, true]) {
      setFancyWanted(fancy);
      const { update, unmount } = mount();
      update(discarded, false, after);
      expect(document.querySelector("[data-motion-ghost]")).not.toBeNull();
      unmount();
    }
  });

  test("is off and says why where the system asks for less motion", () => {
    reduced = true;
    mount();
    setFancyWanted(true);
    const fancy = settings().getByRole("switch", { name: /^Fancy visuals/ });
    expect(fancy).toHaveProperty("checked", false);
    expect(fancy).toHaveProperty("disabled", true);
    expect(fancy.getAttribute("aria-describedby")).not.toBeNull();
    expect(screen.getByText("Off: your system asks for less motion")).toBeTruthy();
  });
});

test("the number of a gain starts over the player's credits, clear of the total", () => {
  setFancyWanted(true);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return this.matches("[data-credits]")
      ? new DOMRect(40, 60, 20, 20)
      : new DOMRect(0, 0, 400, 300);
  });
  const { update } = mount();
  update([paid(1, 2)]);
  pass(0);
  expect([floats()[0]?.style.left, floats()[0]?.style.top]).toEqual(["50px", "50px"]);
});

test("a ring opens around a Module that was built, and around the player's panel where its Base is not shown", () => {
  setFancyWanted(true);
  const built = (seat: number, instance: string): Events[number] => ({
    type: "module_built",
    seat,
    card: { instance, cardId: "mod-depot" },
    x: 1,
    y: 0,
    q: 1,
    cost: 2,
    text: "",
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return this.matches('[data-card="m-depot"]')
      ? new DOMRect(300, 200, 100, 200)
      : new DOMRect(10, 20, 400, 300);
  });
  const { update } = mount();
  // Ann's Module is drawn in her Base; Bea's Base is not the one shown.
  update([built(0, "m-depot"), built(1, "m-far")], false, view());
  pass(STEP_MS);
  const rings = [...document.querySelectorAll<HTMLElement>("[data-landing]")];
  expect(rings.map(({ style }) => [style.left, style.top, style.width])).toEqual([
    ["300px", "200px", "100px"],
    ["10px", "20px", "400px"],
  ]);
  pass(FANCY_MS + RING_MS);
  expect(document.querySelectorAll("[data-landing]")).toHaveLength(0);
});

describe("Coins", () => {
  const coins = () => document.querySelectorAll("[data-coin]");

  beforeEach(() => {
    setFancyWanted(true);
  });

  test("a coin flies for each credit, and at most six", () => {
    const { update } = mount();
    update([paid(1, -2)]);
    pass(0);
    expect(coins()).toHaveLength(2);
    update([paid(0, 9)]);
    pass(STEP_MS);
    expect(coins()).toHaveLength(2 + 6);
    expect(floats().map((float) => float.textContent)).toEqual(["−2", "+9"]);
  });

  test("stolen credits fly once, and both players get their number", () => {
    const { update } = mount();
    update([{ type: "credits_stolen", thief: 0, victim: 1, amount: 3, text: "" }]);
    pass(0);
    expect(coins()).toHaveLength(3);
    expect(floats().map((float) => [float.dataset["creditFloat"], float.textContent])).toEqual([
      ["1", "−3"],
      ["0", "+3"],
    ]);
  });
});

describe("What one player does to another", () => {
  const stamps = () =>
    [...document.querySelectorAll<HTMLElement>("[data-stamp]")].map((one) => one.textContent);
  const depot = { instance: "m-depot", cardId: "mod-depot" };

  beforeEach(() => {
    setFancyWanted(true);
  });

  test("a stolen Module flies from the victim, and the word says what happened", () => {
    const { update } = mount();
    update([{ type: "module_stolen", thief: 0, victim: 1, card: depot, text: "" }], false, view());
    pass(0);
    expect(stamps()).toEqual(["Stolen"]);
    const stolen = document.querySelector<HTMLImageElement>("[data-stolen]");
    expect(stolen?.getAttribute("src")).toContain("cards/w240/mod-depot.webp");
    expect(stolen?.alt).toBe("");
  });

  test("stolen credits are a theft, not a payment: the victim is marked", () => {
    const { update } = mount();
    update([{ type: "credits_stolen", thief: 0, victim: 1, amount: 2, text: "" }]);
    pass(0);
    expect(stamps()).toEqual(["Robbed"]);
    expect(document.querySelectorAll("[data-coin]")).toHaveLength(2);
  });

  test("a blocked action is stamped on the player whose action it was", () => {
    const { update } = mount();
    update([
      {
        type: "action_blocked",
        seat: 1,
        action: "steal_module",
        card: { instance: "i-1", cardId: "inf-terran-embargo" },
        text: "",
      },
    ]);
    pass(0);
    expect(stamps()).toEqual(["Blocked"]);
  });

  test("where the card that guards is on the table, the action flies at it, meets a shield and is thrown back", () => {
    const { update } = mount();
    const guard = document.createElement("span");
    guard.dataset["card"] = "i-1";
    document.querySelector('[data-layout="picture"]')?.append(guard);
    update([
      {
        type: "action_blocked",
        seat: 1,
        action: "steal_module",
        card: { instance: "i-1", cardId: "inf-terran-embargo" },
        text: "",
      },
    ]);
    pass(0);
    expect(document.querySelectorAll("[data-bolt]")).toHaveLength(2);
    expect(document.querySelector("[data-shield]")).not.toBeNull();
    expect(document.querySelector("[data-contact]")).not.toBeNull();
    // The word comes when the action has been thrown back.
    expect(stamps()).toEqual(["Blocked"]);
    pass(BOLT_MS + STAMP_MS + 200);
    expect(layer()?.childElementCount ?? 0).toBe(0);
  });

  test("exchanged Stations cross between the two players", () => {
    const { update } = mount();
    update([{ type: "stations_exchanged", seats: [0, 1], text: "" }]);
    pass(0);
    expect(
      [...document.querySelectorAll<HTMLElement>("[data-swap]")].map((one) => one.dataset["swap"]),
    ).toEqual(["0", "1"]);
    expect(stamps()).toEqual(["Exchanged", "Exchanged"]);
  });

  test("a look at a hand marks the player whose hand it is, and shows no card", () => {
    const { update } = mount();
    update([{ type: "hand_seen", looker: 1, opponent: 0, text: "" }]);
    pass(0);
    expect(stamps()).toEqual(["Hand seen"]);
    expect(document.querySelector("[data-moments] img")).toBeNull();
  });
});

describe("The rhythm of the game and its end", () => {
  const stamps = () =>
    [...document.querySelectorAll<HTMLElement>("[data-stamp]")].map((one) => one.dataset["stamp"]);

  test("a band of light crosses the panel of the player whose turn starts", () => {
    const { update } = mount();
    update([{ type: "turn_started", seat: 1, turn: 4, text: "" }]);
    pass(0);
    expect(document.querySelectorAll("[data-sweep]")).toHaveLength(1);
    pass(SWEEP_MS);
    expect(document.querySelector("[data-sweep]")).toBeNull();
  });

  test("a shuttle comes down to each player it pays, with the coins", () => {
    const { update } = mount();
    update([
      {
        type: "shuttles_arrived",
        seat: 0,
        turn: 6,
        gains: [
          { seat: 0, delta: 2, credits: 5 },
          { seat: 1, delta: 0, credits: 3 },
        ],
        text: "",
      },
    ]);
    pass(0);
    expect(
      [...document.querySelectorAll<HTMLElement>("[data-shuttle]")].map(
        (one) => one.dataset["shuttle"],
      ),
    ).toEqual(["0"]);
    expect(document.querySelectorAll("[data-coin]")).toHaveLength(2);
  });

  test("a shuttle lands in the scene for each player the shuttles pay", () => {
    const landed: string[] = [];
    const end = listen({ ...DEAF, land: () => landed.push("shuttle") });
    const { update } = mount();
    update([
      {
        type: "shuttles_arrived",
        seat: 0,
        turn: 6,
        gains: [
          { seat: 0, delta: 2, credits: 5 },
          { seat: 1, delta: 1, credits: 4 },
        ],
        text: "",
      },
    ]);
    pass(0);
    end();
    expect(landed).toEqual(["shuttle", "shuttle"]);
  });

  test("the table tells the scene how large your Base is, as it grows", () => {
    const { update } = mount();
    const heard: number[] = [];
    const end = listen({ ...DEAF, plateau: (_x, _y, size) => heard.push(size) });
    update([], false, view());
    end();
    expect(heard).toEqual([0, 1 / 12]);
  });

  test("the moonlight goes to the player whose turn starts, and a ring spreads where a Module lands", () => {
    const heard: string[] = [];
    const end = listen({
      ...DEAF,
      light: () => heard.push("light"),
      ring: () => heard.push("ring"),
    });
    const { update } = mount();
    update([
      { type: "turn_started", seat: 1, turn: 2, text: "" },
      {
        type: "module_built",
        seat: 0,
        card: { instance: "m-depot", cardId: "mod-depot" },
        x: 1,
        y: 0,
        q: 1,
        cost: 1,
        text: "",
      },
    ]);
    pass(STEP_MS);
    end();
    expect(heard).toEqual(["light", "ring"]);
  });

  test("a reshuffle flies at most six backs from the Discard to the Deck", () => {
    const { update } = mount();
    update([{ type: "deck_reshuffled", count: 31, text: "" }]);
    pass(0);
    const backs = [...document.querySelectorAll<HTMLImageElement>("[data-shuffled]")];
    expect(backs).toHaveLength(6);
    expect(backs[0]?.getAttribute("src")).toContain("cards/w240/back-deck.webp");
    expect(backs[0]?.alt).toBe("");
  });

  test("a player who reveals and wins has both words, one under the other", () => {
    const { update } = mount();
    update([
      { type: "influences_revealed", seat: 1, cards: [], text: "" },
      { type: "game_ended", reason: "victory", winners: [1], scores: [0, 1], text: "" },
    ]);
    pass(200);
    const marks = [...document.querySelectorAll<HTMLElement>("[data-stamp]")];
    expect(marks.map((one) => one.dataset["stamp"])).toEqual(["Revealed", "Winner"]);
    const [first, second] = marks.map((one) => Number.parseFloat(one.style.top));
    expect(second).toBeGreaterThan(first ?? Number.NaN);
  });

  test("over the result of the game the cheer is drawn, and after it the layer is under dialogs again", () => {
    const { update } = mount();
    const result = document.createElement("div");
    result.setAttribute("role", "dialog");
    result.setAttribute("aria-modal", "true");
    document.body.append(result);
    update([{ type: "game_ended", reason: "victory", winners: [1], scores: [0, 1], text: "" }]);
    // The first sparks come a timer after the moment.
    pass(100);
    expect(layer()?.style.zIndex).toBe("110");
    pass(4000);
    expect(layer()?.style.zIndex).toBe("30");
    result.remove();
  });

  test("with no dialog over the table the layer stays under where dialogs go", () => {
    const { update } = mount();
    update([{ type: "game_ended", reason: "victory", winners: [1], scores: [0, 1], text: "" }]);
    pass(0);
    expect(layer()?.style.zIndex).toBe("30");
  });

  test("a victory names each winner, and a game that a limit stopped names nobody", () => {
    const { update } = mount();
    update([{ type: "game_ended", reason: "victory", winners: [1], scores: [0, 1], text: "" }]);
    pass(0);
    expect(stamps()).toEqual(["Winner"]);
    pass(3000);
    update([{ type: "game_ended", reason: "step_limit", winners: [], scores: [0, 0], text: "" }]);
    pass(0);
    expect(stamps()).toEqual([]);
  });

  test("revealed Influences and the round of one more turn each are said in a word", () => {
    const { update } = mount();
    update([
      { type: "influences_revealed", seat: 1, cards: [], text: "" },
      { type: "extra_round_started", turns: 2, text: "" },
    ]);
    pass(STEP_MS);
    expect(stamps()).toEqual(["Revealed", "One more turn each"]);
  });
});
