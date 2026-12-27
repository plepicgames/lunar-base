import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { cardTexts } from "../cards.ts";
import type { GameState } from "../connection.ts";
import { player, view } from "../testing/view-fixture.ts";
import { PictureTable } from "./PictureTable.tsx";
import { Table } from "./Table.tsx";

afterEach(cleanup);

function mount(gameView: ReturnType<typeof view>) {
  const onDecide = vi.fn();
  render(<PictureTable view={gameView} log={[]} onDecide={onDecide} />);
  return onDecide;
}

test("Transparency shows the public Deck top and a counted, face-down Discard", () => {
  mount(
    view({
      deck: 17,
      deckTop: { instance: "top", cardId: "mod-depot" },
      discardCount: 2,
      discard: [],
    }),
  );
  const deck = screen.getByLabelText("Deck 17 cards");
  const discard = screen.getByLabelText("Discard 2 cards");
  expect(within(deck).getByRole("img", { name: "Depot" })).toBeTruthy();
  expect(within(deck).getByRole("button", { name: "Depot" }).getAttribute("aria-haspopup")).toBe(
    "dialog",
  );
  expect(within(discard).getByRole("img", { name: "Deck back" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /View Discard/ })).toBeNull();
});

test("the normal Discard shows its top and opens the full pile", () => {
  mount(
    view({
      discardCount: 2,
      discard: [
        { instance: "d1", cardId: "mod-depot" },
        { instance: "d2", cardId: "agt-spybot-py" },
      ],
    }),
  );
  expect(
    within(screen.getByLabelText("Discard 2 cards")).getByRole("img", { name: "Spybot.py" }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "View Discard pile" }));
  const dialog = screen.getByRole("dialog", { name: "Discard pile · 2" });
  expect(within(dialog).getByRole("img", { name: "Depot" })).toBeTruthy();
  expect(within(dialog).getByRole("img", { name: "Spybot.py" })).toBeTruthy();
  expect(within(dialog).getByRole("button", { name: "Depot" })).toBeTruthy();
  expect(within(dialog).getByRole("button", { name: "Spybot.py" })).toBeTruthy();
  fireEvent.keyDown(within(dialog).getByRole("button", { name: "Depot" }), { key: " " });
  expect(screen.getByRole("dialog", { name: "Depot" })).toBeTruthy();
});

