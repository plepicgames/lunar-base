import { describe, expect, test } from "vitest";
import type { GameView } from "../../protocol/messages.ts";
import { player, view } from "../testing/view-fixture.ts";
import { outcomeOf } from "./result.ts";

const over = (
  winners: readonly number[],
  scores: readonly number[],
  more: Partial<GameView> = {},
) => view({ result: { reason: "victory", winners: [...winners], scores: [...scores] }, ...more });

const reveal = (seat: number, count: number) => ({
  type: "influences_revealed" as const,
  seat,
  cards: Array.from({ length: count }, (_, at) => ({
    instance: `i${String(at)}`,
    cardId: "inf-quarantine",
  })),
  text: "Somebody revealed Influences.",
});

const end = {
  type: "game_ended" as const,
  reason: "victory" as const,
  winners: [1],
  scores: [0, 1],
  text: "The game ended.",
};

/** What each row says of its player. */
const said = (outcome: ReturnType<typeof outcomeOf>) =>
  outcome?.standings.map(({ player: { name }, conditions }) => [
    name,
    ...conditions.filter(({ met }) => met).map(({ says }) => says),
  ]);

describe("the end of a game", () => {
  test("there is none while the game runs", () => {
    expect(outcomeOf(view(), [])).toBeNull();
  });

  test("the winners stand first, with the score of each, and the targets are the view's", () => {
    const outcome = outcomeOf(
      over([1], [0, 2], {
        targets: { credits: 20, colonists: 12, achievements: 6 },
        players: [player(0, { colonists: 10 }), player(1, { credits: 20, colonists: 12 })],
      }),
      [],
    );
    expect(outcome?.headline).toBe("Bea wins");
    expect(outcome?.standings.map(({ won, score }) => [won, score])).toEqual([
      [true, 2],
      [false, 0],
    ]);
    expect(said(outcome)).toEqual([["Bea", "Credits 20 of 20", "Colonists 12 of 12"], ["Ann"]]);
    expect(outcome?.revealed).toEqual([]);
  });

  test("five Influences that made a player win are five, with their cards", () => {
    const outcome = outcomeOf(over([1], [0, 1]), [reveal(1, 5), end]);
    expect(said(outcome)).toEqual([["Bea", "Influences 5 of 4"], ["Ann"]]);
    expect(outcome?.revealed.map(({ player, cards }) => [player.name, cards.length])).toEqual([
      ["Bea", 5],
    ]);
  });

  test("a history without the end shows no Influences", () => {
    const outcome = outcomeOf(over([1], [0, 1]), [reveal(1, 4)]);
    expect(outcome?.revealed).toEqual([]);
    expect(outcome?.standings.every(({ conditions }) => conditions.length === 3)).toBe(true);
  });

  test("who revealed four and did not win has them in the row, and no cards are shown", () => {
    const players = [player(0), player(1, { credits: 20, colonists: 10 })];
    const outcome = outcomeOf(over([1], [1, 2], { players }), [reveal(0, 4), end]);
    expect(said(outcome)).toEqual([
      ["Bea", "Credits 20 of 20", "Colonists 10 of 10"],
      ["Ann", "Influences 4 of 4"],
    ]);
    expect(outcome?.revealed).toEqual([]);
  });

  test("says that two goals were needed, only of a victory that took two", () => {
    const players = [player(0, { credits: 20 }), player(1, { credits: 20, colonists: 10 })];
    const outcome = outcomeOf(over([1], [1, 2], { players, goalsNeeded: 2 }), []);
    expect(outcome?.needed).toBe("House rule: two goals at once were needed.");
    expect(said(outcome)).toEqual([
      ["Bea", "Credits 20 of 20", "Colonists 10 of 10"],
      ["Ann", "Credits 20 of 20"],
    ]);
    expect(outcomeOf(over([1], [1, 2], { players }), [])?.needed).toBeNull();
    const stopped = { reason: "turn_limit" as const, winners: [], scores: [0, 0] };
    expect(outcomeOf(view({ goalsNeeded: 2, result: stopped }), [])?.needed).toBeNull();
  });

  describe("after one more turn each", () => {
    const went = (previousWinners: number[], more: Partial<GameView> = {}) => ({
      extraRound: { turnsLeft: 0, previousWinners },
      ...more,
    });

    test("only what was shown at this end counts, for everyone who showed four", () => {
      const history = [reveal(1, 5), end, reveal(0, 4), reveal(1, 4), end];
      const outcome = outcomeOf(over([0, 1], [1, 1], went([1])), history);
      expect(said(outcome)).toEqual([
        ["Ann", "Influences 4 of 4"],
        ["Bea", "Influences 4 of 4"],
      ]);
      expect(outcome?.revealed.map(({ player, cards }) => [player.name, cards.length])).toEqual([
        ["Ann", 4],
        ["Bea", 4],
      ]);
      // Nothing was shown this time.
      const again = outcomeOf(over([1], [0, 1], went([1])), [reveal(1, 4), end, end]);
      expect(again?.revealed).toEqual([]);
      expect(again?.standings.every(({ conditions }) => conditions.length === 3)).toBe(true);
    });

    test("a stop by the service shows nothing of the end before it", () => {
      const result = { reason: "engine_error" as const, winners: [], scores: [0, 0] };
      const outcome = outcomeOf(view({ result, ...went([1]) }), [reveal(1, 4), end]);
      expect(outcome?.revealed).toEqual([]);
      expect(outcome?.standings.every(({ conditions }) => conditions.length === 3)).toBe(true);
      expect(outcome?.before).toBe("Before one more turn each, Bea had won.");
    });

    test("it names who had won before only when that is somebody else", () => {
      const before = (winners: number[], previous: number[]) =>
        outcomeOf(over(winners, [1, 1], went(previous)), [])?.before;
      expect(before([0], [1])).toBe("Before one more turn each, Bea had won.");
      expect(before([0], [0, 1])).toBe("Before one more turn each, Ann and Bea had won.");
      expect(before([0, 1], [0])).toBe("Before one more turn each, Ann had won.");
      expect(before([0, 1], [0, 1])).toBeNull();
      expect(outcomeOf(over([0], [1, 0]), [])?.before).toBeNull();
    });

    test("it says why the earlier winners keep a victory without the goals", () => {
      const before = (winners: number[], scores: number[], more?: Partial<GameView>) =>
        outcomeOf(over(winners, scores, went(winners, more)), [])?.before;
      expect(before([1], [0, 0])).toBe(
        "After one more turn each nobody meets a goal, so Bea keeps the victory.",
      );
      expect(before([0, 1], [1, 0], { goalsNeeded: 2 })).toBe(
        "After one more turn each nobody meets two goals at once, so Ann and Bea keep the victory.",
      );
      expect(before([1], [0, 2], { goalsNeeded: 2 })).toBeNull();
    });
  });

  test("without a reveal no row says anything of Influences, not even of your own hand", () => {
    const outcome = outcomeOf(
      over([1], [0, 1], {
        config: { seats: 2, influences: true, kickstarter: false },
        hand: [{ instance: "c1", cardId: "inf-quarantine" }],
      }),
      [],
    );
    expect(outcome?.standings.map(({ conditions }) => conditions.length)).toEqual([3, 3]);
  });
});
