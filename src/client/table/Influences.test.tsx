import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { GameState } from "../connection.ts";
import { COVER_ARM_MS } from "../phone/commit.ts";
import { player, view } from "../testing/view-fixture.ts";
import { PictureTable } from "./PictureTable.tsx";
import { Table } from "./Table.tsx";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const held = [
  { instance: "i1", cardId: "inf-quarantine" },
  { instance: "i2", cardId: "inf-lunar-alliance" },
];

/** `events` are what this seat was told so far; `latest` those of the last update only. */
function mount(
  gameView: ReturnType<typeof view>,
  events: GameState["events"] = [],
  latest: GameState["events"] = events,
) {
  const onDecide = vi.fn();
  render(
    <Table
      game={{
        game: "g1",
        seq: 1,
        view: gameView,
        events: latest,
        history: events,
        log: events.map((e) => e.text),
      }}
      onDecide={onDecide}
      leaving={{ disabled: false, leave: vi.fn() }}
    />,
  );
  return onDecide;
}

/**
 * A question tells the same on the desktop and on the phone: `check` reads it on each. Every option
 * has a button there, and the first one is sent. Only the history holds `events`.
 */
function onBoth(
  gameView: ReturnType<typeof view>,
  check: (dialog: HTMLElement) => void,
  events: GameState["events"] = [],
) {
  const { pending } = gameView;
  if (pending === null || !("options" in pending)) throw new Error("nothing is asked");
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  for (const shell of ["desktop", "phone"]) {
    window.history.replaceState(null, "", `/?shell=${shell}`);
    const onDecide = mount(gameView, events, []);
    act(() => vi.advanceTimersByTime(COVER_ARM_MS));
    const dialog = screen.getByRole("dialog");
    check(dialog);
    const [first] = pending.options.map(({ label }) => within(dialog).getByText(label));
    fireEvent.click(first);
    expect(onDecide.mock.calls, shell).toEqual([[pending.id, pending.options[0].id]]);
    cleanup();
  }
}

const config = { seats: 2, influences: true, kickstarter: false };
const SPYBOT = { instance: "a1", cardId: "agt-spybot-py" };

/** Ann may defend against Spybot.py. `actor` is the seat that played it, if the engine says so. */
const defending = (
  actor?: number,
  play: ReturnType<typeof view>["play"] = [SPYBOT],
  op = "look_at_opponent_hand",
) => {
  const by = { action: { op }, ...(actor === undefined ? {} : { actor }) };
  return view({
    config,
    hand: held,
    play,
    pending: {
      id: "d12",
      seat: 0,
      kind: "defence",
      options: [
        { id: "decline", label: "Do not defend", ...by },
        { id: "i1", card: "i1", label: "Discard Quarantine to defend", ...by },
        { id: "i2", card: "i2", label: "Discard Lunar Alliance to defend", ...by },
      ],
    },
  });
};
/** The buttons that send. The last button sets the choice aside and sends nothing. */
const answersOf = (dialog: HTMLElement) => {
  const buttons = within(dialog).getAllByRole("button");
  expect(buttons.pop()?.textContent).toBe("Hide and look at the table");
  return buttons;
};
const namesOf = (dialog: HTMLElement) => answersOf(dialog).map(({ textContent }) => textContent);

test.each([
  ["Do not defend", "decline"],
  ["Discard Quarantine to defend", "i1"],
  ["Discard Lunar Alliance to defend", "i2"],
])("D12 names the Agent and action, and %s sends its choice", (label, id) => {
  const onDecide = mount(defending(1));
  const dialog = screen.getByRole("dialog", { name: "Bea played Spybot.py" });
  expect(within(dialog).getByRole("img", { name: "Spybot.py" })).toBeTruthy();
  expect(dialog.textContent).toMatch(/You are a target\..*Look at an opponent's hand/);
  expect(dialog.textContent).toMatch(/that opponent Discards a card/);
  expect(dialog.textContent).toContain("You may defend with an Influence from your hand.");
  // The way out stands last; the others keep the engine's order.
  expect(namesOf(dialog)).toEqual([
    "Discard Quarantine to defend",
    "Discard Lunar Alliance to defend",
    "Do not defend",
  ]);
  fireEvent.click(within(dialog).getByRole("button", { name: label }));
  expect(onDecide).toHaveBeenCalledExactlyOnceWith("d12", id);
});

test.each([
  ["your own Agent", defending(0), "You played Spybot.py", true],
  ["no actor", defending(), "Defend against an effect: Spybot.py", true],
  ["an actor who is not in the game", defending(5), "Defend against an effect: Spybot.py", true],
  ["no Agent in play", defending(1, []), "Defend against an effect", false],
])("D12 with %s says only what the view knows", (_, asked, title, shown) => {
  mount(asked);
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByRole("heading").textContent).toBe(title);
  // An Influence that would defend is never drawn as the Agent.
  expect(within(dialog).queryAllByRole("img")).toHaveLength(shown ? 1 : 0);
  if (!shown)
    expect(dialog.textContent).toContain("An action is about to affect you or your Base.");
  expect(namesOf(dialog)).toHaveLength(3);
});

