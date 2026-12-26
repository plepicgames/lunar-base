import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import type { GameState } from "../connection.ts";
import { view } from "../testing/view-fixture.ts";
import { DESK_ARM_MS } from "./desk-choice.ts";
import { Table } from "./Table.tsx";

// A decision that a dialog answers can be set aside, to look at the table before the answer.

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Past the moment in which a pointer presses nothing in a dialog shown again. */
const wait = () => {
  act(() => {
    vi.advanceTimersByTime(DESK_ARM_MS + 1);
  });
};

const KINDS = ["choose_one", "defer", "defence", "order"] as const;
const calm = view({
  influencesInGame: ["Welfare"],
  supply: [{ instance: "s1", cardId: "agt-spybot-py" }],
  discardCount: 1,
  discard: [{ instance: "x1", cardId: "mod-fusion-reactor" }],
});
const ask = (kind: string, id = "d1"): GameView => ({
  ...calm,
  pending: {
    id,
    seat: 0,
    kind,
    options: [
      { id: "a", label: "First" },
      { id: "b", label: "Second" },
    ],
  },
});

/** Whatever opens to read, by the name of what is pressed, with the space bar if it says so. */
const READERS = [
  ["an Influence", "Welfare", false],
  ["a card of the log", "Underground Headquarters", false],
  ["the Discard pile", "View Discard pile", false],
  ["a card of the hand", "Depot", true],
  ["a card in Supply", "Spybot.py", true],
] as const;
const events = [
  {
    type: "module_built",
    seat: 1,
    card: { instance: "l1", cardId: "mod-underground-headquarters" },
    text: "Player 2 built Underground Headquarters.",
  },
] as unknown as GameState["events"];

/** The table with `first`, how to give it another view, and the choices it sent. */
function mount(first: GameView) {
  const onDecide = vi.fn();
  const table = (gameView: GameView, game: string) => (
    <Table
      game={{
        game,
        seq: 1,
        view: gameView,
        events: [],
        history: events,
        log: events.map(({ text }) => text),
      }}
      onDecide={onDecide}
      leaving={{ disabled: false, leave: vi.fn() }}
    />
  );
  const { rerender } = render(table(first, "g1"));
  return {
    sent: () => onDecide.mock.calls.map(([id, option]) => `${String(id)} ${String(option)}`),
    show: (gameView: GameView, game = "g1") => {
      rerender(table(gameView, game));
    },
  };
}

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => {
  fireEvent.click(button(name));
};
const hide = () => {
  press("Hide and look at the table");
};
const pressEscape = () => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
};
const dialog = () => screen.queryByRole("dialog");
const bar = () => screen.getByRole("region", { name: "Your decision" });
const isAside = () => {
  expect(dialog()).toBeNull();
  expect(button("Show choices")).toBeTruthy();
};

describe.each(KINDS)("%s set aside", (kind) => {
  test("leaves its sentence and one button in the bar, sends nothing, and opens again as before", () => {
    const { sent } = mount(ask(kind));
    const sentence = bar().querySelector("p")?.textContent;
    const entered = document.activeElement?.textContent;
    for (const away of [hide, pressEscape, hide]) {
      away();
      isAside();
      expect(bar().querySelector("p")?.textContent).toBe(sentence);
      expect(within(bar()).getAllByRole("button")).toEqual([button("Show choices")]);
      expect(button("Show choices").getAttribute("aria-haspopup")).toBe("dialog");
      expect(document.activeElement).toBe(button("Show choices"));
      press("Show choices");
      expect(dialog()?.contains(document.activeElement)).toBe(true);
      expect(document.activeElement?.textContent).toBe(entered);
      expect(screen.queryByRole("button", { name: "Show choices" })).toBeNull();
    }
    expect(sent()).toEqual([]);
    press("Second");
    expect(sent()).toEqual(["d1 b"]);
  });

  test("stays aside through updates of the same decision; the next one opens, of its kind too", () => {
    const { show } = mount(ask(kind));
    hide();
    show({ ...ask(kind), deck: 3 });
    isAside();
    show(ask(kind, "d2"));
    expect(dialog()).not.toBeNull();
    // The dialog stayed mounted from one decision to the next: Escape is for the later one.
    show(ask(kind, "d3"));
    pressEscape();
    isAside();
  });
});

test("the wide dialogs take the focus themselves again, the others give it to their first answer", () => {
  for (const kind of KINDS) {
    mount(ask(kind));
    hide();
    press("Show choices");
    const wide = kind === "order" || kind === "defence";
    expect(document.activeElement).toBe(wide ? dialog() : button("First"));
    cleanup();
  }
});

test("a click beside the dialog leaves it open", () => {
  mount(ask("defence"));
  fireEvent.click(dialog()?.parentElement ?? document.body);
  expect(dialog()).not.toBeNull();
});

