// The Supply column in the window sizes where it has three columns, two, or is a strip. The browser
// tests hold what is in view; here is what each size draws and what a press does.

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { AsksYou } from "../cards/reading.ts";
import { view } from "../testing/view-fixture.ts";
import type { CardOption } from "./card-options.ts";
import { Supply } from "./Supply.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Every media query that holds a word of `matching` is true. */
function windowOf(matching: string | null) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matching !== null && query.includes(matching),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const CARDS = [
  { instance: "s1", cardId: "ks-inf-moonstone-cops" },
  ...Array.from({ length: 10 }, (_, at) => ({ instance: `m${String(at)}`, cardId: "mod-depot" })),
];

function show(supply: GameView["supply"], asks: string | null = null, onPick = vi.fn()) {
  const options = new Map<string, CardOption>([
    ["s1", { decision: "d1", option: "o1", label: "Draft it", tag: { verb: "Draft" } }],
  ]);
  const table = (now: string | null) => (
    <AsksYou value={now}>
      <Supply view={view({ supply })} options={options} onPick={onPick} />
    </AsksYou>
  );
  const { rerender } = render(table(asks));
  return {
    onPick,
    region: screen.getByRole("region", { name: "Supply" }),
    ask: (now: string) => {
      rerender(table(now));
    },
  };
}

test("a strip has the rules to read after the cards, and no heading", () => {
  windowOf("max-width: 63.99rem");
  const { region } = show(CARDS);
  expect(region.dataset["columns"]).toBeUndefined();
  expect(within(region).queryByRole("heading")).toBeNull();
  const rule = within(region).getByRole("button", { name: /^Read Moonstone Cops: Stealing/ });
  expect(rule.closest('[data-supply="card"]')).toBeNull();
});

test.each([
  ["max-width: 79.99rem", "2"],
  [null, "3"],
])("with %s Supply is a column of %s cards", (query, columns) => {
  windowOf(query);
  const { region } = show(CARDS);
  expect(region.dataset["columns"]).toBe(columns);
  expect(within(region).getByRole("heading", { name: "Supply" })).toBeTruthy();
  // The piles stand below the part that scrolls.
  const parts = [...region.querySelectorAll<HTMLElement>("[data-supply]")].map(
    (part) => part.dataset["supply"],
  );
  expect(parts).toEqual([...Array<string>(11).fill("card"), "rules", "piles"]);
});

test("a press on the rules opens the card and answers nothing; a new decision closes it", () => {
  windowOf(null);
  const { region, onPick, ask } = show(CARDS, "d1");
  fireEvent.click(within(region).getByRole("button", { name: /^Read Moonstone Cops: Stealing/ }));
  expect(screen.getByRole("dialog", { name: "Moonstone Cops" })).toBeTruthy();
  expect(onPick).not.toHaveBeenCalled();
  ask("d2");
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(within(region).getByRole("button", { name: "Draft it" }));
  expect(onPick).toHaveBeenCalledExactlyOnceWith("s1");
});

test("the Discard pile says how many it holds, the newest first, and its reader has a Close", () => {
  windowOf(null);
  const discard = ["agt-spybot-py", "mod-depot"].map((cardId, at) => ({
    instance: `x${String(at)}`,
    cardId,
  }));
  render(<Supply view={view({ discard, discardCount: 2 })} options={new Map()} onPick={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "View Discard pile" }));
  const pile = within(screen.getByRole("dialog", { name: "Discard pile · 2" }));
  const cards = pile.getAllByRole("button").slice(1);
  expect(cards.map((card) => within(card).getByRole("img").getAttribute("alt"))).toEqual([
    "Depot",
    "Spybot.py",
  ]);
  const reader = () => screen.queryByRole("dialog", { name: "Depot" });
  for (const open of [
    () => fireEvent.click(cards[0]),
    () => fireEvent.keyDown(cards[0], { key: " " }),
  ]) {
    open();
    const close = within(reader() ?? document.body).getAllByRole("button", { name: "Close" });
    expect(close).toHaveLength(1);
    fireEvent.click(close[0]);
    expect(reader()).toBeNull();
    expect(screen.getByRole("dialog", { name: "Discard pile · 2" })).toBeTruthy();
    expect(document.activeElement).toBe(cards[0]);
  }
});
