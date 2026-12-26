import { describe, expect, test } from "vitest";
import { player, view } from "../../testing/view-fixture.ts";
import { flipOf, setOf, toggled, type Flip } from "./selection.ts";

/** The Flip whose options are these sets of Stations, each with its seats as its id. */
function flipping(...sets: number[][]): Flip {
  const options = sets.map((seats) => ({ id: seats.join("+"), label: "Flip", seats }));
  const game = view({ players: [0, 1, 2].map((seat) => player(seat)) });
  const flip = flipOf(game, { id: "d9", seat: 0, kind: "flip", options });
  if (flip === null) throw new Error("no Flip");
  return flip;
}

describe("the Stations of a Flip", () => {
  test("only the option with exactly the chosen set answers, in any order", () => {
    const flip = flipping([0, 1], [0, 2]);
    expect(setOf(flip, new Set([2, 0]))?.option.id).toBe("0+2");
    expect(setOf(flip, new Set([0]))).toBeUndefined();
    expect(setOf(flip, new Set([1, 2]))).toBeUndefined();
    expect(setOf(flipping([]), new Set())?.option.id).toBe("");
  });

  test("one Station moves the choice; two are full until one is turned off", () => {
    const one = flipping([0], [1], [2]);
    const two = flipping([0, 1], [0, 2], [1, 2]);
    expect([...toggled(one, new Set([1]), 2)]).toEqual([2]);
    expect([...toggled(one, new Set([1]), 1)]).toEqual([]);
    expect([...toggled(two, new Set([0, 1]), 2)]).toEqual([0, 1]);
    expect([...toggled(two, new Set([0, 1]), 0)]).toEqual([1]);
    expect([...toggled(flipping([], [0], [0, 1, 2]), new Set([0, 1]), 2)]).toEqual([0, 1, 2]);
  });
});
