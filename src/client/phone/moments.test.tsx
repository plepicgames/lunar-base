import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { GameState } from "../connection.ts";
import { resetSwitches, setFancyWanted } from "../moments/switches.ts";
import { listen, resetNews } from "../scene/news.ts";
import { Table } from "../table/Table.tsx";
import { player, view } from "../testing/view-fixture.ts";

// The moments on the phone table: the same cast as the desktop's, on the
// phone's own anchors. What each moment shows is in moments/moments.test.tsx.

type Events = GameState["events"];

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
  resetSwitches();
  resetNews();
  window.history.replaceState(null, "", "/");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const table = view({ players: [player(0), player(1)] });

function mount() {
  const props = { onDecide: vi.fn(), leaving: { disabled: false, leave: vi.fn() } };
  const game = (events: Events, seq: number): GameState => ({
    game: "g1",
    seq,
    view: table,
    events,
    restored: seq === 1,
    log: [],
    history: events,
  });
  const drawn = render(createElement(Table, { game: game([], 1), ...props }));
  let seq = 1;
  return (events: Events) => {
    seq += 1;
    drawn.rerender(createElement(Table, { game: game(events, seq), ...props }));
  };
}
const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const paid: Events = [{ type: "credits_changed", seat: 1, delta: -2, credits: 1, text: "" }];
const floats = () => document.querySelectorAll("[data-credit-float]");

test("the phone table marks what the moments need: each player's tab and credits, and the piles", () => {
  mount();
  expect(document.querySelectorAll('[data-layout="phone"] [data-seat]')).toHaveLength(2);
  expect(document.querySelector('[data-seat="1"] [data-credits]')).not.toBeNull();
  const piles = [...document.querySelectorAll<HTMLElement>("[data-pile]")];
  expect(piles.map((pile) => pile.dataset["pile"])).toEqual(["supply", "discard"]);
});

test("a payment shows its number on the phone table", () => {
  const update = mount();
  update(paid);
  pass(0);
  expect(floats()).toHaveLength(1);
});

test("with the fancy visuals off the phone table shows no moment", () => {
  setFancyWanted(false);
  const update = mount();
  update(paid);
  pass(0);
  expect(floats()).toHaveLength(0);
});

test("under a sheet no moment is drawn over it", () => {
  const update = mount();
  fireEvent.click(screen.getByRole("button", { name: /^More/ }));
  expect(screen.getAllByRole("dialog").length).toBeGreaterThan(0);
  update(paid);
  pass(0);
  expect(floats()).toHaveLength(0);
});

test("the phone table tells the scene how large your Base is", () => {
  const props = { onDecide: vi.fn(), leaving: { disabled: false, leave: vi.fn() } };
  const game: GameState = {
    game: "g1",
    seq: 1,
    view: view(),
    events: [],
    restored: true,
    log: [],
    history: [],
  };
  render(createElement(Table, { game, ...props }));
  const heard: number[] = [];
  listen({ light() {}, ring() {}, land() {}, plateau: (_x, _y, size) => heard.push(size) })();
  expect(heard).toEqual([1 / 12]);
});
