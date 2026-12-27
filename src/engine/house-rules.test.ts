// House rules (rules, section 15): settings of a game that change how it is won.

import { describe, expect, it } from "vitest";
import { actionHandlers, pushAction } from "./actions/index.ts";
import { influenceCards } from "./catalogue.ts";
import { eventFor, viewFor, type GameConfig, type GameState } from "./index.ts";
import { push, run, type Registry } from "./loop.ts";
import { dealGame } from "./setup.ts";
import { buildState, type BaseSpec, type ModuleSpec } from "./testing/build.ts";
import { play, seededPicker } from "./testing/play.ts";
import { pushTurn, turnHandlers } from "./turn.ts";
import { checkVictory, victoryAfterStep, victoryRules } from "./victory.ts";

type HouseRules = Pick<GameConfig, "twoGoals" | "biggerBase" | "noInfluenceVictory">;

const registry: Registry = { handlers: turnHandlers(actionHandlers), afterStep: victoryAfterStep };
const plain: GameConfig = { seats: 2, influences: true, kickstarter: false };
const outpost: BaseSpec = { station: "stn-shackleton" };
const population: readonly ModuleSpec[] = [
  ["mod-indigo-egregore", -5, 0, 0],
  ["mod-underground-headquarters", -7, 0, 0],
  ["mod-inflatable-habitat", -9, 0, 0],
  ["mod-depot", -11, 0, 0],
];
const tenColonists: BaseSpec = { ...outpost, side: "named", modules: population };
const twelveColonists: BaseSpec = {
  ...tenColonists,
  modules: [...population, ["mod-inflatable-habitat", -13, 0, 0]],
};
const fourInfluences = {
  i1: "inf-quarantine",
  i2: "inf-lunar-alliance",
  i3: "inf-entropic-cascade",
  i4: "inf-terran-embargo",
};
/** Seat 1 gains 1 Shuttle Credit (R4.8). */
const paying: BaseSpec = { station: "stn-imbrium", side: "named" };

function game(rules: HouseRules, specs: readonly BaseSpec[] = [outpost, outpost]): GameState {
  const built = buildState(specs);
  return {
    ...dealGame({ ...plain, seats: specs.length, startingSeat: 0, ...rules }, "house-rules"),
    ...built,
    cards: { ...built.cards, spare: "mod-depot", ...fourInfluences },
    hands: specs.map(() => []),
    credits: specs.map(() => 3),
    deck: ["spare"],
    supply: [],
    discard: [],
  };
}

function holding(state: GameState, seat: number): GameState {
  const hands = state.hands.map((hand, owner) =>
    owner === seat ? Object.keys(fourInfluences) : hand,
  );
  return { ...state, hands };
}

function shuttle(state: GameState) {
  const turn = push({ ...state, turn: { ...state.turn, step: "shuttle" } }, "turn", { begun: 3 });
  return run(push(turn, "shuttle_step"), registry);
}

describe("the settings in the config", () => {
  it("leaves out a setting that is off, so the state is the one of a game without it", () => {
    const off = { ...plain, twoGoals: false, biggerBase: false, noInfluenceVictory: false };
    expect(JSON.stringify(dealGame(off, "same"))).toBe(JSON.stringify(dealGame(plain, "same")));
  });

  it("changes nothing in the deal but the config", () => {
    const on = { ...plain, twoGoals: true, biggerBase: true, noInfluenceVictory: true };
    const dealt = dealGame(on, "same");
    expect(dealt.config).toStrictEqual(on);
    expect({ ...dealt, config: plain }).toStrictEqual(dealGame(plain, "same"));
  });

  it("drops the Influence setting in a game without Influences", () => {
    const config = { ...plain, influences: false, noInfluenceVictory: true };
    expect(dealGame(config, "same").config).toStrictEqual({ ...plain, influences: false });
  });

  it.each(["twoGoals", "biggerBase", "noInfluenceVictory"])("rejects a %s of 1", (name) => {
    expect(() => dealGame({ ...plain, [name]: 1 }, "bad")).toThrow(TypeError);
  });
});