test.each([
  ["waiting", { ...calm, pending: { seat: 1, kind: "main_action" } }],
  ["watching", { ...ask("defence"), you: null }],
  ["nothing pending", calm],
] as const)("%s ends it, also when the same decision comes back", (_, between) => {
  const { show } = mount(ask("defence"));
  hide();
  show(between);
  expect(screen.queryByRole("button", { name: "Show choices" })).toBeNull();
  show(ask("defence"));
  expect(dialog()).not.toBeNull();
});

const ended: GameView = {
  ...calm,
  result: { reason: "victory", winners: [1], scores: [0, 1] },
};

test("the result and a new game end it", () => {
  const { show } = mount(ask("order"));
  hide();
  show({ ...calm, result: { reason: "victory", winners: [1], scores: [0, 1] } });
  expect(dialog()?.getAttribute("aria-label")).toBe("Game result");
  expect(screen.queryByRole("button", { name: "Show choices" })).toBeNull();
  show(ask("order"), "g2");
  expect(dialog()).not.toBeNull();
});

test("a card opened to read while it is aside makes way for a new choice only", () => {
  const { show } = mount(ask("defence"));
  hide();
  press("Welfare");
  show({ ...ask("defence"), deck: 3 });
  expect(screen.getByRole("dialog", { name: "Welfare" })).toBeTruthy();
  pressEscape();
  isAside();
  press("Welfare");
  show(ask("defence", "d2"));
  expect(screen.getByRole("dialog").textContent).toContain("Defend against Agent");
});

describe.each(READERS)("%s, opened while a choice is aside,", (_, name, space) => {
  const read = () => {
    if (space) fireEvent.keyDown(button(name), { key: " " });
    else press(name);
    expect(dialog()).not.toBeNull();
  };

  test.each([
    [
      "the same choice shown again",
      () => {
        press("Show choices");
      },
    ],
    ["another choice in a dialog", undefined, ask("choose_one", "d2")],
    ["a decision that the table answers", undefined, ask("draft", "d2")],
    ["the result", undefined, ended],
  ] as const)("makes way for %s", (__, act, next?: GameView) => {
    const { show, sent } = mount(ask("defence"));
    hide();
    read();
    // An update of the same decision leaves it.
    show({ ...ask("defence"), deck: 3 });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    act?.();
    if (next !== undefined) show(next);
    const left = screen.queryAllByRole("dialog");
    expect(left).toHaveLength(next?.pending?.kind === "draft" ? 0 : 1);
    if (left.length > 0) expect(left[0].contains(document.activeElement)).toBe(true);
    expect(left.map((open) => within(open).queryByRole("button", { name: "Close" }))).toEqual(
      left.map(() => null),
    );
    expect(sent()).toEqual([]);
  });
});

const rest = (name: string, ms: number) => {
  fireEvent.pointerEnter(button(name), { pointerType: "mouse" });
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const names = () =>
  screen
    .queryAllByRole("dialog")
    .map((open) => within(open).getAllByRole("heading")[0].textContent);

test.each([
  [
    "the space bar",
    () => {
      button("Depot").focus();
      fireEvent.keyDown(button("Depot"), { key: " " });
    },
  ],
  ["a hover", () => rest("Depot", 500)],
] as const)("Escape closes Help alone over a card opened by %s, then the card", (_, open) => {
  mount(calm);
  open();
  expect(names()).toEqual(["Depot"]);
  const had = document.activeElement;
  fireEvent.keyDown(had ?? document.body, { key: "?" });
  expect(names()).toEqual(["Depot", "Rulebook help"]);
  pressEscape();
  expect(names()).toEqual(["Depot"]);
  expect(document.activeElement).toBe(had);
  pressEscape();
  expect(names()).toEqual([]);
  expect(document.activeElement).toBe(button("Depot"));
});

test.each([
  ["a decision that the table answers", ask("draft", "d2")],
  ["a choice in a dialog", ask("choose_one", "d2")],
  ["the result", ended],
] as const)("a hover or a held touch that waits does not open over %s", (_, next) => {
  for (const wait of [
    () => rest("Depot", 400),
    () => fireEvent.pointerDown(button("Depot"), { pointerType: "touch" }),
  ]) {
    const { show } = mount(calm);
    wait();
    show(next);
    const open = screen.queryAllByRole("dialog").length;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryAllByRole("dialog")).toHaveLength(open);
    expect(document.querySelector("[data-zoom-card] + [role=dialog]")).toBeNull();
    cleanup();
  }
});

test("a card read by hover and then by the space bar gives the focus back to the card", () => {
  mount(calm);
  rest("Depot", 500);
  button("Depot").focus();
  fireEvent.keyDown(button("Depot"), { key: " " });
  expect(dialog()?.getAttribute("aria-modal")).toBe("true");
  expect(document.activeElement).toBe(dialog());
  // The mouse on the card under it does not turn it back into a view that a hover opened.
  rest("Depot", 500);
  expect(dialog()?.getAttribute("aria-modal")).toBe("true");
  pressEscape();
  expect(dialog()).toBeNull();
  expect(document.activeElement).toBe(button("Depot"));
});