test.each([
  ["look_at_opponent_hand", true],
  ["that_opponent_discards", true],
  ["target_discards", true],
  ["opponent_resells", true],
  ["steal_credits", true],
  ["steal_module", true],
  // These reach players whom nobody chose, or yourself.
  ["flip", false],
  ["each_opponent_discards", false],
  ["discard", false],
  ["something_new", false],
])("D12 against %s says that you are a target: %s", (op, said) => {
  // With no Agent in play the rest is still said.
  for (const play of [[SPYBOT], []])
    onBoth(defending(1, play, op), (dialog) => {
      expect(screen.queryByText("You are a target.") !== null).toBe(said);
      expect(within(dialog).queryAllByRole("img")).toHaveLength(play.length);
      const does = play.length > 0 ? /Look at an opponent's hand/ : /An action is about/;
      expect(dialog.textContent).toMatch(does);
      expect(dialog.textContent).toContain("You may defend with an Influence from your hand.");
    });
});

test.each([
  [1, "Bea chose Imbrium"],
  [0, "You chose Imbrium"],
])("D12 against a Station's Steal shows the Station, chosen by seat %s", (actor, title) => {
  const asked = defending(actor, [], "steal_credits");
  const { pending } = asked;
  if (pending === null || !("options" in pending)) throw new Error("nothing is asked");
  const bea = player(1);
  const station = { ...bea.base.station, instance: "s1", cardId: "stn-imbrium" };
  const gameView = {
    ...asked,
    players: [player(0), { ...bea, base: { ...bea.base, station } }],
    pending: {
      ...pending,
      options: pending.options.map((option) => ({ ...option, source: "s1" })),
    },
  };
  onBoth(gameView, (dialog) => {
    expect(within(dialog).getAllByRole("heading")[0].textContent).toBe(title);
    expect(within(dialog).getByRole("img", { name: "Imbrium" })).toBeTruthy();
    expect(dialog.textContent).toMatch(/You are a target\..*Steal ¢3 Credits/);
  });
});

test.each(["choose_one", "defer"])("%s says what the card says", (kind) => {
  // Any of the options may name the card.
  const options = ["Now", "Later"].map((label, at) => ({ id: label, label, card: at && "a1" }));
  onBoth(view({ play: [SPYBOT], pending: { id: "d3", seat: 0, kind, options } }), (dialog) => {
    expect(within(dialog).getByRole("img", { name: "Spybot.py" })).toBeTruthy();
    expect(dialog.textContent).toMatch(/Look at an opponent's hand/);
    // On the phone that is Close, above the text. On the desktop it is an answer under the text.
    const [first] = within(dialog).getAllByRole("button");
    expect(document.activeElement).toBe(first);
    const told = document.getElementById(dialog.getAttribute("aria-describedby") ?? "");
    if (first.textContent === "Now") expect(told?.textContent).toMatch(/^On playing.*a card\]$/);
  });
});

const COWBOY = { instance: "o1", cardId: "inf-space-cowboy-capitalism" };
const BUREAUCRACY = { instance: "o2", cardId: "inf-runaway-bureaucracy" };

/** Ann chooses which of `cards` resolves next. */
const ordering = (
  cards: readonly { readonly instance: string; readonly name: string; readonly actor?: number }[],
  overrides: Parameters<typeof view>[0] = {},
  id = "d13",
) =>
  view({
    config,
    supply: [COWBOY, BUREAUCRACY],
    pending: {
      id,
      seat: 0,
      kind: "order",
      options: cards.map(({ instance, name, ...by }, at) => ({
        id: String(at),
        card: instance,
        label: `Resolve ${name} next`,
        ...by,
      })),
    },
    ...overrides,
  });
const PAIR = [
  { instance: "o1", name: "Space Cowboy Capitalism", actor: 0 },
  { instance: "o2", name: "Runaway Bureaucracy", actor: 0 },
];
const rows = () => within(screen.getByRole("dialog")).getAllByRole("listitem");

