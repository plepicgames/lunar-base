import { expect, test } from "vitest";
import { player, view } from "../testing/view-fixture.ts";
import { distinctNames } from "./decisions.ts";
import { nameParts } from "./short-names.ts";

const parts = (...names: string[]) => {
  const { players } = distinctNames(
    view({ players: names.map((name, seat) => player(seat, { name })) }),
  );
  const all = players.map(({ name }) => name);
  return players.map((one) => {
    const { name } = one;
    const { head, key, rest } = nameParts(one, all);
    expect(head + key + rest).toBe(name);
    return [head, key, rest];
  });
};

test("a name that begins like no other needs only its beginning", () => {
  expect(parts("Ann", "Bea Moonwalker of Ty")).toEqual([
    ["Ann", "", ""],
    ["Bea Moonwalker of Ty", "", ""],
  ]);
});

test("names that begin alike keep the letters that tell them apart, wherever those are", () => {
  expect(parts("Moonwalker A", "Moonwalker B", "Cy")).toEqual([
    ["Moonwalker ", "A", ""],
    ["Moonwalker ", "B", ""],
    ["Cy", "", ""],
  ]);
  expect(parts("Moonwalker of Tycho", "Moonwalked of Tycho").map(([, key]) => key)).toEqual([
    "r",
    "d",
  ]);
});

test("a shared name keeps its seat whole", () => {
  expect(parts("Wilhelmina", "Wilhelmina", "Wilma")).toEqual([
    ["Wilhelmina ", "(seat 1)", ""],
    ["Wilhelmina ", "(seat 2)", ""],
    ["Wilma", "", ""],
  ]);
});

test("a seat that somebody wrote in their own name is no seat", () => {
  expect(parts("Wilhelmina (seat 5)", "Cy")[0]).toEqual(["Wilhelmina (seat 5)", "", ""]);
});

test("a name that is the beginning of another is told apart by where it ends", () => {
  expect(parts("Moonwalker", "Moonwalkers").map(([, key]) => key)).toEqual(["", "s"]);
});
