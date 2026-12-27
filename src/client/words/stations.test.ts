import { expect, test } from "vitest";
import { player, view } from "../testing/view-fixture.ts";
import { flipping, stationBack } from "./stations.ts";

const station = player(1).base.station;

test.each([
  ["a named Station turns to the Outpost", { side: "named", named: "stn-imbrium" }, "outpost"],
  ["an Outpost whose named side you may know turns to it", { named: "stn-imbrium" }, "imbrium"],
  ["an Outpost never Flipped says nothing", { named: null }, null],
] as const)("%s", (_name, over, back) => {
  const known = { outpost: "stn-terran-outpost", imbrium: "stn-imbrium" };
  expect(stationBack({ ...station, ...over })).toBe(back === null ? null : known[back]);
});

test.each([
  [[], "flip no Stations"],
  [[0], "flip your Station"],
  [[1], "flip Bea’s Station"],
  [[1, 2], "flip Bea’s and Cy’s Stations"],
  [[0, 1], "flip your Station and Bea’s"],
  [[1, 0], "flip your Station and Bea’s"],
  [[0, 1, 2], "flip 3 Stations"],
  [[9], "flip a player’s Station"],
])("the seats %j are said as %s", (seats, words) => {
  const players = [player(0), player(1), player(2, { name: "Cy" })];
  expect(flipping(view({ players }), seats)).toBe(words);
});
