import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ErrorCode, GameView } from "../protocol/messages.ts";
import { App } from "./App.tsx";
import { TOKEN_KEY, type GameState } from "./connection.ts";
import { COVER_ARM_MS } from "./phone/commit.ts";
import { PHONE_QUERY } from "./phone/shell.ts";
import { FakeWebSocket } from "./testing/fake-socket.ts";
import { player, view } from "./testing/view-fixture.ts";

// One answer to a decision and one way out of a game, whichever table shows them: each test
// counts what reached the socket.

const token = "0123456789abcdef0123456789abcdef";
const TABLES = ["/?shell=desk", "/?plain=1", "/?shell=phone"];
let restore: () => void;
/** The height of an 800 px wide window with a coarse pointer: a phone on its side up to 500. */
let height = 500;
const resized = new Set<() => void>();

beforeEach(() => {
  vi.useFakeTimers();
  restore = FakeWebSocket.install();
  window.sessionStorage.setItem(TOKEN_KEY, token);
  height = 500;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query === PHONE_QUERY && height <= 500;
    },
    addEventListener: (_: string, changed: () => void) => resized.add(changed),
    removeEventListener: (_: string, changed: () => void) => resized.delete(changed),
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  restore();
  resized.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ask = (id: string): GameView =>
  view({
    pending: {
      id,
      seat: 0,
      kind: "something_new",
      options: [
        { id: "a", label: "First" },
        { id: "b", label: "Second" },
      ],
    },
  });
const over = () => view({ result: { reason: "victory", winners: [1], scores: [0, 4] } });

/** Long enough for every button of both tables to take a press. */
const wait = () => {
  act(() => {
    vi.advanceTimersByTime(COVER_ARM_MS);
  });
};
let seq = 0;
function show(next: GameView, game = "g1", events: GameState["events"] = []) {
  act(() => {
    seq += 1;
    FakeWebSocket.current.receive({ type: "game.update", game, seq, view: next, events });
  });
  wait();
}
function connect() {
  act(() => {
    FakeWebSocket.current.open();
    const name = "Ann";
    FakeWebSocket.current.receive({ type: "welcome", protocol: 1, token, name, jev: false });
  });
}
function enter(address: string, first: GameView) {
  window.history.replaceState(null, "", address);
  render(<App />);
  connect();
  show(first);
}
const refuse = (code: ErrorCode) => {
  act(() => {
    FakeWebSocket.current.receive({ type: "error", code, message: "Not now." });
  });
  wait();
};
const resize = (to: number) => {
  act(() => {
    height = to;
    for (const changed of [...resized]) changed();
  });
  wait();
};
/** Twice before the page is drawn again, on every button of that name. */
const pressTwice = (name: string) => {
  // The phone closed the decision's sheet when it was answered.
  const opens = screen.queryByRole("button", { name: "Choose…" });
  if (screen.queryAllByRole("button", { name }).length === 0 && opens !== null) {
    fireEvent.click(opens);
    wait();
  }
  const buttons = screen.queryAllByRole("button", { name });
  act(() => {
    for (const button of [...buttons, ...buttons]) button.click();
  });
};
/** Everything of `type` that any socket of the test took. */
const sent = (type: string) =>
  FakeWebSocket.instances.flatMap(({ messages }) => messages.filter((one) => one.type === type));
const choices = () =>
  sent("game.decide").map(({ decision, option }) => `${String(decision)} ${String(option)}`);

describe.each(TABLES)("A choice at %s", (address) => {
  test("is sent once, however often it is pressed", () => {
    enter(address, ask("d1"));
    pressTwice("First");
    wait();
    pressTwice("Second");
    show({ ...ask("d1"), deck: 3 });
    pressTwice("Second");
    expect(choices()).toEqual(["d1 a"]);
  });

  test("that the socket did not take can be made again at once, and then once", () => {
    enter(address, ask("d1"));
    const socket = FakeWebSocket.current;
    const button = screen.getByRole("button", { name: "First" });
    // The phone asks it in a sheet, which must stay.
    expect(button.closest('[role="dialog"]') !== null).toBe(address.includes("phone"));
    // The socket closes, and the page has not heard of it yet.
    socket.readyState = FakeWebSocket.CLOSING;
    pressTwice("First");
    expect(choices()).toEqual([]);
    expect(button.isConnected).toBe(true);
    expect(button.matches(":disabled")).toBe(false);
    socket.readyState = FakeWebSocket.OPEN;
    act(() => {
      button.click();
      button.click();
    });
    pressTwice("Second");
    expect(choices()).toEqual(["d1 a"]);
  });

  test("that the server refused can be made again; a stale refusal is of an older one", () => {
    enter(address, ask("d1"));
    pressTwice("First");
    refuse("stale_decision");
    pressTwice("Second");
    expect(choices()).toEqual(["d1 a"]);
    refuse("not_your_decision");
    pressTwice("Second");
    expect(choices()).toEqual(["d1 a", "d1 b"]);
  });

  test("stays sent when the server refuses something else", () => {
    enter(address, ask("d1"));
    pressTwice("First");
    // The answer to a second press on Create game, which comes late.
    refuse("not_in_lobby");
    pressTwice("Second");
    expect(choices()).toEqual(["d1 a"]);
    show(ask("d2"));
    pressTwice("Second");
    expect(choices()).toEqual(["d1 a", "d2 b"]);
  });

  test("lost with the connection can be made again after it, once", () => {
    enter(address, ask("d1"));
    pressTwice("First");
    act(() => {
      FakeWebSocket.current.drop();
    });
    wait();
    pressTwice("Second");
    connect();
    pressTwice("Second");
    expect(choices()).toEqual(["d1 a"]);
    show(ask("d1"));
    pressTwice("Second");
    expect(choices()).toEqual(["d1 a", "d1 b"]);
  });

  test("of another game may have the same id", () => {
    enter(address, ask("d1"));
    pressTwice("First");
    show(ask("d1"), "g2");
    pressTwice("Second");
    expect(choices()).toEqual(["d1 a", "d1 b"]);
  });
});

describe.each([
  ["phone to desktop", 500, 501],
  ["desktop to phone", 501, 500],
])("A window that turns from %s before the server answers", (_, from, to) => {
  beforeEach(() => {
    height = from;
  });
  const shell = () => (document.querySelector('[data-layout="phone"]') === null ? 501 : 500);

  test("does not send the choice again", () => {
    enter("/", ask("d1"));
    expect(shell()).toBe(from);
    pressTwice("First");
    resize(to);
    expect(shell()).toBe(to);
    pressTwice("Second");
    resize(from);
    pressTwice("Second");
    expect(choices()).toEqual(["d1 a"]);
    resize(to);
    refuse("bad_option");
    pressTwice("Second");
    show(ask("d2"));
    pressTwice("First");
    expect(choices()).toEqual(["d1 a", "d1 b", "d2 a"]);
  });

  test("keeps the divider of the log at your last choice", () => {
    const events = (...texts: string[]) =>
      texts.map((text) => ({ type: "card_drawn" as const, seat: 1, text }));
    const divided = () => {
      if (shell() === 500) fireEvent.click(screen.getByRole("button", { name: "Log" }));
      return screen
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent)
        .filter((text) => text.startsWith("Since your last choice"));
    };
    enter("/", ask("d1"));
    show(ask("d1"), "g1", events("One."));
    pressTwice("First");
    // It is still on its way while the window turns.
    resize(to);
    show(view(), "g1", events("Two.", "Three."));
    expect(divided()).toEqual(["Since your last choiceTwo."]);
    resize(from);
    expect(divided()).toEqual(["Since your last choiceTwo."]);
  });

  test("keeps the Stations chosen for a Flip, there and back", () => {
    const sets = ["0+1", "0+2", "1+2"];
    const options = sets.map((id) => ({ id, label: "Flip", seats: id.split("+").map(Number) }));
    const players = [0, 1, 2].map((seat) => player(seat, { name: ["Ann", "Bea", "Cy"][seat] }));
    const flip = (id: string) => view({ players, pending: { id, seat: 0, kind: "flip", options } });
    const opened = () => {
      const opens = screen.queryByRole("button", { name: "Choose…" });
      if (screen.queryByRole("dialog") === null && opens !== null) fireEvent.click(opens);
      wait();
    };
    const choose = (name: string) => {
      const [role, says] =
        shell() === 500 ? ["switch", `Flip ${name}`] : ["button", `${name}'s Station: `];
      fireEvent.click(screen.getByRole(role, { name: new RegExp(`^(You: )?${says}`) }));
      wait();
    };
    const more = () => screen.queryByRole("button", { name: "Choose one more Station" });
    enter("/", flip("d1"));
    opened();
    choose("Bea");
    for (const height of [to, from, to]) {
      resize(height);
      expect(shell()).toBe(height);
      opened();
      expect(more()).not.toBeNull();
    }
    choose("Cy");
    fireEvent.click(screen.getByRole("button", { name: /lip Bea’s and Cy’s Stations/ }));
    expect(choices()).toEqual(["d1 1+2"]);
    show(flip("d2"));
    opened();
    expect(more()).toBeNull();
    expect(screen.getByRole("button", { name: "Choose two Stations" })).toBeDefined();
  });

  test("does not leave again", () => {
    enter("/", over());
    pressTwice("Back to lobby");
    resize(to);
    pressTwice("Back to lobby");
    expect(sent("game.leave")).toHaveLength(1);
  });
});