describe("what a view says", () => {
  it("has no new field in a game without house rules", () => {
    const view = viewFor(dealGame(plain, "view"), null);
    expect(view).not.toHaveProperty("goalsNeeded");
    expect(view).not.toHaveProperty("influenceVictory");
    expect(view.config).toStrictEqual(plain);
  });

  it("says the number needed, the targets and that 4 Influences do not win", () => {
    const rules = { twoGoals: true, biggerBase: true, noInfluenceVictory: true };
    expect(viewFor(dealGame({ ...plain, ...rules }, "view"), 1)).toMatchObject({
      goalsNeeded: 2,
      influenceVictory: false,
      targets: { credits: 30, colonists: 12, achievements: 6 },
      config: { ...plain, ...rules },
    });
  });
});

describe("two goals at once", () => {
  const rules = { twoGoals: true };

  it("goes on while each player meets one", () => {
    const state = { ...game(rules, [tenColonists, outpost]), credits: [3, 25] };
    expect(checkVictory(state)).toEqual({ state });
  });

  it("ends when a player meets two, and counts one for the other", () => {
    const state = { ...game(rules, [tenColonists, tenColonists]), credits: [20, 19] };
    expect(checkVictory(state).state.result).toEqual({
      reason: "victory",
      winners: [0],
      scores: [2, 1],
    });
  });

  it("shares the victory of two players with two", () => {
    const state = { ...game(rules, [tenColonists, tenColonists]), credits: [20, 20] };
    expect(checkVictory(state).state.result?.winners).toEqual([0, 1]);
  });

  it("counts 4 Influences as one of the two at the end of the own turn", () => {
    const result = shuttle(holding({ ...game(rules), credits: [20, 3] }, 0));
    expect(result.state.result).toEqual({ reason: "victory", winners: [0], scores: [2, 0] });
    expect(result.events.map(({ type }) => type)).toEqual([
      "shuttles_arrived",
      "influences_revealed",
      "game_ended",
    ]);
  });

  it("tells nobody of 4 Influences when the game goes on", () => {
    const start = game(rules);
    const held = shuttle(holding(start, 0));
    expect(held.state.result).toBeNull();
    expect(held.events.map(({ type }) => type)).toEqual([
      "shuttles_arrived",
      "supply_dealt",
      "turn_started",
    ]);
    // The same turn with 4 other cards in that hand looks the same to everyone else.
    const other = shuttle({
      ...holding(start, 0),
      cards: { ...start.cards, i1: "mod-depot", i2: "mod-depot", i3: "mod-depot", i4: "mod-depot" },
    });
    for (const seat of [null, 1]) {
      expect(viewFor(held.state, seat)).toEqual(viewFor(other.state, seat));
      expect(held.events.map((event) => eventFor(event, seat))).toEqual(
        other.events.map((event) => eventFor(event, seat)),
      );
    }
  });

  it("reveals the 4 Influences of a player who loses in that check (R11.4)", () => {
    const start = game(rules, [
      outpost,
      { ...paying, modules: [...population, ["mod-inflatable-habitat", -13, 0, 0]] },
    ]);
    const result = shuttle(holding({ ...start, credits: [3, 19] }, 0));
    expect(result.state.result).toEqual({ reason: "victory", winners: [1], scores: [1, 2] });
    expect(result.events.map(({ type }) => type)).toContain("influences_revealed");
  });

  it("reveals nothing when the game ends before the end of the turn", () => {
    const state = holding({ ...game(rules, [tenColonists, outpost]), credits: [18, 3] }, 0);
    const ended = run(pushAction(pushTurn(state), { op: "steal_credits", n: 2 }, 0), registry);
    expect(ended.state.result?.scores).toEqual([2, 0]);
    expect(ended.events.map(({ type }) => type)).toEqual(["credits_stolen", "game_ended"]);
  });
});

describe("bigger base", () => {
  const rules = { biggerBase: true };

  it.each([
    [29, null],
    [30, [0]],
  ])("%i Credits", (credits, winners) => {
    const result = checkVictory({ ...game(rules), credits: [credits, 3] }).state.result;
    expect(result?.winners ?? null).toEqual(winners);
  });

  it("needs 12 colonists", () => {
    expect(checkVictory(game(rules, [tenColonists, outpost])).state.result).toBeNull();
    expect(checkVictory(game(rules, [twelveColonists, outpost])).state.result?.winners).toEqual([
      0,
    ]);
  });

  it("is not raised further by Welfare and Longevity", () => {
    const state = game(rules);
    const cards = { ...state.cards, w: "ks-inf-welfare", l: "ks-inf-longevity" };
    expect(victoryRules({ ...state, cards, supply: ["w", "l"] })).toEqual({
      targets: { credits: 30, colonists: 12, achievements: 6 },
      goalsNeeded: 1,
      influenceVictory: true,
    });
  });
});

