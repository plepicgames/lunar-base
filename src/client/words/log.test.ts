import { expect, test } from "vitest";
import { player } from "../testing/view-fixture.ts";
import { turnHeading } from "./log.ts";

const players = [player(0), player(1)];

test.each([
  [0, 0, "Turn 21 · Ann (you)"],
  [1, 0, "Turn 21 · Bea"],
  [0, null, "Turn 21 · Ann"],
  // A seat that is not among the players keeps the engine's words.
  [4, 0, "Turn 21 · Player 5"],
])("the turn of seat %i as seat %s sees it is %s", (seat, you, heading) => {
  expect(turnHeading({ turn: 21, seat }, players, you)).toBe(heading);
});

test.each([{}, { turn: 3 }, { seat: 0 }, { turn: "3", seat: 0 }, { turn: 3, seat: null }])(
  "a turn that says %j has no heading",
  (event) => {
    expect(turnHeading(event, players, 0)).toBeNull();
  },
);
