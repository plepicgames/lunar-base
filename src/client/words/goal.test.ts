import { expect, test } from "vitest";
import { view } from "../testing/view-fixture.ts";
import { ownInfluences } from "./goal.ts";

const holding = (influences: boolean, ...cardIds: readonly string[]) =>
  view({
    config: { seats: 2, influences, kickstarter: true },
    hand: cardIds.map((cardId, at) => ({ instance: `h${String(at)}`, cardId })),
  });

test.each([
  ["a base Influence", "inf-quarantine", 1],
  ["a Kickstarter Influence", "ks-inf-welfare", 1],
  ["a Module", "mod-depot", 0],
  ["an Influence that the catalogue does not know", "inf-of-tomorrow", 1],
  ["a Kickstarter one that it does not know", "ks-inf-of-tomorrow", 1],
  ["another card that it does not know", "mod-inf-of-tomorrow", 0],
])("%s in your hand counts as it should", (_, cardId, count) => {
  expect(ownInfluences(holding(true, cardId))).toBe(count);
});

test("without the option there is no number", () => {
  expect(ownInfluences(holding(false, "inf-quarantine"))).toBeNull();
});
