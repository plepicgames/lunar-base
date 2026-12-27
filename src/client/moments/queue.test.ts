import { expect, test } from "vitest";
import { MAX_LAG_MS, STEP_MS, slots } from "./queue.ts";

test("the moments of one update start a step apart, the first at once", () => {
  expect(slots(0, 1000, 3)).toEqual({
    times: [1000, 1000 + STEP_MS, 1000 + 2 * STEP_MS],
    cursor: 1000 + 3 * STEP_MS,
  });
});

test("an update that follows closely starts after the moments before it", () => {
  const first = slots(0, 1000, 2);
  expect(slots(first.cursor, 1010, 1).times).toEqual([1000 + 2 * STEP_MS]);
});

test("an update after a pause starts at once", () => {
  expect(slots(1500, 9000, 1).times).toEqual([9000]);
});

test("nothing starts later than the longest lag after its update", () => {
  const { times, cursor } = slots(0, 1000, 40);
  expect(Math.max(...times)).toBe(1000 + MAX_LAG_MS);
  expect(cursor).toBe(1000 + MAX_LAG_MS);
  // A burst of updates stays within the lag too.
  expect(Math.max(...slots(cursor, 1001, 5).times)).toBe(1001 + MAX_LAG_MS);
});

test("an update with no moment keeps the place of the next", () => {
  expect(slots(1500, 1000, 0)).toEqual({ times: [], cursor: 1500 });
});
