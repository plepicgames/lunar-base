// What a screen reader hears, against what the phone table draws: a person who speaks to the
// phone says the words they see, so a control's name holds its drawn words in their order.

import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { player, view } from "../testing/view-fixture.ts";
import { Piles, SupplyBody } from "./CardGrid.tsx";
import { HandDock } from "./HandDock.tsx";
import { NavBar } from "./NavBar.tsx";
import { SeatTabs, StageHeader } from "./Players.tsx";
import { StationSwitches } from "./StationSwitches.tsx";

afterEach(cleanup);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    disconnect() {}
  },
);

const words = (text: string | null) => text?.match(/[\p{L}\p{N}]+/gu) ?? [];
/** The drawn words stand in the name side by side. */
const holds = (name: string | null, drawn: string | null) =>
  ` ${words(name).join(" ")} `.includes(` ${words(drawn).join(" ")} `);

function holdsItsWords(button: HTMLElement) {
  const name = button.getAttribute("aria-label");
  const drawn = button.cloneNode(true) as HTMLElement;
  for (const line of drawn.querySelectorAll("br")) line.replaceWith(" ");
  if (name !== null) expect(holds(name, drawn.textContent), name).toBe(true);
}

/** A status drawn beside the label, which the name says in words after it. */
const besideIt = (button: HTMLElement) => button.querySelector('[aria-hidden="true"]')?.textContent;

test("the seat tabs are named by what they draw, with the words for each number", () => {
  const tabs = {
    view: view({
      players: [player(0, { credits: 2, colonists: 9 }), player(1, { credits: 11 })],
      pending: { id: "d1", seat: 1, kind: "steal_module", options: [] },
    }),
    order: [0, 1],
    shown: 0,
    candidates: [1],
    onShow: vi.fn(),
  };
  render(<SeatTabs {...tabs} />);
  expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
    "Ann you 2 Credits, 9 colonists, 0 achievements",
    "Bea 11 Credits, 0 colonists, 0 achievements, deciding, has a card that answers your decision",
  ]);
  for (const tab of screen.getAllByRole("tab")) expect(tab.hasAttribute("aria-label")).toBe(false);
});

describe("the names hold the drawn words", () => {
  const cards = [
    { instance: "s1", cardId: "mod-oort-dome" },
    { instance: "s2", cardId: "agt-investor" },
  ];
  const picks = new Set(["s2"]);

  test("the bar", () => {
    render(
      <NavBar view={view({ supply: cards, discardCount: 1 })} covered={false} onOpen={vi.fn()} />,
    );
    for (const [name, sign] of [
      ["Supply, 2 cards", "2"],
      ["Discard, 1 card", "1"],
      ["Log", "≡"],
      ["More", "⋯"],
    ])
      expect(besideIt(screen.getByRole("button", { name }))).toBe(sign);
  });

  test("a card to pick in the hand, and in the Supply", () => {
    render(<HandDock view={view({ hand: cards })} onRead={vi.fn()} picks={picks} />);
    render(<SupplyBody view={view({ supply: cards })} onRead={vi.fn()} picks={picks} />);
    const drawn = screen.getAllByRole("button", { name: "Investor, Pick: answers your decision" });
    expect(drawn).toHaveLength(2);
    for (const button of drawn) expect(besideIt(button)).toBe("Pick");
    expect(screen.getAllByRole("button", { name: "Oort Dome" })).toHaveLength(2);
  });

  test("the Discard under the Supply", () => {
    render(<Piles view={view({ discardCount: 2 })} onDiscard={vi.fn()} />);
    holdsItsWords(screen.getByRole("button", { name: "Discard, 2 cards" }));
  });

  test("a Station's switch says the side it turns to", () => {
    render(
      <StationSwitches
        kind="stations"
        view={view()}
        players={view().players}
        sets={[]}
        chosen={new Set()}
        onChoose={vi.fn()}
      />,
    );
    const [mine] = screen.getAllByRole("switch");
    expect(mine.getAttribute("aria-label")).toMatch(/^Flip Ann \(you\): Terran Outpost to /);
    holdsItsWords(mine);
  });
});

test("each number and Orb of the stage's header is one image with a name", () => {
  render(<StageHeader view={view()} player={player(1, { credits: 6 })} />);
  const header = within(screen.getByRole("banner"));
  expect(header.getByRole("img", { name: "Credits 6 of 20" })).toBeDefined();
  expect(header.getByRole("img", { name: "Colonists 0 of 10" })).toBeDefined();
  expect(header.getAllByRole("img", { name: "Red Orbs 0" }).length).toBeGreaterThan(0);
});
