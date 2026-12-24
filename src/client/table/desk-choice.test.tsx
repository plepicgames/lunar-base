import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ErrorMessage, GameView } from "../../protocol/messages.ts";
import { buildView } from "../testing/build-fixture.ts";
import { player, view } from "../testing/view-fixture.ts";
import { DESK_ARM_MS } from "./desk-choice.ts";
import { Table } from "./Table.tsx";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

/** A decision with two buttons, "First" and "Second", which stay the same from one to the next. */
const ask = (id: string, kind = "something_new"): GameView =>
  view({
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
const theirs = view({ pending: { seat: 1, kind: "main_action" } });

interface Props {
  view: GameView;
  game?: string;
  interrupted?: boolean;
  refusal?: ErrorMessage | null;
}

function mount(first: GameView, onDecide = vi.fn()) {
  let props: Props = { view: first };
  const table = () => (
    <Table
      game={{ game: props.game ?? "g1", seq: 1, view: props.view, events: [], log: [] }}
      onDecide={onDecide}
      onLeave={vi.fn()}
      interrupted={props.interrupted}
      refusal={props.refusal}
    />
  );
  const { rerender } = render(table());
  return {
    calls: () => onDecide.mock.calls.map((call) => call.join(" ")),
    show: (next: Partial<Props>) => {
      props = { ...props, ...next };
      rerender(table());
    },
  };
}

const button = (name: string) => screen.getByRole("button", { name });
const down = (name = "First") => fireEvent.pointerDown(button(name));
const up = (name = "First") => fireEvent.click(button(name), { detail: 1 });
const press = (name = "First") => {
  down(name);
  up(name);
};
const key = (name = "First", repeat = false) => {
  if (fireEvent.keyDown(button(name), { key: "Enter", repeat })) fireEvent.click(button(name));
};
const wait = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const refuse = (code: ErrorMessage["code"]): ErrorMessage => ({
  type: "error",
  code,
  message: "Not now.",
});

describe.each(["/", "/?plain=1"])("One answer to a decision at %s", (address) => {
  beforeEach(() => {
    window.history.replaceState(null, "", address);
  });

  test("the first press sends at once, and nothing else answers the same decision", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    press();
    press("Second");
    key("Second");
    // The same decision again, as after a player's connection changed.
    show({ view: { ...ask("d1"), deck: 3 } });
    wait(5000);
    press("Second");
    expect(calls()).toEqual(["d1 a"]);
  });

  test.each([0, 17, DESK_ARM_MS - 1])(
    "a press %i ms after the next decision appears does not answer it",
    (ms) => {
      const { calls, show } = mount(ask("d1"));
      press();
      // The wait starts when the decision appears, however long the server took.
      wait(3000);
      show({ view: ask("d2") });
      wait(ms);
      press();
      expect(calls()).toEqual(["d1 a"]);
      // Updates of the same decision do not start the wait again.
      show({ view: { ...ask("d2"), deck: 3 } });
      wait(DESK_ARM_MS - ms);
      press("Second");
      expect(calls()).toEqual(["d1 a", "d2 b"]);
    },
  );
});

describe("A press that began too early", () => {
  test("it answers nothing however late it is released, and the next press does", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    show({ view: ask("d2") });
    wait(DESK_ARM_MS - 1);
    down();
    wait(1000);
    up();
    expect(calls()).toEqual(["d1 a"]);
    press();
    expect(calls()).toEqual(["d1 a", "d2 a"]);
  });

  test("so does one that began on another decision, or while nobody asked you", () => {
    const { calls, show } = mount(ask("d1"));
    down();
    show({ view: ask("d2") });
    up();
    show({ view: theirs });
    fireEvent.pointerDown(button("Help"));
    show({ view: ask("d3") });
    up();
    expect(calls()).toEqual([]);
  });

  test("a key or another pointer in between does not make it good", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    show({ view: ask("d2") });
    wait(100);
    fireEvent.pointerDown(button("First"), { pointerId: 1 });
    fireEvent.keyDown(button("First"), { key: "Shift" });
    wait(200);
    up();
    expect(calls()).toEqual(["d1 a"]);

    show({ view: theirs });
    fireEvent.pointerDown(button("Help"), { pointerId: 1 });
    show({ view: ask("d3") });
    fireEvent.pointerDown(button("Second"), { pointerId: 2 });
    fireEvent.pointerCancel(button("Second"), { pointerId: 2 });
    up();
    expect(calls()).toEqual(["d1 a"]);
    // A click that names its pointer is judged by the press of that pointer alone.
    const click = (pointerId: number, name: string) =>
      fireEvent(button(name), new PointerEvent("click", { bubbles: true, detail: 1, pointerId }));
    fireEvent.pointerDown(button("Second"), { pointerId: 2 });
    click(1, "First");
    expect(calls()).toEqual(["d1 a"]);
    click(2, "Second");
    expect(calls()).toEqual(["d1 a", "d3 b"]);
  });

  test("the keyboard answers while an early press is still held", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    show({ view: ask("d2") });
    down();
    key("Second");
    expect(calls()).toEqual(["d1 a", "d2 b"]);
  });

  test("the time counts, not whether the browser came to run the timer", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    show({ view: ask("d2") });
    // The clock moves and no timer fires, as on a busy page.
    vi.spyOn(performance, "now").mockReturnValue(performance.now() + DESK_ARM_MS);
    press();
    vi.restoreAllMocks();
    expect(calls()).toEqual(["d1 a", "d2 a"]);
  });

  test("a press the browser took away is forgotten", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    show({ view: ask("d2") });
    down();
    fireEvent.pointerCancel(button("First"));
    wait(DESK_ARM_MS);
    up();
    expect(calls()).toEqual(["d1 a", "d2 a"]);
  });

  test("another player's turn between your two decisions does not end the wait", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    show({ view: theirs });
    wait(5000);
    show({ view: ask("d2") });
    press();
    expect(calls()).toEqual(["d1 a"]);
    wait(DESK_ARM_MS);
    press();
    expect(calls()).toEqual(["d1 a", "d2 a"]);
  });

  test("the first decision you see has no wait", () => {
    const { calls, show } = mount(theirs);
    show({ view: ask("d1") });
    press();
    expect(calls()).toEqual(["d1 a"]);
  });
});

