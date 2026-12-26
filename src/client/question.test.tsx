import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameView } from "../protocol/messages.ts";
import type { GameState } from "./connection.ts";
import { COVER_ARM_MS } from "./phone/commit.ts";
import { Table } from "./table/Table.tsx";
import { player, view } from "./testing/view-fixture.ts";

// A question tells the player the same facts on the desktop and on the phone (architecture,
// Decisions D3, D7, D12 and D13). How each table draws them is tested beside each table.

beforeEach(() => {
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

const COWBOY = { instance: "o1", cardId: "inf-space-cowboy-capitalism" };
const BUREAUCRACY = { instance: "o2", cardId: "inf-runaway-bureaucracy" };
const STEALS = /THEN that player Steals two Credits immediately/;
const DISCARDS = /THEN that player Discards two cards immediately/;

describe.each(["desktop", "phone"])("on the %s", (shell) => {
  /** The question in its dialog, and what was sent. */
  function ask(
    kind: string,
    options: Options,
    more: Partial<GameView> = {},
    history: GameState["events"] = [],
  ) {
    if (shell === "phone") window.history.replaceState(null, "", "/?shell=phone");
    const onDecide = vi.fn();
    const players = [player(0), player(1), player(2, { name: "Cy" })];
    const asked = view({ players, pending: { id: "d1", seat: 0, kind, options }, ...more });
    // What happened came with earlier updates: only the history still holds it.
    const game: GameState = { game: "g1", seq: 1, view: asked, events: [], history, log: [] };
    render(<Table game={game} onDecide={onDecide} onLeave={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(COVER_ARM_MS);
    });
    return { dialog: screen.getByRole("dialog"), onDecide };
  }
  const answers = (dialog: HTMLElement, onDecide: ReturnType<typeof vi.fn>, options: Options) => {
    // Every option has a button, and the last one still sends.
    const buttons = options.map(({ label }) => within(dialog).getByRole("button", { name: label }));
    fireEvent.click(buttons.at(-1) as HTMLElement);
    expect(onDecide.mock.calls).toEqual([["d1", options.at(-1)?.id]]);
  };

  test.each([
    ["choose_one", "Draw", "That opponent Discards"],
    ["defer", "Resolve the text now", "Resolve the text after the current card"],
  ])("%s says what the card says", (kind, ...labels) => {
    // The first option names no card: any of them may.
    const options = labels.map((label, at) => ({
      id: String(at),
      label,
      ...(at === 0 ? {} : { card: "a1" }),
    }));
    const { dialog, onDecide } = ask(kind, options, {
      play: [{ instance: "a1", cardId: "agt-spybot-py" }],
    });
    expect(within(dialog).getByRole("img", { name: "Spybot.py" })).toBeDefined();
    expect(dialog.textContent).toMatch(/Look at an opponent's hand/);
    answers(dialog, onDecide, options);
  });

  const defence = (op: string): Options => [
    { id: "i1", label: "Discard Quarantine to defend", card: "i1", action: { op }, actor: 1 },
    { id: "decline", label: "Do not defend", action: { op }, actor: 1 },
  ];
  const hand = [{ instance: "i1", cardId: "inf-quarantine" }];

  test.each([
    ["look_at_opponent_hand", true],
    ["steal_credits", true],
    // Double Agent Flips the neighbours of its target.
    ["flip", false],
    ["something_new", false],
  ])("a defence against %s says that you are a target: %s", (op, said) => {
    const play = [{ instance: "a1", cardId: "agt-spybot-py" }];
    const { dialog } = ask("defence", defence(op), { hand, play });
    expect(within(dialog).queryByText("You are a target.") !== null).toBe(said);
    expect(dialog.textContent).toMatch(/Look at an opponent's hand/);
    expect(dialog.textContent).toContain("You may defend with an Influence from your hand.");
  });

  test("a defence without its Agent still says what it knows", () => {
    const options = defence("steal_credits");
    const { dialog, onDecide } = ask("defence", options, { hand });
    expect(within(dialog).queryByRole("img")).toBeNull();
    expect(dialog.textContent).toContain("You are a target.");
    expect(dialog.textContent).toContain("An Agent action is about to affect you or your Base.");
    expect(dialog.textContent).toContain("You may defend with an Influence from your hand.");
    answers(dialog, onDecide, options);
  });

  const order = (...actors: number[]): Options =>
    actors.map((actor, at) => ({
      id: String(at),
      label: `Resolve effect ${String(at + 1)} next`,
      card: `o${String(at + 1)}`,
      actor,
    }));
  const rowOf = (dialog: HTMLElement, name: string) =>
    within(dialog).getByRole("button", { name }).closest("li")?.textContent ?? "";

  test("an order says which effects another player resolves", () => {
    const { dialog } = ask("order", order(1, 0), { supply: [COWBOY, BUREAUCRACY] });
    expect(rowOf(dialog, "Resolve effect 1 next")).toContain("Bea resolves this effect.");
    expect(rowOf(dialog, "Resolve effect 2 next")).not.toContain("resolves this effect");
  });

  test("a card that is not found costs an order only its own picture and text", () => {
    const options = order(1, 7);
    const { dialog, onDecide } = ask("order", options, { supply: [BUREAUCRACY] });
    expect(within(dialog).getAllByRole("img")).toHaveLength(1);
    const lost = rowOf(dialog, "Resolve effect 1 next");
    expect(lost).toBe("Bea resolves this effect.Resolve effect 1 next");
    expect(rowOf(dialog, "Resolve effect 2 next")).toMatch(DISCARDS);
    // Nobody has seat 7.
    expect(rowOf(dialog, "Resolve effect 2 next")).not.toContain("resolves this effect");
    answers(dialog, onDecide, options);
  });

  test("a card drafted into another hand is named by the event of its Draft", () => {
    const text = "Player 2 drafted Space Cowboy Capitalism.";
    const { dialog } = ask("order", order(1, 0), { supply: [BUREAUCRACY] }, [
      { type: "card_drafted", seat: 1, card: COWBOY, text },
    ]);
    expect(within(dialog).getByRole("img", { name: "Space Cowboy Capitalism" })).toBeDefined();
    expect(rowOf(dialog, "Resolve effect 1 next")).toMatch(STEALS);
  });

  test("an order none of whose cards is found keeps every button", () => {
    const options = order(0, 0);
    const { dialog, onDecide } = ask("order", options);
    expect(within(dialog).queryByRole("img")).toBeNull();
    answers(dialog, onDecide, options);
  });
});
