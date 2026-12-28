import type { ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { resetSwitches } from "../moments/switches.ts";
import { reportUrl } from "../report.ts";
import type { GameState } from "../connection.ts";
import type { LogEvent } from "../table/Log.tsx";
import { player, view } from "../testing/view-fixture.ts";
import { COVER_ARM_MS } from "./commit.ts";
import { useLeaving } from "../sending.ts";
import { Table } from "../table/Table.tsx";

// Log, More and the end of the game on the phone table. The browser tests press the buttons by
// touch; these say what each sheet holds and what leaves.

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

const event = (type: string, text: string, fields: object = {}) =>
  ({ type, text, ...fields }) as unknown as LogEvent;

/** The table with the lock that the app holds. */
function Leavable({
  onLeave,
  ...props
}: Omit<ComponentProps<typeof Table>, "leaving"> & { readonly onLeave: () => void }) {
  const leaving = useLeaving("g1", onLeave, props.interrupted === true);
  return <Table {...props} leaving={leaving} />;
}

function mount(first: GameView, history: readonly LogEvent[] = []) {
  const onLeave = vi.fn();
  const table = (now: GameView, events: readonly LogEvent[], interrupted = false) => (
    <Leavable
      game={{
        game: "g1",
        seq: 1,
        view: now,
        events: [],
        // The connection keeps the newest 200.
        history: events.slice(-200) as GameState["events"],
        log: events.slice(-200).map(({ text }) => text),
        dropped: Math.max(0, events.length - 200),
      }}
      onDecide={vi.fn()}
      onLeave={onLeave}
      interrupted={interrupted}
    />
  );
  const { rerender } = render(table(first, history));
  return {
    onLeave,
    update: (next: GameView, events = history, interrupted = false) => {
      rerender(table(next, events, interrupted));
    },
  };
}

const wait = (ms = COVER_ARM_MS) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const top = () => {
  const dialogs = screen.getAllByRole("dialog");
  return dialogs[dialogs.length - 1];
};
const press = (name: string | RegExp, scope = document.body) => {
  fireEvent.click(within(scope).getByRole("button", { name }));
};

const influences = {
  config: { seats: 2, influences: true, kickstarter: false },
  influencesInGame: ["Quarantine", "Lunar Alliance"],
  hand: [
    { instance: "c1", cardId: "inf-quarantine" },
    { instance: "c2", cardId: "mod-depot" },
  ],
};

describe("More", () => {
  test("shows everyone's counters against the targets, and only your own Influences", () => {
    mount(
      view({
        ...influences,
        players: [
          player(0, { credits: 12, achievements: ["rover"] }),
          player(1, { colonists: 7, handSize: 6 }),
        ],
      }),
    );
    press("More");
    const rows = within(within(top()).getByRole("list", { name: "Players" })).getAllByRole(
      "listitem",
    );
    expect(rows.map((row) => row.textContent)).toEqual([
      "Ann (you)12/200/101/5Hand 2Influences 1/4",
      "Bea3/207/100/5Hand 6",
    ]);
    expect(within(rows[1]).getByRole("img", { name: "Colonists 7 of 10" })).toBeDefined();
  });

  test("says who is no human, and who is away", () => {
    mount(
      view({ players: [player(0), player(1, { kind: "bot" }), player(2, { connected: false })] }),
    );
    press("More");
    const rows = within(within(top()).getByRole("list", { name: "Players" })).getAllByRole(
      "listitem",
    );
    expect(rows.map((row) => /non-human|away/.exec(row.textContent)?.[0])).toEqual([
      undefined,
      "non-human",
      "away",
    ]);
  });

  test("says what wins in the desktop's sentence, and Help adds what a tie does", () => {
    const targets = { credits: 20, colonists: 12, achievements: 6 };
    mount(view({ ...influences, targets }));
    press("More");
    const goal =
      "To win: 20 Credits, 12 colonists or 6 achievements, " +
      "or 4 Influences in your hand at the end of your turn";
    expect(top().querySelector("[data-goal]")?.textContent).toBe(goal);
    press("Rules help", top());
    const how = within(top()).getByRole("region", { name: "How to win" });
    expect(how.textContent).toContain(goal);
    expect(how.textContent).toContain("a tie is shared");
  });

  test("has the loudspeaker and the cogwheel in its head, as the desktop table has", () => {
    mount(view({ players: [player(0), player(1)] }));
    press("More");
    const sound = within(top()).getByRole("button", { name: "Sound" });
    expect(sound.getAttribute("aria-pressed")).toBe("false");
    press("Settings", top());
    const settings = within(within(top()).getByRole("group", { name: "Settings" }));
    expect(settings.getAllByRole("switch").map((one) => one.closest("label")?.textContent)).toEqual(
      ["Fancy visuals", "Background musicPlays when the sound is on"],
    );
    fireEvent.click(settings.getByRole("switch", { name: "Fancy visuals" }));
    expect(window.localStorage.getItem("lunar-base.fancy")).toBe("off");
    resetSwitches();
  });

  test("a press on a switch in the head is no drag: the sheet stays", () => {
    mount(view({ players: [player(0), player(1)] }));
    press("More");
    press("Settings", top());
    const fancy = within(top()).getByRole("switch", { name: "Fancy visuals" });
    fireEvent.pointerDown(fancy, { pointerId: 1, clientY: 300 });
    fireEvent.pointerMove(fancy, { pointerId: 1, clientY: 600 });
    fireEvent.pointerUp(fancy, { pointerId: 1, clientY: 600 });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    // The title beside it still drags the sheet down.
    const title = within(top()).getByRole("heading", { name: "Game" });
    fireEvent.pointerDown(title, { pointerId: 1, clientY: 300 });
    fireEvent.pointerUp(title, { pointerId: 1, clientY: 600 });
    wait(1000);
    expect(screen.queryAllByRole("dialog")).toHaveLength(0);
  });

  test("an achievement is named in words", () => {
    mount(view({ players: [player(0, { achievements: ["cyber_head"] }), player(1)] }));
    press("More");
    expect(within(top()).getByRole("img", { name: "Achievement cyber head" })).toBeDefined();
  });

  test("an Influence in this game opens its card, and nothing there answers", () => {
    mount(view(influences));
    press("More");
    press("Lunar Alliance", top());
    expect(within(top()).getByRole("heading", { level: 2 }).textContent).toBe("Lunar Alliance");
    expect(top().textContent).toContain("Influences in this game · Influence");
    expect(top().textContent).toContain("2 of 2");
    expect(document.querySelector("[data-commit]")).toBeNull();
  });

  test("the report links carry what the desktop's carry", () => {
    mount(view());
    press("More");
    const link = (name: string) =>
      within(top()).getByRole("link", { name }).getAttribute("href") ?? "";
    const facts = {
      screen: "table",
      game: "g1",
      turn: 3,
      build: "dev",
      userAgent: navigator.userAgent,
    } as const;
    expect(link("Report a problem")).toBe(reportUrl(facts, "problem"));
    expect(link("Suggest a change")).toBe(reportUrl(facts, "idea"));
  });

  test("Help opens over it, closes, and gives the focus back", () => {
    mount(view());
    press("More");
    const help = within(top()).getByRole("button", { name: "Rules help" });
    help.focus();
    fireEvent.click(help);
    expect(within(top()).getByRole("heading", { name: "Rulebook help" })).toBeDefined();
    press("Close", top());
    expect(document.activeElement).toBe(help);
  });

  test("a watcher has no hand, no Influences of their own and no game to leave", () => {
    mount(view({ ...influences, you: null, hand: [] }));
    expect(screen.getByText("You are watching")).toBeDefined();
    press("More");
    expect(within(top()).queryByRole("button", { name: "Leave game" })).toBeNull();
    expect(top().textContent).not.toContain("Influences 0/4");
  });
});

describe("Leave game", () => {
  const ask = () => {
    press("More");
    wait();
    const leave = within(top()).getByRole("button", { name: "Leave game" });
    expect(leave.getAttribute("aria-haspopup")).toBe("dialog");
    press("Leave game", top());
    expect(within(top()).getByRole("heading", { name: "Leave game?" })).toBeDefined();
  };

  test("asks once, takes no press for 700 ms, and leaves once", () => {
    const { onLeave } = mount(view());
    ask();
    press("Leave game", top());
    wait(COVER_ARM_MS - 1);
    press("Leave game", top());
    expect(onLeave).not.toHaveBeenCalled();
    wait(1);
    press("Leave game", top());
    expect(onLeave).toHaveBeenCalledTimes(1);
    // The table stays until the server answers; it cannot be asked twice.
    const again = within(top()).getByRole("button", { name: "Leave game" });
    expect((again as HTMLButtonElement).disabled).toBe(true);
  });

  test("Stay has the focus, and leaves nothing", () => {
    const { onLeave } = mount(view());
    ask();
    expect(document.activeElement?.textContent).toBe("Stay");
    press("Stay", top());
    wait();
    expect(screen.queryByRole("heading", { name: "Leave game?" })).toBeNull();
    expect(onLeave).not.toHaveBeenCalled();
  });

  test("while the connection is down nothing leaves; after it, one may leave again", () => {
    const game = view();
    const { onLeave, update } = mount(game);
    ask();
    wait();
    update(game, [], true);
    press("Leave game", top());
    expect(onLeave).not.toHaveBeenCalled();
    update(game, [], false);
    wait();
    press("Leave game", top());
    expect(onLeave).toHaveBeenCalledTimes(1);
    update(game, [], true);
    update(game, [], false);
    wait();
    press("Leave game", top());
    expect(within(top()).getByRole("heading", { name: "Leave game?" })).toBeDefined();
  });
});

const history = [
  event("turn_started", "Player 1 started turn 3.", { seat: 0, turn: 3 }),
  event("card_drafted", "Player 1 drafted Depot.", {
    seat: 0,
    card: { instance: "c9", cardId: "mod-depot" },
  }),
  event("shuttles_arrived", "The Shuttles arrived."),
  event(
    "station_flipped",
    "Player 1's Station Flipped to Shackleton, Player 2's to Terran Outpost.",
    {
      flips: [
        { seat: 0, card: { instance: "s0", cardId: "stn-shackleton" } },
        { seat: 1, card: { instance: "s1", cardId: "stn-terran-outpost" } },
      ],
    },
  ),
];

describe("the Log", () => {
  test("heads each turn, names the players, and a line reads the cards it names", () => {
    mount(view(), history);
    press("Log");
    expect(within(top()).getByRole("heading", { level: 3 }).textContent).toBe("Turn 3 · Ann (you)");
    expect(
      within(top())
        .getAllByRole("listitem")
        .map((line) => line.textContent),
    ).toEqual([
      "Turn 3 · Ann (you)",
      "Ann drafted Depot.",
      "The Shuttles arrived.",
      "Ann's Station Flipped to Shackleton, Bea's to Terran Outpost.",
    ]);
    fireEvent.click(within(top()).getByText("Terran Outpost"));
    expect(within(top()).getByRole("heading", { level: 2 }).textContent).toBe("Terran Outpost");
    expect(top().textContent).toContain("Log · Station");
    expect(top().textContent).toContain("2 of 2");
  });

  test("a player named as a card is no link to it, and a tap on the name reads the first card", () => {
    const flips = [
      { seat: 0, card: { instance: "s0", cardId: "stn-shackleton" } },
      { seat: 1, card: { instance: "s1", cardId: "stn-terran-outpost" } },
    ];
    const text = "Player 2 Flipped Shackleton and Terran Outpost.";
    mount(view({ players: [player(0), player(1, { name: "Terran Outpost" })] }), [
      event("station_flipped", text, { flips }),
    ]);
    press("Log");
    const line = within(top()).getByRole("listitem");
    expect(line.textContent).toBe("Terran Outpost Flipped Shackleton and Terran Outpost.");
    const named = [...line.querySelectorAll<HTMLElement>("[data-named]")];
    expect(named.map(({ dataset }) => dataset["named"])).toEqual(["s0", "s1"]);
    fireEvent.click(within(line).getByRole("button"));
    expect(within(top()).getByRole("heading", { level: 2 }).textContent).toBe("Shackleton");
  });

  test("a divider lies before what happened since your last choice", () => {
    const options = [{ id: "a", label: "A" }];
    const asked = view({ pending: { id: "d1", seat: 0, kind: "something_new", options } });
    const { update } = mount(asked, history.slice(0, 1));
    wait();
    press("A");
    const divided = () =>
      within(top())
        .getAllByRole("listitem")
        .flatMap(({ textContent }, at) =>
          textContent.startsWith("Since your last choice") ? [at] : [],
        );
    update(view({ pending: { seat: 1, kind: "draft" } }), history.slice(0, 1));
    press("Log");
    // Nothing has happened since.
    expect(divided()).toEqual([]);
    update(view(), history);
    expect(divided()).toEqual([1]);
    expect(within(top()).getAllByRole("listitem")[1].textContent).toBe(
      "Since your last choiceAnn drafted Depot.",
    );
  });

  test("the divider heads the sheet when more has happened than it holds", () => {
    const options = [{ id: "a", label: "A" }];
    const asked = view({ pending: { id: "d1", seat: 0, kind: "something_new", options } });
    const { update } = mount(asked, history);
    wait();
    press("A");
    const many = Array.from({ length: 250 }, () => history[2]);
    update(view(), [...history, ...many]);
    press("Log");
    const lines = within(top()).getAllByRole("listitem");
    expect(lines).toHaveLength(200);
    expect(lines[0].textContent).toBe("Since your last choiceThe Shuttles arrived.");
  });

  test("a turn that lacks its number or its seat keeps the sentence it came with", () => {
    mount(view(), [event("turn_started", "Player 1 started a turn.")]);
    press("Log");
    expect(within(top()).getByRole("listitem").textContent).toBe("Ann started a turn.");
    expect(within(top()).queryByRole("heading", { level: 3 })).toBeNull();
  });

  test("the prompt opens it while another player decides, and not while you do", () => {
    const { update } = mount(view({ pending: { seat: 1, kind: "draft" } }), history);
    wait(COVER_ARM_MS - 1);
    press(/^Bea is drafting a card/);
    expect(screen.queryByRole("dialog")).toBeNull();
    wait(1);
    press(/^Bea is drafting a card/);
    expect(within(top()).getByRole("heading", { level: 2 }).textContent).toBe("Log");
    press("Close", top());
    const options = [{ id: "a", label: "A" }];
    update(view({ pending: { id: "d1", seat: 0, kind: "target", options } }));
    expect(screen.queryByRole("button", { name: /^Choose a player/ })).toBeNull();
  });
});

describe("the end of the game", () => {
  const over = view({
    ...influences,
    result: { reason: "victory", winners: [1], scores: [0, 1] },
    players: [player(0), player(1, { credits: 21 })],
  });
  const reveal = event("influences_revealed", "Player 2 revealed 1 Influences: Quarantine.", {
    seat: 1,
    cards: [{ instance: "i1", cardId: "inf-quarantine" }],
  });

  const end = event("game_ended", "The game ended.", over.result ?? {});

  test("the next end that comes at once closes a card read from the result before it", () => {
    const { update } = mount(over, [reveal, end]);
    wait();
    fireEvent.click(within(top()).getByRole("button", { name: /Quarantine/ }));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    const next = {
      ...over,
      turn: { ...over.turn, number: over.turn.number + 2 },
      result: { reason: "victory" as const, winners: [0], scores: [1, 0] },
      extraRound: { turnsLeft: 0, previousWinners: [1] },
    };
    update(next, [reveal, end, event("game_ended", "The game ended.", next.result)]);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(within(top()).getByRole("heading", { level: 2 }).textContent).toBe("Ann wins");
    expect(within(top()).queryByRole("button", { name: /Quarantine/ })).toBeNull();
  });

  test("a game that goes on closes the result and a card over it; its next end opens anew", () => {
    const { update } = mount(over, [reveal, end]);
    wait();
    fireEvent.click(within(top()).getByRole("button", { name: /Quarantine/ }));
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    const extraRound = { turnsLeft: 2, previousWinners: [1] };
    update({ ...over, result: null, turn: { ...over.turn, number: 4 }, extraRound });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("One more turn each: 2 turns left");
    const turn = { ...over.turn, number: 5 };
    update({ ...over, turn, extraRound: { ...extraRound, turnsLeft: 0 } });
    expect(within(top()).getByRole("heading", { level: 2 }).textContent).toBe("Bea wins");
    press("Explore the table", top());
    update({ ...over, turn, extraRound: { ...extraRound, turnsLeft: 0 }, deck: 1 });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("where two goals are needed the stage says so, but for the round and the end", () => {
    const two = { ...influences, goalsNeeded: 2 as const };
    const said = () => screen.queryByText("To win: two goals at once");
    const { update } = mount(view(two));
    expect(said()).not.toBeNull();
    // It is no news, so nothing announces it.
    expect(screen.queryByRole("status")).toBeNull();
    update(view({ ...two, extraRound: { turnsLeft: 2, previousWinners: [1] } }));
    expect(said()).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("One more turn each: 2 turns left");
    update({ ...over, goalsNeeded: 2 });
    expect(said()).toBeNull();
    update(view(influences));
    expect(said()).toBeNull();
  });

  test("the next end that comes while the result is open does not open it twice", () => {
    const { update } = mount(over);
    update({ ...over, turn: { ...over.turn, number: 5 } });
    press("Explore the table", top());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("the result opens by itself once, says who won with what, and shows their Influences", () => {
    mount(over, [reveal, end]);
    expect(within(top()).getByRole("heading", { level: 2 }).textContent).toBe("Bea wins");
    expect(within(top()).getByRole("img", { name: "Credits 21 of 20, met" })).toBeDefined();
    const revealed = within(top()).getByRole("region", { name: "Revealed Influences" });
    expect(within(revealed).getAllByRole("button")).toHaveLength(1);
    press("Explore the table", top());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region", { name: "Decision" }).textContent).toContain("Bea wins");
    press("Show result");
    expect(within(top()).getByRole("heading", { level: 2 }).textContent).toBe("Bea wins");
  });

  test("four Influences that won are marked in the winner's row, and in no other", () => {
    const cards = ["i1", "i2", "i3", "i4"].map((instance) => ({
      instance,
      cardId: "inf-quarantine",
    }));
    mount({ ...over, players: [player(0), player(1)] }, [{ ...reveal, cards } as LogEvent, end]);
    const rows = within(within(top()).getByRole("list", { name: "Players" })).getAllByRole(
      "listitem",
    );
    expect(rows.map((row) => row.textContent)).toEqual([
      "BeaWinnerscore 13/200/100/5Influences 4/4 ✓",
      "Ann (you)score 03/200/100/5",
    ]);
    const heard = within(rows[0])
      .getAllByRole("img")
      .map((counter) => counter.getAttribute("aria-label"));
    // The words of the desktop's result.
    expect(heard).toEqual([
      "Credits 3 of 20, not met",
      "Colonists 0 of 10, not met",
      "Achievements 0 of 5, not met",
      "Influences 4 of 4, met",
    ]);
  });

  test("it waits until what you read is closed", () => {
    const { update } = mount(view());
    press(/^Supply/);
    update(over);
    expect(within(top()).getByRole("heading", { level: 2 }).textContent).toMatch(/^Supply/);
    press("Close", top());
    expect(within(top()).getByRole("heading", { level: 2 }).textContent).toBe("Bea wins");
  });

  test("Back to lobby waits 700 ms, in the result and in the prompt, and leaves once", () => {
    const { onLeave } = mount(over);
    press("Back to lobby", top());
    expect(onLeave).not.toHaveBeenCalled();
    press("Explore the table", top());
    wait(COVER_ARM_MS - 1);
    press("Back to lobby");
    expect(onLeave).not.toHaveBeenCalled();
    wait(1);
    press("Back to lobby");
    press("Back to lobby");
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});
