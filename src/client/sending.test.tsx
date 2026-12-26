import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ErrorCode, GameView } from "../protocol/messages.ts";
import { App } from "./App.tsx";
import { TOKEN_KEY } from "./connection.ts";
import { COVER_ARM_MS } from "./phone/commit.ts";
import { PHONE_QUERY } from "./phone/shell.ts";
import { FakeWebSocket } from "./testing/fake-socket.ts";
import { view } from "./testing/view-fixture.ts";

// One answer to a decision, whichever table shows it: each test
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

/** Long enough for every button of both tables to take a press. */
const wait = () => {
  act(() => {
    vi.advanceTimersByTime(COVER_ARM_MS);
  });
};
let seq = 0;
function show(next: GameView, game = "g1") {
  act(() => {
    seq += 1;
    FakeWebSocket.current.receive({ type: "game.update", game, seq, view: next, events: [] });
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
});
