import { expect, test } from "vitest";
import { nameParts } from "./short-names.ts";

const parts = (...names: string[]) =>
  names.map((name) => {
    const { head, key, rest } = nameParts(name, names);
    expect(head + key + rest).toBe(name);
    return [head, key, rest];
  });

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
  expect(parts("Wilhelmina (seat 2)", "Wilhelmina (seat 5)").map(([, key]) => key)).toEqual([
    "(seat 2)",
    "(seat 5)",
  ]);
});

test("a name that is the beginning of another is told apart by where it ends", () => {
  expect(parts("Moonwalker", "Moonwalkers").map(([, key]) => key)).toEqual(["", "s"]);
});
