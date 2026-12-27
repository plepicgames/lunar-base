import { expect, test } from "vitest";
import { credits, formed } from "./build.ts";

test.each([
  [0, "0 Credits"],
  [1, "1 Credit"],
  [12, "12 Credits"],
])("%i is said as %s", (price, words) => {
  expect(credits(price)).toBe(words);
});

test.each([
  [[], "forms no Orb"],
  [["yellow"], "forms a yellow Orb"],
  [["red", "red"], "forms 2 red Orbs"],
  [["yellow", "red"], "forms yellow and red Orbs"],
  [["yellow", "red", "blue"], "forms yellow, red and blue Orbs"],
  [["red", "blue", "red"], "forms 2 red and 1 blue Orbs"],
])("the Orbs %j are said as %s", (orbs, words) => {
  expect(formed(orbs)).toBe(words);
});
