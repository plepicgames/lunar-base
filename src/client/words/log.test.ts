import { expect, test } from "vitest";
import { player } from "../testing/view-fixture.ts";
import { sentenceParts, turnHeading } from "./log.ts";

const players = [player(0), player(1)];

test("a sentence is cut at its cards before the players get names", () => {
  const depot = { instance: "c1", cardId: "mod-depot" };
  const dome = { instance: "c2", cardId: "mod-oort-dome" };
  const named = [player(0, { name: "Oort Dome" }), player(1, { name: "Depot" })];
  const text = "Player 1 gave Player 2 Depot and Oort Dome, then Depot.";
  expect(sentenceParts(text, [depot, dome], named)).toEqual([
    "Oort Dome gave Depot ",
    { name: "Depot", card: depot },
    " and ",
    { name: "Oort Dome", card: dome },
    ", then ",
    { name: "Depot", card: depot },
    ".",
  ]);
  expect(sentenceParts(text, [], named)).toEqual([
    "Oort Dome gave Depot Depot and Oort Dome, then Depot.",
  ]);
});

test("two cards of one name are told apart by their order in the event", () => {
  const first = { instance: "c1", cardId: "mod-rover-1" };
  const second = { instance: "c2", cardId: "mod-rover-2" };
  const cardsIn = (text: string, cards: readonly (typeof first)[]) =>
    sentenceParts(text, cards, []).flatMap((part) => (typeof part === "string" ? [] : [part.card]));
  expect(cardsIn("Hand: Rover, Rover.", [first, second])).toEqual([first, second]);
  // One card may be named twice.
  expect(cardsIn("Rover went. Rover is gone.", [first])).toEqual([first, first]);
  expect(cardsIn("Rover, Rover. Rover!", [first, second])).toEqual([first, second, second]);
});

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
