import { expect, test } from "vitest";
import { player } from "../testing/view-fixture.ts";
import { withNames } from "./decisions.ts";

const players = [player(0), player(1), player(2, { name: "Cy" })];

test.each([
  ["Player 1 drafted Bacon Printer.", "Ann drafted Bacon Printer."],
  ["Player 2's Station", "Bea's Station"],
  ["Steal Depot at 1,0 from Player 2", "Steal Depot at 1,0 from Bea"],
  [
    "Target Player 1: Flip Player 2's Station, Player 3's Station",
    "Target Ann: Flip Bea's Station, Cy's Station",
  ],
])("%s: every seat gets its name and the engine's punctuation stays", (text, named) => {
  expect(withNames(text, players)).toBe(named);
});

test("a seat that is not in the game keeps the engine's words", () => {
  expect(withNames("Steal from Player 5, Player 12", players)).toBe(
    "Steal from Player 5, Player 12",
  );
  expect(withNames("Player 1 drew a card.", [])).toBe("Player 1 drew a card.");
});

test("the seat decides, not the place in the list", () => {
  expect(withNames("Player 1 and Player 3", [players[2], players[0]])).toBe("Ann and Cy");
});

test("a name is never read again as a seat or as a pattern", () => {
  const odd = [player(0, { name: "Player 2" }), player(1, { name: "$& $1" })];
  expect(withNames("Player 1 looked at Player 2's hand.", odd)).toBe(
    "Player 2 looked at $& $1's hand.",
  );
});