describe("The keyboard", () => {
  test("a key pressed anew answers the next decision at once, a held Enter does not", () => {
    const { calls, show } = mount(ask("d1"));
    key();
    show({ view: ask("d2") });
    key("First", true);
    key("First", true);
    wait(1000);
    key("First", true);
    expect(calls()).toEqual(["d1 a"]);
    key();
    expect(calls()).toEqual(["d1 a", "d2 a"]);
    show({ view: ask("d3") });
    // An assistive tool clicks without a key or a pointer.
    fireEvent.click(button("Second"));
    expect(calls()).toEqual(["d1 a", "d2 a", "d3 b"]);
  });

  test("a held Enter does not answer in a dialog that takes the focus", () => {
    const { calls, show } = mount(ask("d1"));
    key();
    show({ view: ask("d2", "choose_one") });
    expect(document.activeElement).toBe(button("First"));
    key("First", true);
    expect(calls()).toEqual(["d1 a"]);
  });
});

describe("A choice that did not arrive", () => {
  test("one that could not be sent may be made again at once", () => {
    const onDecide = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const { calls } = mount(ask("d1"), onDecide);
    press();
    press();
    press();
    expect(calls()).toEqual(["d1 a", "d1 a"]);
  });

  test("one the server refused may be made again; a stale one may not", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    show({ refusal: refuse("stale_decision") });
    press();
    expect(calls()).toEqual(["d1 a"]);
    show({ refusal: refuse("bad_option") });
    press("Second");
    press("Second");
    expect(calls()).toEqual(["d1 a", "d1 b"]);
  });

  test("a lost connection sends nothing, and after it the same decision may be answered", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    down();
    show({ interrupted: true });
    press("Second");
    key("Second");
    expect(calls()).toEqual(["d1 a"]);
    down();
    show({ interrupted: false });
    // It began before the connection came back.
    up();
    expect(calls()).toEqual(["d1 a"]);
    press("Second");
    expect(calls()).toEqual(["d1 a", "d1 b"]);
  });

  test("another game starts afresh, although its decision has the same id", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    show({ game: "g2" });
    press("Second");
    expect(calls()).toEqual(["d1 a", "d1 b"]);
  });
});

describe("What sends nothing", () => {
  test("a Module is picked, placed and turned while a pointer may not answer yet", () => {
    const { calls, show } = mount(ask("d1"));
    press();
    show({ view: buildView() });
    press("Build Depot");
    press("Place Depot at 1,0");
    press("Turn Depot");
    press("Turn Depot");
    expect(screen.getByText("Turn 3 of 3")).toBeTruthy();
    fireEvent.pointerDown(button("Do not Build"));
    fireEvent.click(button("Do not Build"), { detail: 1 });
    expect(calls()).toEqual(["d1 a"]);
    wait(DESK_ARM_MS);
    fireEvent.pointerDown(screen.getByRole("button", { name: /^Confirm: / }));
    fireEvent.click(screen.getByRole("button", { name: /^Confirm: / }), { detail: 1 });
    expect(calls()).toEqual(["d1 a", "d6 c-1:1,0,3"]);
  });

  test("an Exchange goes through the guard, and a watcher sends nothing", () => {
    const options = [{ id: "1", label: "Exchange with Player 2's Station", target: 1 }];
    const pending = { id: "d2", seat: 0, kind: "exchange_station", options };
    const { calls, show } = mount(ask("d1"));
    press();
    show({ view: view({ players: [player(0), player(1)], pending }) });
    press("Exchange with Bea's Station");
    expect(calls()).toEqual(["d1 a"]);
    wait(DESK_ARM_MS);
    press("Exchange with Bea's Station");
    expect(calls()).toEqual(["d1 a", "d2 1"]);
    show({ view: { ...ask("d3"), you: null } });
    expect(screen.queryByRole("button", { name: "First" })).toBeNull();
  });
});