describe("no Influence victory", () => {
  const rules = { noInfluenceVictory: true };

  it("goes on with 4 Influences at the end of the turn and reveals nothing", () => {
    const result = shuttle(holding(game(rules), 0));
    expect(result.state.result).toBeNull();
    expect(result.events.map(({ type }) => type)).not.toContain("influences_revealed");
  });

  it("neither scores nor reveals them when another goal ends the game in that check", () => {
    const result = shuttle(holding({ ...game(rules, [outpost, paying]), credits: [3, 19] }, 0));
    expect(result.state.result).toEqual({ reason: "victory", winners: [1], scores: [0, 1] });
    expect(result.events.map(({ type }) => type)).toEqual(["shuttles_arrived", "game_ended"]);
  });

  it("deals the same Influences and keeps them in the public list", () => {
    const state = dealGame({ ...plain, ...rules }, "cards");
    expect(state.influencesInGame).toEqual(influenceCards(plain).map((card) => card.name));
  });
});

const combinations = [0, 1, 2, 3, 4, 5, 6, 7].map((bits) => ({
  ...(bits & 1 ? { twoGoals: true } : {}),
  ...(bits & 2 ? { biggerBase: true } : {}),
  ...(bits & 4 ? { noInfluenceVictory: true } : {}),
}));

/** What each player has met in public, counted from the view's numbers against section 15. */
function publicScores(state: GameState, rules: HouseRules): number[] {
  const raised = new Set(state.supply.map((instance) => state.cards[instance]));
  const targets = {
    credits: rules.biggerBase ? 30 : 20,
    colonists: rules.biggerBase || raised.has("ks-inf-longevity") ? 12 : 10,
    achievements: rules.biggerBase || raised.has("ks-inf-welfare") ? 6 : 5,
  };
  return viewFor(state, null).players.map(
    ({ credits, colonists, achievements }) =>
      Number(credits >= targets.credits) +
      Number(colonists >= targets.colonists) +
      Number(achievements.length >= targets.achievements),
  );
}

const holdsFour = ({ hands, cards }: GameState, seat: number) =>
  hands[seat].filter((instance) => /^(ks-)?inf-/.test(cards[instance])).length >= 4;

it.each(combinations)(
  "random games with %o go on until the goals are met, and end then",
  (rules) => {
    const config = { ...plain, kickstarter: true, seats: 3, ...rules };
    const needed = rules.twoGoals ? 2 : 1;
    let victories = 0;
    for (let index = 0; index < 8; index += 1) {
      const seed = `house:${String(index)}`;
      const played = play(config, seed, seededPicker(seed));
      // Nobody had enough at any earlier stop, and no Influence was shown before the end.
      for (const state of played.states.slice(0, -1))
        expect(Math.max(...publicScores(state, rules))).toBeLessThan(needed);
      const reveals = played.events.flatMap((events, stop) =>
        events.flatMap((event) =>
          event.type === "influences_revealed" ? [{ seat: event.seat, stop }] : [],
        ),
      );
      const { result, turn } = played.state;
      if (result === null) {
        expect(Math.max(...publicScores(played.state, rules))).toBeLessThan(needed);
        expect(reveals).toEqual([]);
        continue;
      }
      victories += 1;
      // Only the end of the turn counts the active player's four, and only without the rule.
      const last = played.events.at(-1) ?? [];
      const shown =
        !rules.noInfluenceVictory &&
        turn.step === "shuttle" &&
        last.some(({ type }) => type === "shuttles_arrived" || type === "influences_revealed") &&
        holdsFour(played.state, turn.seat);
      const scores = publicScores(played.state, rules).map(
        (score, seat) => score + Number(shown && seat === turn.seat),
      );
      const highest = Math.max(...scores);
      expect(highest).toBeGreaterThanOrEqual(needed);
      expect(result).toEqual({
        reason: "victory",
        scores,
        winners: scores.flatMap((score, seat) => (score === highest ? [seat] : [])),
      });
      expect(reveals).toEqual(shown ? [{ seat: turn.seat, stop: played.events.length - 1 }] : []);
    }
    expect(victories).toBeGreaterThan(0);
  },
);
