import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameState } from "../connection.ts";
import type { LogEvent } from "../table/Log.tsx";
import type { GameView } from "../../protocol/messages.ts";
import { player, view } from "../testing/view-fixture.ts";
import { COVER_ARM_MS } from "./commit.ts";
import { Table } from "../table/Table.tsx";

// The decision's sheet on the phone table: what it shows, that it hides and comes back, and the
// hand you looked at. The browser tests press the buttons by touch.

beforeEach(() => {
  window.history.replaceState(null, "", "/?shell=phone");
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Options = Extract<NonNullable<GameView["pending"]>, { options: unknown }>["options"];

const seats = (count: number) =>
  Array.from({ length: count }, (_, seat) => player(seat, { name: ["Ann", "Bea", "Cy"][seat] }));

const game = (kind: string, options: Options, more: Partial<GameView> = {}, id = "d1") =>
  view({ players: seats(3), pending: { id, seat: 0, kind, options }, ...more });

function mount(first: GameView, history: readonly LogEvent[] = []) {
  const onDecide = vi.fn();
  const table = (now: GameView, events: readonly LogEvent[]) => (
    <Table
      game={{
        game: "g1",
        seq: 1,
        view: now,
        events: [],
        history: events as GameState["events"],
        log: [],
      }}
      onDecide={onDecide}
      leaving={{ disabled: false, leave: vi.fn() }}
    />
  );
  const { rerender } = render(table(first, history));
  return {
    onDecide,
    update: (next: GameView, events = history) => {
      rerender(table(next, events));
    },
  };
}

const arm = () => {
  act(() => {
    vi.advanceTimersByTime(COVER_ARM_MS);
  });
};
const dialog = () => screen.getByRole("dialog");
const title = () => within(dialog()).getByRole("heading", { level: 2 }).textContent;
const press = (name: string | RegExp, role = "button") => {
  fireEvent.click(within(dialog()).getByRole(role, { name }));
};

const flips: Options = [0, 1, 2, 3, 4, 5, 6, 7].map((mask) => ({
  id: String(mask),
  label: `Flip ${String(mask)}`,
  seats: [0, 1, 2].filter((seat) => (mask & (1 << seat)) !== 0),
}));

describe("a Flip", () => {
  test("the switches choose, Confirm says what it does and sends that set", () => {
    const { onDecide } = mount(game("flip", flips));
    arm();
    expect(dialog().textContent).toContain(
      "Turn on each Station you want to Flip. You may Flip none.",
    );
    expect(within(dialog()).getByRole("button", { name: /^Confirm/ }).textContent).toBe(
      "Confirm: flip no Stations",
    );
    press(/^Flip Ann \(you\)/, "switch");
    press(/^Flip Cy/, "switch");
    expect(onDecide).not.toHaveBeenCalled();
    const confirm = "Confirm: flip your Station and Cy’s";
    press(confirm);
    // It sends another option now, so it waits again.
    expect(onDecide).not.toHaveBeenCalled();
    arm();
    press(confirm);
    expect(onDecide.mock.calls).toEqual([["d1", "5"]]);
  });

  test("hiding the sheet keeps the switches; a new decision forgets them", () => {
    const { update } = mount(game("flip", flips));
    press(/^Flip Bea/, "switch");
    press("Hide and look at the table");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Choose…" }));
    const bea = () => within(dialog()).getByRole("switch", { name: /^Flip Bea/ });
    expect(bea().getAttribute("aria-checked")).toBe("true");
    update(game("flip", flips, {}, "d2"));
    expect(bea().getAttribute("aria-checked")).toBe("false");
  });

  test("of two Stations, no more than two are on, and one alone cannot be confirmed", () => {
    mount(
      game(
        "flip",
        flips.filter(({ id }) => ["3", "5", "6"].includes(id)),
      ),
    );
    const disabled = (name: string) =>
      within(dialog()).getByRole<HTMLButtonElement>("button", { name }).disabled;
    expect(disabled("Choose two Stations")).toBe(true);
    press(/^Flip Ann/, "switch");
    expect(disabled("Choose one more Station")).toBe(true);
    press(/^Flip Bea/, "switch");
    const cy = within(dialog()).getByRole("switch", { name: /^Flip Cy/ });
    expect((cy as HTMLButtonElement).disabled).toBe(true);
    expect(
      within(dialog()).getByRole("button", { name: /^Confirm: flip your Station and Bea/ }),
    ).toBeDefined();
  });

  test("one Station or two: it does not say that you may Flip none", () => {
    mount(
      game(
        "flip",
        flips.filter(({ id }) => ["1", "2", "3"].includes(id)),
      ),
    );
    expect(dialog().textContent).toContain("Turn on each Station you want to Flip.");
    expect(dialog().textContent).not.toContain("none");
    const choose = within(dialog()).getByRole("button", { name: "Choose Stations" });
    expect((choose as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("a Module to steal", () => {
  const rover = { instance: "r1", cardId: "mod-rover-1", x: 1, y: 0, q: 0 as const };
  const [ann, bea, cy] = seats(3);
  const players = [ann, { ...bea, base: { ...bea.base, modules: [rover] } }, cy];
  const steal = (target: number) =>
    game("steal_module", [{ id: "r1", label: "Steal Rover", card: "r1", target }], { players });
  const prompt = () => screen.getByRole("region", { name: "Your decision" });

  test("on a Base glows there, and the list says so", () => {
    mount(steal(1));
    expect(prompt().textContent).toContain("Tap a glowing Module");
    fireEvent.click(within(prompt()).getByRole("button", { name: "List…" }));
    expect(dialog().textContent).toContain("Or tap a glowing Module");
  });

  test("that is not where its option says glows nowhere: only the list is spoken of", () => {
    mount(steal(2));
    expect(within(dialog()).getByRole("button", { name: "Steal Rover" })).toBeDefined();
    expect(dialog().textContent).not.toContain("glowing");
    press("Close");
    expect(prompt().textContent).toContain("Choose from the list");
    expect(prompt().textContent).not.toContain("glowing");
  });
});

describe("the prompt's own button that sends", () => {
  test("is held while a sheet lies over it, and waits anew when the sheet closes", () => {
    const { onDecide } = mount(game("agent", [{ id: "go_on", label: "Go on" }]));
    arm();
    const goOn = () => document.querySelector<HTMLElement>("[data-commit]") as HTMLElement;
    expect(goOn().dataset["armed"]).toBe("");
    fireEvent.click(screen.getByRole("button", { name: /^Supply/ }));
    arm();
    expect(goOn().dataset["armed"]).toBeUndefined();
    press("Close");
    fireEvent.click(goOn());
    expect(onDecide).not.toHaveBeenCalled();
    arm();
    fireEvent.click(goOn());
    expect(onDecide.mock.calls).toEqual([["d1", "go_on"]]);
  });
});

describe("an order", () => {
  const supply = [
    { instance: "s1", cardId: "inf-runaway-bureaucracy" },
    { instance: "s2", cardId: "inf-space-cowboy-capitalism" },
  ];
  const options = supply.map(({ instance }, at) => ({
    id: String(at),
    label: `Resolve ${String(at)} next`,
    card: instance,
  }));

  test("a tap on a card reads it over the sheet, whose buttons wait anew after it", () => {
    const { onDecide } = mount(game("order", options, { supply }));
    arm();
    press(/^Runaway Bureaucracy/);
    const reader = screen.getAllByRole("dialog").at(-1) as HTMLElement;
    expect(within(reader).getByRole("heading", { level: 2 }).textContent).toBe(
      "Runaway Bureaucracy",
    );
    expect(reader.querySelector("[data-commit]")).toBeNull();
    arm();
    fireEvent.click(within(reader).getAllByRole("button", { name: "Close" })[0]);
    press("Resolve 0 next");
    expect(onDecide).not.toHaveBeenCalled();
    arm();
    press("Resolve 0 next");
    expect(onDecide.mock.calls).toEqual([["d1", "0"]]);
  });

  test("a card in play, which no group holds, shows its text and is no button", () => {
    const play = [{ instance: "p1", cardId: "agt-investor" }];
    mount(game("order", [options[0], { ...options[1], card: "p1" }], { supply, play }));
    expect(dialog().textContent).toContain("Investor");
    expect(within(dialog()).queryByRole("button", { name: /^Investor/ })).toBeNull();
  });
});

describe("a defence", () => {
  test("only Do not defend is drawn quieter, and it stands last", () => {
    const play = [{ instance: "p1", cardId: "agt-investor" }];
    const options: Options = [
      { id: "decline", label: "Do not defend" },
      { id: "i1", label: "Discard Quarantine to defend", card: "i1" },
    ];
    mount(game("defence", options, { play }));
    const sends = [...dialog().querySelectorAll("[data-commit]")];
    expect(sends.map(({ className }) => /quiet/.test(className))).toEqual([false, true]);
    expect(sends[1].textContent).toBe("Do not defend");
  });
});

describe("a target", () => {
  test("shows each player with their counters beside the button that names them", () => {
    mount(
      game("target", [
        { id: "1", label: "Steal from Player 2", target: 1 },
        { id: "2", label: "Steal from Player 3", target: 2 },
      ]),
    );
    const rows = within(within(dialog()).getByRole("list", { name: "Players" })).getAllByRole(
      "listitem",
    );
    expect(rows).toHaveLength(2);
    expect(rows[1].textContent).toContain("Cy");
    expect(within(rows[1]).getByLabelText("3 Credits")).toBeDefined();
    expect(within(rows[1]).getByRole("button", { name: "Steal from Cy" })).toBeDefined();
  });
});

describe("a hand you looked at", () => {
  const card = { id: "0", label: "Draw", card: "a1" };
  const play = [{ instance: "a1", cardId: "agt-spybot-py" }];
  const spybot = game("choose_one", [card, { ...card, id: "1", label: "Discard" }], { play });
  const looked: LogEvent = {
    type: "hand_seen",
    looker: 0,
    opponent: 1,
    cards: [{ instance: "b1", cardId: "mod-depot" }],
    text: "Player 1 looked at Player 2's hand: Depot.",
  };
  const waiting = view({ players: seats(3), pending: { seat: 0, kind: "target" } });

  test("opens by itself once, before the choice, and each leads to the other", () => {
    const { update, onDecide } = mount(waiting);
    update(spybot, [looked]);
    expect(title()).toBe("Bea’s hand · 1");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Depot" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Close" }).at(-1) as HTMLElement);
    press("Go on to your choice");
    expect(title()).toBe("Choose one");
    press("Bea’s hand · 1");
    expect(title()).toBe("Bea’s hand · 1");
    press("Close");
    // An update with nothing new, and one with another event, open nothing.
    update({ ...spybot, deck: 9 }, [looked]);
    expect(screen.queryByRole("dialog")).toBeNull();
    update({ ...spybot, deck: 8 }, [looked, { type: "card_drawn", seat: 1, text: "x" }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("a table drawn anew does not open it, but the choice still leads to it", () => {
    mount(spybot, [looked]);
    expect(title()).toBe("Choose one");
    press("Bea’s hand · 1");
    expect(title()).toBe("Bea’s hand · 1");
  });

  test("it waits until what lies over the table closes", () => {
    const { update } = mount(waiting);
    fireEvent.click(screen.getByRole("button", { name: /^Supply/ }));
    update(spybot, [looked]);
    expect(title()).toMatch(/^Supply/);
    press("Close");
    expect(title()).toBe("Bea’s hand · 1");
  });

  test("another player's look shows nothing", () => {
    const { update } = mount(waiting);
    update({ ...waiting, deck: 9 }, [
      { type: "hand_seen", looker: 1, opponent: 2, text: "Player 2 looked at Player 3's hand." },
    ]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
