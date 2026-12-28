import { expect, test } from "vitest";
import music from "../../../assets/music/manifest.json" with { type: "json" };
import manifest from "../../../assets/sounds/manifest.json" with { type: "json" };
import { FANCY_MS, MOTION_MS } from "./flight.ts";
import { SOUND_NAMES } from "./sound.ts";
import type { TableEvent } from "./stage.ts";
import { VOICES, leadOf, voiceOf } from "./voices.ts";

const text = "";
const card = { instance: "c1", cardId: "mod-depot" };
const says = (event: TableEvent, you: number | null = 0) => voiceOf(VOICES, event, you);

test("every sound of the game is a file of the build, and every file is a sound", () => {
  // The victory is no sample: it was written for the game, as the music was.
  expect(manifest.files.map(({ file }) => file).sort()).toEqual(
    SOUND_NAMES.filter((name) => name !== "win")
      .map((name) => `${name}.mp3`)
      .sort(),
  );
  expect(music.files.map(({ file }) => file)).toContain("touchdown.mp3");
});

test("a Module is heard when it lands, later with the fancy visuals, which carry it longer", () => {
  expect(leadOf("card-place", false)).toBeGreaterThan(0);
  expect(leadOf("card-place", true) - leadOf("card-place", false)).toBeCloseTo(
    (FANCY_MS - MOTION_MS) / 1000,
  );
  expect(leadOf("coins-gain", true)).toBe(0);
});

test("every sound but the switch's is the voice of some event", () => {
  const events: TableEvent[] = [
    { type: "turn_started", seat: 0, turn: 2, text },
    { type: "shuttles_arrived", seat: 0, turn: 2, gains: [], text },
    { type: "supply_dealt", cards: [card], text },
    { type: "deck_reshuffled", count: 30, text },
    { type: "card_drafted", seat: 1, card, text },
    { type: "card_discarded", seat: 1, text },
    { type: "agent_played", seat: 1, card, cost: 1, text },
    { type: "module_built", seat: 1, card, x: 0, y: 0, q: 0, cost: 1, text },
    { type: "station_flipped", flips: [], text },
    { type: "credits_changed", seat: 1, delta: 2, credits: 5, text },
    { type: "credits_changed", seat: 1, delta: -2, credits: 3, text },
    { type: "credits_lost", losses: [], text },
    { type: "credits_stolen", thief: 0, victim: 1, amount: 1, text },
    { type: "module_stolen", thief: 0, victim: 1, card, text },
    { type: "action_blocked", seat: 1, action: "steal_module", card, text },
    { type: "stations_exchanged", seats: [0, 1], text },
    { type: "hand_seen", looker: 1, opponent: 0, text },
    { type: "extra_round_started", turns: 2, text },
    { type: "game_ended", reason: "victory", winners: [0], scores: [1, 0], text },
  ];
  const heard = new Set(events.map((event) => says(event)));
  expect(SOUND_NAMES.filter((name) => name !== "switch-on" && !heard.has(name))).toEqual([]);
});

test("only your own turn calls, and a watcher is never called", () => {
  const turn: TableEvent = { type: "turn_started", seat: 1, turn: 2, text };
  expect(says(turn, 1)).toBe("your-turn");
  expect(says(turn, 0)).toBeNull();
  expect(says(turn, null)).toBeNull();
});

test("a gain and a payment sound apart, and a change of nothing is silent", () => {
  const changed = (delta: number): TableEvent => ({
    type: "credits_changed",
    seat: 1,
    delta,
    credits: 3,
    text,
  });
  expect([says(changed(2)), says(changed(-1)), says(changed(0))]).toEqual([
    "coins-gain",
    "coins-pay",
    null,
  ]);
});

test("a game that a limit stopped ends without the sound of a win", () => {
  expect(
    says({ type: "game_ended", reason: "step_limit", winners: [], scores: [0, 0], text }),
  ).toBeNull();
});

test("what only tells the log is silent", () => {
  expect(says({ type: "game_started", seats: 2, startingSeat: 0, text })).toBeNull();
  expect(says({ type: "box_chosen", seat: 0, card, box: 0, text })).toBeNull();
  expect(says({ type: "text_deferred", seat: 0, card, text })).toBeNull();
});