/** The waiting room of `id`, which lacks a player besides Ann; with no id the lobby, with no game. */
function lobby(id?: string) {
  act(() => {
    const options = { influences: false, kickstarter: false, botBrain: "builtin" };
    const seats = { seats: 2, bots: 0, humans: ["Ann"], humansWanted: 2 };
    const games = id === undefined ? [] : [{ id, creator: "Ann", ...seats, options }];
    FakeWebSocket.current.receive({ type: "lobby.state", games });
  });
  wait();
}

/** Each control that leaves: where it is, and the presses that lead to it. */
const WAYS: readonly [string, string, GameView | null, readonly string[], string][] = [
  ...TABLES.flatMap((address): (typeof WAYS)[number][] => [
    [
      `Leave game at ${address}`,
      address,
      ask("d1"),
      address.includes("phone") ? ["Close", "More", "Leave game"] : ["Leave game"],
      "Leave game",
    ],
    [`the result at ${address}`, address, over(), [], "Back to lobby"],
    [`the final table at ${address}`, address, over(), ["Explore the table"], "Back to lobby"],
  ]),
  ["the waiting room", "/", null, [], "Leave"],
];

describe.each(WAYS)("Leaving from %s", (_, address, first, path, name) => {
  const arrive = () => {
    if (first !== null) enter(address, first);
    else {
      render(<App />);
      connect();
      lobby("g1");
    }
    go();
  };
  const go = () => {
    for (const step of path) {
      const button = screen.queryAllByRole("button", { name: step }).at(-1);
      if (button !== undefined) fireEvent.click(button);
      wait();
    }
  };
  const leave = () => {
    const buttons = screen.getAllByRole("button", { name });
    act(() => {
      buttons.at(-1)?.click();
      buttons.at(-1)?.click();
    });
    wait();
  };

  test("sends one message", () => {
    arrive();
    expect(sent("game.leave")).toHaveLength(0);
    leave();
    leave();
    expect(sent("game.leave")).toHaveLength(1);
  });

  test("can be tried again when the socket did not take it, and then leaves once", () => {
    arrive();
    const button = screen.getAllByRole("button", { name }).at(-1) as HTMLElement;
    const dialog = button.closest('[role="dialog"]');
    if (name === "Leave game") expect(dialog?.textContent).toContain("You cannot come back");
    FakeWebSocket.current.readyState = FakeWebSocket.CLOSING;
    leave();
    expect(sent("game.leave")).toHaveLength(0);
    // What asked stays, and the same control takes the next press.
    expect(button.isConnected).toBe(true);
    expect(button.matches(":disabled")).toBe(false);
    FakeWebSocket.current.readyState = FakeWebSocket.OPEN;
    act(() => {
      button.click();
      button.click();
    });
    wait();
    expect(sent("game.leave")).toHaveLength(1);
    leave();
    expect(sent("game.leave")).toHaveLength(1);
  });
});

describe.each(TABLES)("Leaving the waiting room as the game starts at %s", (address) => {
  const leaveTable = () => {
    for (const step of ["Close", "More", "Leave game", "Leave game"]) {
      const button = screen.queryAllByRole("button", { name: step }).at(-1);
      if (button !== undefined) act(() => button.click());
      wait();
    }
  };
  const waiting = () => {
    window.history.replaceState(null, "", address);
    render(<App />);
    connect();
    lobby("g1");
    pressTwice("Leave");
  };

  test("sends no second leave from the table, and the next game can be left", () => {
    waiting();
    show(ask("d1"));
    leaveTable();
    expect(sent("game.leave")).toHaveLength(1);
    lobby();
    show(ask("d1"), "g2");
    leaveTable();
    expect(sent("game.leave")).toHaveLength(2);
  });

  test("the same game joined again can be left again", () => {
    waiting();
    lobby();
    lobby("g1");
    pressTwice("Leave");
    expect(sent("game.leave")).toHaveLength(2);
  });
});