test("a hidden Discard closes its dialog until the player opens it again", () => {
  const visible = view({
    discardCount: 1,
    discard: [{ instance: "d1", cardId: "mod-depot" }],
  });
  const { rerender } = render(<PictureTable view={visible} log={[]} onDecide={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "View Discard pile" }));
  expect(screen.getByRole("dialog", { name: "Discard pile · 1" })).toBeTruthy();
  rerender(
    <PictureTable view={view({ discardCount: 1, discard: [] })} log={[]} onDecide={vi.fn()} />,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  rerender(<PictureTable view={visible} log={[]} onDecide={vi.fn()} />);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("Welfare and Longevity targets display as 6 and 12", () => {
  mount(view({ targets: { credits: 20, achievements: 6, colonists: 12 } }));
  const mine = screen.getByRole("group", { name: "Ann (you)" });
  expect(within(mine).getByLabelText("Achievements 0 of 6").textContent).toContain("0/6");
  expect(within(mine).getByLabelText("Colonists 0 of 12").textContent).toContain("0/12");
});

test("Kafka offers each other Station as a button", () => {
  const onDecide = mount(
    view({
      players: [player(0), player(1), player(2, { name: "Cy" })],
      pending: {
        id: "d14",
        seat: 0,
        kind: "exchange_station",
        options: [
          { id: "1", target: 1, label: "Exchange with Player 2's Station" },
          { id: "2", target: 2, label: "Exchange with Player 3's Station" },
        ],
      },
    }),
  );
  const strip = screen.getByRole("region", { name: "Opponents" });
  const buttons = within(strip).getAllByRole("button", { name: /Exchange with/ });
  expect(buttons.map((button) => button.textContent)).toEqual([
    "Exchange with Bea's Station",
    "Exchange with Cy's Station",
  ]);
  fireEvent.click(buttons[0]);
  fireEvent.click(buttons[1]);
  expect(onDecide.mock.calls).toEqual([
    ["d14", "1"],
    ["d14", "2"],
  ]);
});

test("the next view shows the Stations in their exchanged Bases", () => {
  const before = view({
    players: [player(0), player(1)],
  });
  const { rerender } = render(<PictureTable view={before} log={[]} onDecide={vi.fn()} />);
  const ownStation = before.players[0].base.station;
  const otherStation = {
    ...before.players[1].base.station,
    cardId: "ks-stn-kafka",
    side: "named" as const,
    named: "ks-stn-kafka" as const,
  };
  rerender(
    <PictureTable
      view={view({
        players: [
          player(0, { base: { ...before.players[0].base, station: otherStation } }),
          player(1, { base: { ...before.players[1].base, station: ownStation } }),
        ],
      })}
      log={[]}
      onDecide={vi.fn()}
    />,
  );
  expect(
    within(screen.getByRole("region", { name: "Base" })).getByRole("img", { name: "Kafka" }),
  ).toBeTruthy();
  expect(
    within(screen.getByRole("button", { name: "View Bea's Base" })).getByRole("img", {
      name: "Terran Outpost",
    }),
  ).toBeTruthy();
});

test("the table lists the eight selected Influences once the game starts", () => {
  const names = [
    "Welfare",
    "Free Market",
    "Longevity",
    "Transparency",
    "Quarantine",
    "Terran Embargo",
    "Runaway Bureaucracy",
    "Space Cowboy Capitalism",
  ];
  mount(view({ influencesInGame: names }));
  const list = screen.getByRole("region", { name: "Influences in this game" });
  expect(within(list).getAllByRole("listitem")).toHaveLength(8);
  expect(within(list).getAllByRole("button")).toHaveLength(8);
  for (const name of names) expect(within(list).getByText(name)).toBeTruthy();
});

const influence = (name: string) =>
  within(screen.getByRole("region", { name: "Influences in this game" })).getByRole("button", {
    name,
  });

test.each([
  ["Welfare", "ks-inf-welfare"],
  ["Quarantine", "inf-quarantine"],
])("the name %s opens its card with the printed text and answers nothing", (name, cardId) => {
  // The same Influence can be Drafted for a price: reading it must not do that.
  const onDecide = mount(
    view({
      influencesInGame: ["Welfare", "Quarantine"],
      supply: [{ instance: "i1", cardId }],
      pending: {
        id: "d4",
        seat: 0,
        kind: "draft",
        options: [{ id: "i1", card: "i1", label: `Draft ${name}, pay 3`, price: 3 }],
      },
    }),
  );
  const button = influence(name);
  expect(button.hasAttribute("data-decision-option")).toBe(false);
  expect(button.getAttribute("aria-haspopup")).toBe("dialog");
  fireEvent.click(button);
  const dialog = screen.getByRole("dialog", { name });
  expect(dialog.querySelector("img")?.getAttribute("src")).toContain(`cards/w591/${cardId}.webp`);
  expect(cardTexts(cardId).length).toBeGreaterThan(1);
  for (const text of cardTexts(cardId)) expect(within(dialog).getByText(text)).toBeTruthy();

  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(button);
  fireEvent.click(button);
  fireEvent.keyDown(screen.getByRole("dialog", { name }), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(button);
  expect(onDecide).not.toHaveBeenCalled();
});

test("an Influence the catalogue does not know, or a card of another type, is plain text", () => {
  mount(view({ influencesInGame: ["Moon Tax", "Depot"] }));
  const list = screen.getByRole("region", { name: "Influences in this game" });
  expect(
    within(list)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["Moon Tax", "Depot"]);
  expect(within(list).queryByRole("button")).toBeNull();
});

test("a choice that must be made closes the reading for good and takes the focus", () => {
  const calm = view({ influencesInGame: ["Welfare"] });
  const table = (gameView: typeof calm) => (
    <PictureTable view={gameView} log={[]} onDecide={vi.fn()} />
  );
  const { rerender } = render(table(calm));
  fireEvent.click(influence("Welfare"));
  // Another player's turn goes on under the reading.
  rerender(table({ ...calm, deck: 3 }));
  expect(screen.getByRole("dialog", { name: "Welfare" })).toBeTruthy();

  const options = [{ id: "decline", label: "Decline" }];
  rerender(table({ ...calm, pending: { id: "d9", seat: 0, kind: "defence", options } }));
  expect(screen.getByRole("dialog").textContent).toContain("Defend against an effect");
  expect(document.activeElement).toBe(
    screen.getByRole("dialog", { name: "Defend against an effect" }),
  );

  rerender(table(calm));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(influence("Welfare"));
});

test("a choice that must be made closes a card opened from the log, but not a hand you look at", () => {
  const calm = view();
  const drew = {
    type: "module_built",
    seat: 1,
    card: { instance: "c1", cardId: "mod-depot" },
    text: "Player 2 built Depot.",
  } as unknown as GameState["events"][number];
  const seen: GameState["events"][number] = {
    type: "hand_seen",
    looker: 0,
    opponent: 1,
    cards: [{ instance: "c2", cardId: "mod-lab" }],
    text: "Player 1 looked at Player 2's hand: Lab.",
  };
  const table = (gameView: typeof calm, history: GameState["events"]) => (
    <PictureTable
      view={gameView}
      log={history.map(({ text }) => text)}
      history={history}
      onDecide={vi.fn()}
    />
  );
  const { rerender } = render(table(calm, [drew]));
  const link = within(screen.getByRole("region", { name: "Log" })).getByRole("button");
  link.focus();
  fireEvent.click(link);
  expect(screen.getByRole("dialog", { name: "Depot" })).toBeTruthy();

  const options = [{ id: "decline", label: "Decline" }];
  const asked = { ...calm, pending: { id: "d9", seat: 0, kind: "defence", options } };
  rerender(table(asked, [drew]));
  expect(screen.queryByRole("dialog", { name: "Depot" })).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole("dialog", { name: "Defend against an effect" }),
  );
  rerender(table(calm, [drew]));
  expect(document.activeElement).toBe(link);

  // The look comes with the choice and is shown once, so it stays until you close it.
  rerender(table(asked, [drew, seen]));
  const look = screen.getByRole("dialog", { name: "Bea's hand" });
  fireEvent.click(within(look).getByRole("button", { name: "Close" }));
  expect(document.activeElement).toBe(
    screen.getByRole("dialog", { name: "Defend against an effect" }),
  );
});

/** The whole table with its result and Help, and how to give it the next view. */
function mountTable(first: ReturnType<typeof view>) {
  const onDecide = vi.fn();
  const table = (gameView: typeof first) => (
    <Table
      game={{ game: "g1", seq: 1, view: gameView, events: [], log: [] }}
      onDecide={onDecide}
      leaving={{ disabled: false, leave: vi.fn() }}
    />
  );
  const { rerender } = render(table(first));
  return {
    onDecide,
    update: (next: typeof first) => {
      rerender(table(next));
    },
  };
}

test("the result closes the reading and takes the focus; the final table can still be read", () => {
  const calm = view({ influencesInGame: ["Welfare"] });
  const { onDecide, update } = mountTable(calm);
  fireEvent.click(influence("Welfare"));
  update({
    ...calm,
    pending: null,
    result: { winners: [0], reason: "victory", scores: [1, 0] },
  });
  const result = screen.getByRole("dialog");
  expect(result.getAttribute("aria-label")).toBe("Game result");
  expect(result.contains(document.activeElement)).toBe(true);

  fireEvent.click(within(result).getByRole("button", { name: "Explore the table" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(influence("Welfare"));
  fireEvent.click(influence("Welfare"));
  expect(screen.getByRole("dialog", { name: "Welfare" })).toBeTruthy();
  expect(onDecide).not.toHaveBeenCalled();
});

test("the result that came under Help takes the focus, and gives it to where all began", () => {
  const calm = view({ influencesInGame: ["Welfare"] });
  const { update } = mountTable(calm);
  influence("Welfare").focus();
  fireEvent.click(influence("Welfare"));
  fireEvent.keyDown(screen.getByRole("dialog", { name: "Welfare" }), { key: "?" });
  const help = screen.getByRole("dialog", { name: "Rulebook help" });
  update({
    ...calm,
    pending: null,
    result: { winners: [0], reason: "victory", scores: [1, 0] },
  });
  expect(help.contains(document.activeElement)).toBe(true);

  fireEvent.keyDown(help, { key: "Escape" });
  expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Game result" }));
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(influence("Welfare"));
});

test("Help closed over a choice that took the reading's place gives the focus to the choice", () => {
  const calm = view({ influencesInGame: ["Welfare"] });
  const { update } = mountTable(calm);
  fireEvent.click(influence("Welfare"));
  fireEvent.keyDown(screen.getByRole("dialog", { name: "Welfare" }), { key: "?" });
  const help = screen.getByRole("dialog", { name: "Rulebook help" });
  const options = [{ id: "decline", label: "Decline" }];
  update({ ...calm, pending: { id: "d9", seat: 0, kind: "defence", options } });
  expect(help.contains(document.activeElement)).toBe(true);

  fireEvent.keyDown(help, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Rulebook help" })).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole("dialog", { name: "Defend against an effect" }),
  );

  // Help opened and closed again gives the focus to the choice, which still has none to return.
  fireEvent.keyDown(document, { key: "?" });
  fireEvent.keyDown(document, { key: "Escape" });
  expect(document.activeElement).toBe(
    screen.getByRole("dialog", { name: "Defend against an effect" }),
  );

  // The choice came from under Help, which is gone: the focus goes back to where all began.
  update(calm);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(influence("Welfare"));
});

test("a Draft card button includes the engine's extra price", () => {
  const onDecide = mount(
    view({
      supply: [{ instance: "i1", cardId: "ks-inf-welfare" }],
      pending: {
        id: "d4",
        seat: 0,
        kind: "draft",
        options: [{ id: "i1", card: "i1", label: "Draft Welfare, pay 3", price: 3 }],
      },
    }),
  );
  const card = screen.getByRole("button", { name: "Draft · 3: Draft Welfare, pay 3" });
  expect(card.querySelector("[data-tag]")?.textContent).toBe("Draft · 3");
  fireEvent.click(card);
  expect(onDecide).toHaveBeenCalledWith("d4", "i1");
});
