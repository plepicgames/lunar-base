import { describe, expect, test } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { buildView } from "../testing/build-fixture.ts";
import { player, view } from "../testing/view-fixture.ts";
import { askedPane, panesWithOptions } from "./panes.ts";

type Options = Extract<NonNullable<GameView["pending"]>, { options: unknown }>["options"];

const GO_ON = { id: "go_on", label: "Go on" };

function asked(kind: string, options: Options, overrides: Partial<GameView> = {}): GameView {
  return view({
    supply: [{ instance: "s-1", cardId: "mod-depot" }],
    pending: { id: "d1", seat: 0, kind, options },
    ...overrides,
  });
}

function panes(state: GameView) {
  return { shown: askedPane(state), marked: [...panesWithOptions(state)].sort() };
}

describe("the pane a decision points at and the tabs it marks", () => {
  test("a Draft: Supply", () => {
    const draft = asked("draft", [{ id: "s-1", label: "Draft Depot", card: "s-1" }, GO_ON]);
    expect(panes(draft)).toEqual({ shown: "supply", marked: ["supply"] });
  });

  test("a Build: the Base", () => {
    expect(panes(buildView())).toEqual({ shown: "base", marked: ["base"] });
  });

  test("a Build with nothing but skip: none", () => {
    const skip = asked("build", [{ id: "skip", label: "Do not Build" }]);
    expect(panes(skip)).toEqual({ shown: null, marked: [] });
  });

  test("a Main Action: the Base with the boxes, unmarked because the buttons are in the bar", () => {
    const box = { id: "station-0:0", label: "Terran Outpost: Draft", card: "station-0", box: 0 };
    expect(panes(asked("main_action", [box]))).toEqual({ shown: "base", marked: [] });
  });

  test.each([
    ["target", { id: "t", label: "Bea", target: 1 }],
    ["exchange_station", { id: "x", label: "Exchange with Bea", target: 1 }],
    ["flip", { id: "f", label: "Flip Bea's Station", seats: [1] }],
  ])("%s: the players", (kind, option) => {
    expect(panes(asked(kind, [option, GO_ON]))).toEqual({ shown: "players", marked: ["players"] });
  });

  test("a target without a seat is in the bar, so no pane", () => {
    const stranded = asked("target", [{ id: "t", label: "Nobody" }]);
    expect(panes(stranded)).toEqual({ shown: null, marked: [] });
  });

  describe("a Module to steal", () => {
    const holder = (seat: number) => {
      const { base } = player(seat);
      const module = { instance: `m${String(seat)}`, cardId: "mod-depot", x: 1, y: 0, q: 0 };
      return player(seat, { base: { ...base, modules: [{ ...module, q: 0 }] } });
    };
    const players = [player(0), holder(1), holder(2)];
    const steal = (seat: number) => ({
      id: `m${String(seat)}`,
      label: "Steal Depot",
      card: `m${String(seat)}`,
      target: seat,
    });

    test("from one player: the Base, which shows theirs", () => {
      expect(panes(asked("steal_module", [steal(1)], { players }))).toEqual({
        shown: "base",
        marked: ["base"],
      });
    });

    test("from several: the Base, and the players for the other Bases", () => {
      expect(panes(asked("steal_module", [steal(1), steal(2)], { players }))).toEqual({
        shown: "base",
        marked: ["base", "players"],
      });
    });
  });

  test.each(["agent", "discard", "resell"])("%s: none, the hand is always on screen", (kind) => {
    const pick = { id: "c-1", label: "Depot", card: "c-1" };
    expect(panes(asked(kind, [pick, GO_ON]))).toEqual({ shown: null, marked: [] });
  });

  test("a choice in a dialog: none", () => {
    const choice = { id: "0", label: "Gain 2 Credits", card: "station-0" };
    expect(panes(asked("choose_one", [choice]))).toEqual({ shown: null, marked: [] });
  });

  test("another player's decision, or none: none", () => {
    expect(panes(view({ pending: { seat: 1, kind: "draft" } }))).toEqual({
      shown: null,
      marked: [],
    });
    expect(panes(view())).toEqual({ shown: null, marked: [] });
  });
});