test.each([0, 1])("D13 shows each card with its effect, and choice %i sends its own id", (at) => {
  const onDecide = mount(ordering(PAIR));
  const dialog = screen.getByRole("dialog", { name: "Choose the order" });
  expect(dialog.textContent).toContain("Which effect resolves next?");
  expect(rows()).toHaveLength(2);
  expect(answersOf(dialog)).toHaveLength(2);
  const effects = [
    "When any player Drafts an Influence (incl. this one): THEN that player Steals two Credits immediately",
    "When any player Drafts an Influence (incl. this one): THEN that player Discards two cards immediately",
  ];
  for (const [index, { name }] of PAIR.entries()) {
    const row = within(rows()[index]);
    expect(row.getByRole("img", { name })).toBeTruthy();
    expect(row.getByRole("heading").textContent).toBe(name);
    expect(row.getByText(effects[index], { exact: true })).toBeTruthy();
    expect(row.getByRole("button", { name: `Resolve ${name} next` })).toBeTruthy();
  }
  // You resolve both, so nobody is named.
  expect(dialog.textContent).not.toContain("resolves this effect");
  fireEvent.click(within(rows()[at]).getByRole("button"));
  expect(onDecide).toHaveBeenCalledExactlyOnceWith("d13", String(at));
});

test("D13 names another player who resolves an effect, and nobody it does not know", () => {
  const cards = [
    { ...PAIR[0], actor: 1 },
    { ...PAIR[1], actor: 5 },
    { instance: "yours", name: "Quarantine", actor: 0 },
  ];
  onBoth(ordering(cards), () => {
    expect(rows()[0].textContent).toContain("Bea resolves this effect.");
    expect(rows()[1].textContent).not.toContain("resolves this effect");
    expect(rows()[2].textContent).not.toContain("resolves this effect");
  });
});

test("D13 finds a card that was just drafted, and a lost one keeps its button", () => {
  const drafted = {
    type: "card_drafted",
    seat: 1,
    card: BUREAUCRACY,
    text: "Player 2 drafted Runaway Bureaucracy.",
  } as const;
  const lost = { instance: "gone", name: "Quarantine", actor: 1 };
  const check = () => {
    expect(rows()[0].textContent).toBe("Bea resolves this effect.Resolve Quarantine next");
    expect(within(rows()[0]).queryByRole("img")).toBeNull();
    expect(within(rows()[1]).getByRole("img", { name: "Runaway Bureaucracy" })).toBeTruthy();
    expect(rows()[1].textContent).toMatch(/Discards two cards immediately/);
  };
  // The draft was an update ago: only the history still names the card.
  onBoth(ordering([lost, PAIR[1]], { supply: [] }), check, [drafted]);
  onBoth(ordering([lost, PAIR[1]]), check);
  onBoth(ordering([lost, { ...PAIR[1], instance: "gone too" }]), () => {
    expect(screen.queryByRole("dialog")?.querySelector("img")).toBeNull();
  });
});

test("D13 asked again shows what is left, from its top and with the focus on no button", () => {
  const LAST = { instance: "o3", cardId: "ks-inf-credit-reform" };
  const supply = [COWBOY, BUREAUCRACY, LAST];
  const third = { instance: "o3", name: "Credit Reform", actor: 0 };
  const table = (gameView: ReturnType<typeof view>) => (
    <PictureTable view={gameView} log={[]} onDecide={vi.fn()} />
  );
  const { rerender } = render(table(ordering([...PAIR, third], { supply })));
  const buttons = () => within(screen.getByRole("dialog")).getAllByRole("button");
  buttons()[2].focus();
  const body = screen.getByRole("list", { name: "Effects" }).parentElement;
  if (body === null) throw new Error("no body");
  body.scrollTop = 90;
  rerender(table(ordering([PAIR[1], third], { supply }, "d14")));
  expect(namesOf(screen.getByRole("dialog"))).toEqual([
    "Resolve Runaway Bureaucracy next",
    "Resolve Credit Reform next",
  ]);
  expect(document.activeElement).toBe(screen.getByRole("dialog"));
  expect(body.scrollTop).toBe(0);
});