// Safari gives a pressed button no focus; neither does this click.
test("every card opened by a press gives the focus back to what was pressed", () => {
  const { station } = calm.players[0].base;
  const base = { ...calm.players[0].base, station: { ...station, named: "stn-shackleton" } };
  mount({
    ...calm,
    supply: [{ instance: "s1", cardId: "ks-inf-moonstone-cops" }],
    players: [{ ...calm.players[0], base }, ...calm.players.slice(1)],
  });
  for (const name of [
    "Welfare",
    /^Read Moonstone Cops/,
    "Underground Headquarters",
    "Look at the other side of your Station",
  ]) {
    const opener = screen
      .getAllByRole("button", { name })
      .filter((found) => found.dataset["zoomCard"] === undefined)[0];
    fireEvent.click(opener);
    expect(dialog()?.contains(document.activeElement)).toBe(true);
    pressEscape();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  }
});

test("Escape in the Discard pile closes the reader of a card, by hover or space, before the pile", () => {
  mount(calm);
  press("View Discard pile");
  const card = () =>
    within(screen.getByRole("dialog", { name: "Discard pile" })).getByRole("button", {
      name: "Fusion Reactor",
    });
  for (const open of [
    () => fireEvent.keyDown(card(), { key: " " }),
    () => fireEvent.pointerEnter(card(), { pointerType: "mouse" }),
  ]) {
    card().focus();
    open();
    wait();
    wait();
    expect(names()).toEqual(["Discard pile", "Fusion Reactor"]);
    pressEscape();
    expect(names()).toEqual(["Discard pile"]);
    expect(document.activeElement).toBe(card());
  }
  pressEscape();
  expect(names()).toEqual([]);
});

test("Help and Leave game stay open over a new choice, which waits under them", () => {
  for (const [opens, title] of [
    ["Help", "Rulebook help"],
    ["Leave game", "Leave game?"],
  ]) {
    const { show } = mount(ask("defence"));
    hide();
    press(opens);
    show(ask("defence", "d2"));
    const over = screen.getByRole("dialog", { name: title });
    expect(over.contains(document.activeElement)).toBe(true);
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    cleanup();
  }
});

test("Escape closes Help over the dialog, and the next one sets the dialog aside", () => {
  const { show } = mount(calm);
  press("Help");
  show(ask("choose_one"));
  expect(screen.getAllByRole("dialog")).toHaveLength(2);
  pressEscape();
  expect(within(screen.getByRole("dialog")).getByRole("button", { name: "First" })).toBeTruthy();
  pressEscape();
  isAside();
});

test("after an answer from the dialog shown again, the focus returns to where it was at first", () => {
  const { show } = mount(calm);
  const from = button("Welfare");
  from.focus();
  show(ask("order"));
  hide();
  press("Show choices");
  pressEscape();
  press("Show choices");
  press("First");
  show(calm);
  expect(document.activeElement).toBe(from);
});

test("the second press of a double click on Show choices answers nothing", () => {
  const { sent } = mount(ask("choose_one"));
  // The dialog that opened by itself does not wait.
  expect(document.querySelector("[data-arming]")).toBeNull();
  hide();
  const click = (name: string) => {
    fireEvent.pointerDown(button(name), { pointerId: 1 });
    fireEvent.pointerUp(button(name), { pointerId: 1 });
    fireEvent.click(button(name), { detail: 1 });
  };
  wait();
  click("Show choices");
  click("First");
  click("Hide and look at the table");
  expect(sent()).toEqual([]);
  expect(dialog()).not.toBeNull();
  wait();
  click("First");
  expect(sent()).toEqual(["d1 a"]);
});

// Safari's click does not say which pointer made it, and each finger has a new id.
test.each(["pointerUp", "pointerCancel"] as const)(
  "a touch that came too early, ended by %s, leaves the next ones their answer",
  (ends) => {
    const { sent } = mount(ask("choose_one"));
    hide();
    press("Show choices");
    fireEvent.pointerDown(button("First"), { pointerId: 7 });
    fireEvent[ends](button("First"), { pointerId: 7 });
    if (ends === "pointerUp") fireEvent.click(button("First"), { detail: 1 });
    wait();
    expect(sent()).toEqual([]);
    fireEvent.pointerDown(button("Second"), { pointerId: 8 });
    fireEvent.pointerUp(button("Second"), { pointerId: 8 });
    fireEvent.click(button("Second"), { detail: 1 });
    expect(sent()).toEqual(["d1 b"]);
  },
);

test("a touch that came too early and is lifted late answers nothing", () => {
  const { sent } = mount(ask("choose_one"));
  hide();
  press("Show choices");
  fireEvent.pointerDown(button("First"), { pointerId: 7 });
  wait();
  fireEvent.pointerUp(button("First"), { pointerId: 7 });
  fireEvent.click(button("First"), { detail: 1 });
  expect(sent()).toEqual([]);
  expect(dialog()).not.toBeNull();
});
