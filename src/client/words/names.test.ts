import { expect, test } from "vitest";
import { nameShowing } from "./names.ts";

test.each([
  ["Draft", "Draft Oort Dome", "Draft Oort Dome"],
  ["Build · 1", "Build Depot", "Build · 1: Build Depot"],
  ["Play · 2", "Play Investor, pay 2", "Play · 2: Play Investor, pay 2"],
  ["Flip Bea’s Station", "Flip Bea's Station", "Flip Bea’s Station"],
  [
    "Flip Bea's + Cy's Stations",
    "Target Ann: Flip Bea's Station, Cy's Station",
    "Flip Bea's + Cy's Stations: Target Ann: Flip Bea's Station, Cy's Station",
  ],
  ["Discard", "Ann Discards", "Discard: Ann Discards"],
])("a control that shows %s and means %s is named %s", (shown, label, name) => {
  expect(nameShowing(shown, label)).toBe(name);
});