test("an order and a defence take the focus themselves, Choose one gives it to its first button", () => {
  const calm = view({ supply: [COWBOY, BUREAUCRACY], influencesInGame: ["Welfare"] });
  const one = view({
    ...calm,
    pending: {
      id: "d11",
      seat: 0,
      kind: "choose_one",
      options: [
        { id: "0", label: "Draw" },
        { id: "1", label: "Build" },
      ],
    },
  });
  const table = (gameView: ReturnType<typeof view>) => (
    <PictureTable view={gameView} log={[]} onDecide={vi.fn()} />
  );
  const { rerender } = render(table(calm));
  const from = screen.getByRole("button", { name: "Welfare" });
  from.focus();
  for (const asked of [defending(1), one, ordering(PAIR), one]) {
    rerender(table({ ...asked, influencesInGame: ["Welfare"] }));
    const dialog = screen.getByRole("dialog");
    const entered = asked === one ? within(dialog).getAllByRole("button")[0] : dialog;
    expect(document.activeElement).toBe(entered);
    // Focus that strays outside comes back to the same place.
    from.focus();
    expect(document.activeElement).toBe(entered);
  }
  rerender(table(calm));
  expect(document.activeElement).toBe(from);
});

test("only your counters show Influence progress from your hand", () => {
  mount(
    view({
      config: { seats: 2, influences: true, kickstarter: false },
      hand: [...held, { instance: "m1", cardId: "mod-depot" }],
      players: [
        player(0, { handSize: 3 }),
        {
          ...player(1, { handSize: 4 }),
          hand: [{ instance: "secret", cardId: "inf-quarantine" }],
        } as ReturnType<typeof player>,
      ],
    }),
  );
  expect(
    within(screen.getByRole("group", { name: "Ann (you)" })).getByLabelText("Influences 2 of 4")
      .textContent,
  ).toContain("2/4");
  const opponent = within(screen.getByRole("region", { name: "Opponents" })).getByRole("group", {
    name: "Bea",
  });
  expect(opponent.textContent).not.toMatch(/influence|2\/4/i);
  expect(opponent.querySelector('[aria-label*="Influence"]')).toBeNull();
});

const end = (winner: number, scores: number[]) =>
  ({
    type: "game_ended",
    reason: "victory",
    winners: [winner],
    scores,
    text: "The game ended.",
  }) as const;

test("a public reveal appears in the log and under the winner's name in the result", () => {
  const cards = [
    ...held,
    { instance: "i3", cardId: "inf-terran-embargo" },
    { instance: "i4", cardId: "inf-laikas-paradise" },
  ];
  const reveal = {
    type: "influences_revealed",
    seat: 1,
    cards,
    text: "Bea revealed 4 Influences: Quarantine, Lunar Alliance, Terran Embargo, Laika's Paradise.",
  } as const;
  mount(
    view({
      config: { seats: 2, influences: true, kickstarter: false },
      result: { reason: "victory", winners: [1], scores: [0, 1] },
    }),
    [reveal, end(1, [0, 1])],
  );
  const revealed = screen.getByRole("region", { name: "Bea's Influences" });
  expect(
    within(revealed)
      .getAllByRole("img")
      .map((card) => card.getAttribute("alt")),
  ).toEqual(["Quarantine", "Lunar Alliance", "Terran Embargo", "Laika's Paradise"]);
});

test("the result shows no cards of a player who did not win, and none that were not revealed", () => {
  const ended = (winner: number) =>
    view({
      config: { seats: 2, influences: true, kickstarter: false },
      hand: held,
      result: { reason: "victory", winners: [winner], scores: [1, 1] },
    });
  const reveal = {
    type: "influences_revealed",
    seat: 1,
    cards: held,
    text: "Bea revealed.",
  } as const;
  const revealed = () => screen.queryByRole("region", { name: /'s Influences$/ });
  mount(ended(0), [reveal, end(0, [1, 1])]);
  expect(screen.getByRole("dialog", { name: "Game result" })).toBeTruthy();
  expect(revealed()).toBeNull();
  cleanup();
  mount(ended(0));
  expect(revealed()).toBeNull();
});

test("the public reveal is written in the table log", () => {
  const reveal = {
    type: "influences_revealed",
    seat: 1,
    cards: held,
    text: "Bea revealed 2 Influences: Quarantine, Lunar Alliance.",
  } as const;
  mount(view(), [reveal]);
  expect(
    within(screen.getByRole("region", { name: "Log" })).getByText(/Bea revealed 2 Influences/),
  ).toBeTruthy();
});

test("Supply Influence shows its card and active effect", () => {
  mount(view({ supply: [{ instance: "s1", cardId: "inf-quarantine" }] }));
  const supply = screen.getByRole("region", { name: "Supply" });
  expect(within(supply).getByRole("img", { name: "Quarantine" })).toBeTruthy();
  expect(supply.textContent).toMatch(/Drafting other Influences.*FORBIDDEN/);
});
