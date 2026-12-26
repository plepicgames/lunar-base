import { expect, test } from "vitest";
import { player, view } from "../testing/view-fixture.ts";
import { ASKS, decisionTitle, distinctNames, waitingLine, withNames } from "./decisions.ts";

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

const shown = (...names: string[]) =>
  distinctNames(view({ players: names.map((name, seat) => player(seat, { name })) })).players.map(
    ({ name }) => name,
  );

test("players who share a name are told apart by their seat, and nobody else changes", () => {
  expect(shown("Bot 2", "Bot 2", "Cy")).toEqual(["Bot 2 (seat 1)", "Bot 2 (seat 2)", "Cy"]);
  expect(shown("Ann", "bot 3", "Bot 3")).toEqual(["Ann", "bot 3 (seat 2)", "Bot 3 (seat 3)"]);
});

test("a name that already looks like a seat's is told apart too", () => {
  expect(shown("Bot 2 (seat 3)", "Bot 2", "Bot 2")).toEqual([
    "Bot 2 (seat 3) (seat 1)",
    "Bot 2 (seat 2)",
    "Bot 2 (seat 3)",
  ]);
});

test("a name is no other player's either where the seat is drawn without its word", () => {
  expect(shown("Bot 2", "Bot 2", "Bot 2 (2)", "Bot 2 (4)")).toEqual([
    "Bot 2 (seat 1)",
    "Bot 2 (seat 2)",
    "Bot 2 (2) (seat 3)",
    "Bot 2 (4)",
  ]);
});

test("with no shared name it is the same view", () => {
  const game = view();
  expect(distinctNames(game)).toBe(game);
});

test("one title for a kind, and one for a kind nobody knows", () => {
  expect(decisionTitle("main_action")).toBe("Choose a Main Action");
  expect(decisionTitle("target")).toBe("Choose a player");
  for (const kind of ["something_new", "toString"])
    expect(decisionTitle(kind)).toBe("Choose an option");
});

test("who decides, in words for every kind and without a full stop", () => {
  expect(Object.keys(ASKS)).toHaveLength(14);
  for (const kind of Object.keys(ASKS)) {
    expect(waitingLine(kind, "Bea")).toMatch(/^Bea (is|may) [^.]+$/);
  }
  expect(waitingLine("resell", "Bea")).toBe("Bea is reselling");
  expect(waitingLine("something_new", "Bea")).toBe("Bea is deciding");
});
