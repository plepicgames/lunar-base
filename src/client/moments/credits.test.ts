import { expect, test } from "vitest";
import { creditChanges, payments, signed } from "./credits.ts";

const text = "";

test("each event that moves credits says whose and how many", () => {
  expect(creditChanges({ type: "credits_changed", seat: 1, delta: -2, credits: 3, text })).toEqual([
    { seat: 1, delta: -2 },
  ]);
  expect(
    creditChanges({
      type: "credits_lost",
      losses: [
        { seat: 0, delta: -1, credits: 2 },
        { seat: 2, delta: -3, credits: 0 },
      ],
      text,
    }),
  ).toEqual([
    { seat: 0, delta: -1 },
    { seat: 2, delta: -3 },
  ]);
  expect(creditChanges({ type: "credits_stolen", thief: 0, victim: 1, amount: 2, text })).toEqual([
    { seat: 1, delta: -2 },
    { seat: 0, delta: 2 },
  ]);
  expect(
    creditChanges({
      type: "card_resold",
      seat: 1,
      card: { instance: "c1", cardId: "mod-depot" },
      credits: 1,
      text,
    }),
  ).toEqual([{ seat: 1, delta: 1 }]);
});

test("a player whom the shuttles brought nothing gets no number", () => {
  expect(
    creditChanges({
      type: "shuttles_arrived",
      seat: 0,
      turn: 4,
      gains: [
        { seat: 0, delta: 2, credits: 5 },
        { seat: 1, delta: 0, credits: 3 },
      ],
      text,
    }),
  ).toEqual([{ seat: 0, delta: 2 }]);
});

test("an event that moves no credits gives none", () => {
  expect(creditChanges({ type: "turn_started", seat: 0, turn: 2, text })).toEqual([]);
});

test("the sign is written", () => {
  expect(signed(2)).toBe("+2");
  expect(signed(-3)).toBe("−3");
});

test("credits go between a player and the bank, between two players, or come from the Discard", () => {
  expect(payments({ type: "credits_changed", seat: 1, delta: -2, credits: 3, text })).toEqual([
    { from: { at: "seat", seat: 1 }, to: { at: "bank" }, amount: 2 },
  ]);
  expect(payments({ type: "credits_changed", seat: 1, delta: 3, credits: 6, text })).toEqual([
    { from: { at: "bank" }, to: { at: "seat", seat: 1 }, amount: 3 },
  ]);
  // Stolen credits are one payment: they fly once, from the victim to the thief.
  expect(payments({ type: "credits_stolen", thief: 0, victim: 1, amount: 2, text })).toEqual([
    { from: { at: "seat", seat: 1 }, to: { at: "seat", seat: 0 }, amount: 2 },
  ]);
  expect(
    payments({
      type: "card_resold",
      seat: 1,
      card: { instance: "c1", cardId: "mod-depot" },
      credits: 1,
      text,
    }),
  ).toEqual([{ from: { at: "discard" }, to: { at: "seat", seat: 1 }, amount: 1 }]);
});
