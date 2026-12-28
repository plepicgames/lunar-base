// One more turn each (rules R15.5 to R15.9): a game that ended by victory goes on for one round.

import * as fc from "fast-check";
import { describe, expect, it, test } from "vitest";
import { actionHandlers, pushAction } from "./actions/index.ts";
import { cardById } from "./catalogue.ts";
import { continueGame, gameRegistry } from "./game.ts";
import { applyChoice, eventFor, viewFor, type GameConfig, type GameState } from "./index.ts";
import { push, run, STEP_BUDGET, type Registry } from "./loop.ts";
import { dealGame } from "./setup.ts";
import { buildState, type BaseSpec, type ModuleSpec } from "./testing/build.ts";
import { playRound } from "./testing/extra-round.ts";
import { play, seededPicker, type Picker } from "./testing/play.ts";
import { pushTurn, turnHandlers } from "./turn.ts";
import { victoryAfterStep } from "./victory.ts";

const registry: Registry = { handlers: turnHandlers(actionHandlers), afterStep: victoryAfterStep };
const plain: GameConfig = { seats: 2, influences: true, kickstarter: false };
const outpost: BaseSpec = { station: "stn-shackleton" };
/** Its owner gains 1 Shuttle Credit (R4.8). */
const paying: BaseSpec = { station: "stn-imbrium", side: "named" };
const population: readonly ModuleSpec[] = [
  ["mod-indigo-egregore", -5, 0, 0],
  ["mod-underground-headquarters", -7, 0, 0],
  ["mod-inflatable-habitat", -9, 0, 0],
  ["mod-depot", -11, 0, 0],
];
const tenColonists: BaseSpec = { station: "stn-shackleton", side: "named", modules: population };
const four = ["i1", "i2", "i3", "i4"];
const loose = {
  i1: "inf-quarantine",
  i2: "inf-lunar-alliance",
  i3: "inf-entropic-cascade",
  i4: "inf-terran-embargo",
  j1: "inf-space-cowboy-capitalism",
  j2: "inf-runaway-bureaucracy",
  welfare: "ks-inf-welfare",
  longevity: "ks-inf-longevity",
  transparency: "ks-inf-transparency",
  solicitor: "agt-solicitor",
  ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`m${String(i)}`, "mod-depot"])),
};
const depots = Array.from({ length: 30 }, (_, i) => `m${String(i)}`);

/** Seat 0 is on turn. Nobody has met a goal, and the Supply holds a Module. */
function game(rules: Partial<GameConfig> = {}, specs = [outpost, outpost]): GameState {
  const built = buildState(specs);
  return {
    ...dealGame({ ...plain, seats: specs.length, startingSeat: 0, ...rules }, "extra-round"),
    ...built,
    cards: { ...built.cards, ...loose },
    hands: specs.map(() => []),
    credits: specs.map(() => 3),
    deck: depots.slice(1),
    supply: ["m0"],
    discard: [],
    removedStations: [],
  };
}

/** The Shuttle step of the turn of `state`, and on to the next decision or the end. */
function shuttle(state: GameState) {
  const turn = { ...state.turn, step: "shuttle" as const };
  const start = push({ ...state, stack: [], pending: null, turn }, "turn", { begun: 3 });
  return run(push(start, "shuttle_step"), registry);
}

/** The turn of `state` ends by a check in its Shuttle step. */
function endAtShuttle(state: GameState) {
  return shuttle(state).state;
}

/** The turn of `state` ends by a check in its Main Action step. */
function endInMainAction(state: GameState) {
  const main = { ...state, turn: { ...state.turn, step: "main_action" as const } };
  return run(pushAction(pushTurn(main), { op: "gain_credit_per_hand_card" }, 0), registry).state;
}

const first: Picker = ({ options }) => options[0].id;
/** Plays on without a change on the table where the game offers that. */
const passing: Picker = ({ options }) =>
  (options.find(({ id }) => ["go_on", "skip", "decline"].includes(id)) ?? options[0]).id;

async function round(ended: GameState, pick: Picker = first) {
  const { problems, ...played } = await playRound(ended, pick);
  expect(problems).toEqual([]);
  return played;
}
const types = (events: readonly { type: string }[]) => events.map(({ type }) => type);

describe("which games go on", () => {
  it("refuses a running game and one that a service limit stopped", () => {
    const state = game();
    expect(() => continueGame(state)).toThrow("ended by victory");
    const result = { reason: "step_limit" as const, winners: [], scores: [0, 0] };
    expect(() => continueGame({ ...state, result })).toThrow("ended by victory");
  });

  it("leaves no trace in the state or the view of a game that did not go on", () => {
    const ended = endInMainAction({ ...game(), credits: [20, 3] });
    expect(ended.result?.winners).toEqual([0]);
    expect(ended).not.toHaveProperty("extraRound");
    expect(viewFor(ended, 0)).not.toHaveProperty("extraRound");
  });
});

describe("Shuttle Credits in the round", () => {
  /** Prints 2 red Orbs, which pay only while somebody has an Artificial Intellect (R9.6). */
  const red: BaseSpec = { station: "stn-selene-labs", side: "named" };
  const intellect: BaseSpec = {
    station: "stn-shackleton",
    modules: [["mod-artificial-intellect", -5, 0, 0]],
  };

  it("pays every player at each arrival, the red Orbs of others too", () => {
    const start = { ...game({}, [intellect, red, paying]), credits: [20, 3, 3] };
    let { state } = continueGame(endInMainAction(start));
    // The cut turn had no arrival. Each of the three turns has one: the owner's red Orb pays 1,
    // the 2 red Orbs of seat 1 pay 2 and the yellow one of seat 2 pays 1.
    expect(state.credits).toEqual([20, 3, 3]);
    for (const credits of [
      [21, 5, 4],
      [22, 7, 5],
      [23, 9, 6],
    ]) {
      const { state: next, events } = shuttle({ ...state, supply: [] });
      expect(events[0]).toMatchObject({
        type: "shuttles_arrived",
        gains: [{ delta: 1 }, { delta: 2 }, { delta: 1 }],
      });
      expect(next.credits).toEqual(credits);
      state = next;
    }
    expect(state.result).toMatchObject({ winners: [0] });
  });

  it("does not pay red Orbs without an Artificial Intellect", () => {
    const start = { ...game({}, [outpost, red, paying]), credits: [20, 3, 3] };
    const { state } = continueGame(endInMainAction(start));
    expect(shuttle({ ...state, supply: [] }).state.credits).toEqual([20, 3, 4]);
  });
});

describe("the turn that the victory cut off", () => {
  it("puts the Agent away, pays the Shuttles, deals and starts the next seat's turn", () => {
    const start = game({}, [paying, outpost]);
    const ended = endInMainAction({ ...start, credits: [20, 3], supply: [], play: ["solicitor"] });
    const { state, events } = continueGame(ended);
    expect(types(events).slice(0, 5)).toEqual([
      "extra_round_started",
      "agent_discarded",
      "shuttles_arrived",
      "supply_dealt",
      "turn_started",
    ]);
    expect(events[1]).toMatchObject({ seat: 0, card: { cardId: "agt-solicitor" } });
    expect(state).toMatchObject({
      result: null,
      play: [],
      discard: ["solicitor"],
      credits: [21, 3],
      turn: { number: 2, seat: 1 },
      extraRound: { lastTurn: 3, previousWinners: [0] },
    });
    expect(state.supply).toHaveLength(5);
  });

  it("does not pay again after a victory in the Shuttle step, but deals", () => {
    const ended = endAtShuttle({ ...game({}, [paying, outpost]), credits: [19, 3], supply: [] });
    expect(ended.credits).toEqual([20, 3]);
    const { state, events } = continueGame(ended);
    expect(types(events)).toEqual(["extra_round_started", "supply_dealt", "turn_started"]);
    expect(state.credits).toEqual([20, 3]);
  });

  it("deals after an arrival that Terran Embargo made worth nothing", () => {
    const start = { ...game({}, [paying, outpost]), credits: [3, 3], supply: ["i4"] };
    const ended = endAtShuttle({ ...start, hands: [["i1", "i2", "i3", "j1"], []] });
    expect(ended.result?.winners).toEqual([0]);
    expect(types(continueGame(ended).events)).toContain("supply_dealt");
  });

  it("owes nothing when the Shuttles were blocked", () => {
    const ended = endAtShuttle({ ...game(), hands: [four, []] });
    const { state, events } = continueGame(ended);
    expect(types(events)).toEqual(["extra_round_started", "turn_started"]);
    expect(state.supply).toEqual(["m0"]);
  });

  it.each([
    ["the Agent alone", ["solicitor"], 1],
    ["nothing", [], 0],
  ])("deals what exists with %s left to shuffle", (_name, inPlay, dealt) => {
    const start = { ...game(), credits: [20, 3], supply: [], deck: [], play: inPlay };
    const { state } = continueGame(endInMainAction(start));
    expect(state.supply).toHaveLength(dealt);
    expect(state.turn).toMatchObject({ number: 2, seat: 1 });
  });

  it("starts from the seat after the active one, whoever won", async () => {
    const state = { ...game({}, [outpost, outpost, outpost]), credits: [3, 3, 25] };
    const ended = endAtShuttle({ ...state, turn: { ...state.turn, number: 8, seat: 1 } });
    expect(ended.result?.winners).toEqual([2]);
    const { events } = await round(ended);
    const turns = events.flatMap((e) => (e.type === "turn_started" ? [[e.turn, e.seat]] : []));
    expect(turns).toEqual([
      [9, 2],
      [10, 0],
      [11, 1],
    ]);
  });

  it("hides the Discard pile again when the owed deal turns up Transparency", () => {
    const start = { ...game({ kickstarter: true }), credits: [20, 3], supply: [] };
    const ended = endInMainAction({ ...start, deck: ["transparency", ...depots], discard: ["j1"] });
    const view = viewFor(continueGame(ended).state, 1);
    expect(view).toMatchObject({ discard: [], discardCount: 1, deckTop: { instance: "m4" } });
  });

  it("goes on after a victory on the last step of the budget", async () => {
    const ended = endAtShuttle({ ...game(), credits: [20, 3] });
    const spent = { ...ended, turn: { ...ended.turn, work: STEP_BUDGET } };
    expect((await round(spent)).state.result?.reason).toBe("victory");
  });

  it("still stops a turn of the round at the step limit, for good", () => {
    const { state } = continueGame(endAtShuttle({ ...game(), credits: [20, 3] }));
    const stuck = run({ ...state, turn: { ...state.turn, work: STEP_BUDGET } }, gameRegistry);
    expect(stuck.state.result).toMatchObject({ reason: "step_limit", winners: [] });
    expect(() => continueGame(stuck.state)).toThrow();
  });
});

describe("the count at the end of the round", () => {
  it("counts the players anew: another player can win", () => {
    // Seat 0 won with 20 Credits; before the last count seat 1 has two goals.
    const ended = endAtShuttle({ ...game({}, [outpost, tenColonists]), credits: [20, 19] });
    expect(ended.result).toMatchObject({ winners: [0, 1], scores: [1, 1] });
    const { state } = continueGame(ended);
    const last = { ...state, turn: { ...state.turn, number: 3, seat: 0 }, credits: [3, 20] };
    const result = endAtShuttle(last).result;
    expect(result).toEqual({ reason: "victory", winners: [1], scores: [0, 2] });
  });

  it("counts after the Shuttle Credits of the last turn and before its deal", () => {
    const { state } = continueGame(
      endAtShuttle({ ...game({}, [paying, outpost]), credits: [20, 3] }),
    );
    const last = {
      ...state,
      turn: { ...state.turn, number: 3, seat: 0 },
      credits: [19, 3],
      supply: [],
      deck: ["longevity", "welfare", "m9"],
    };
    const done = endAtShuttle(last);
    expect(done.result).toMatchObject({ winners: [0], scores: [1, 0] });
    expect(done.supply).toEqual([]);
  });

  it("reveals 4 Influences of every player, in seat order, and counts them", () => {
    const ended = endAtShuttle({ ...game(), credits: [20, 3] });
    const { state } = continueGame(ended);
    const done = shuttle({
      ...state,
      turn: { ...state.turn, number: 3, seat: 0 },
      hands: [
        ["i1", "i2", "j1", "j2"],
        ["i3", "i4", "welfare", "longevity"],
      ],
      credits: [3, 20],
    });
    expect(done.events.map((e) => [e.type, "seat" in e ? e.seat : null])).toEqual([
      ["influences_revealed", 0],
      ["influences_revealed", 1],
      ["game_ended", null],
    ]);
    expect(done.state.result).toMatchObject({ winners: [1], scores: [1, 2] });
  });

  it("neither counts nor reveals them when that victory is off", () => {
    const { state } = continueGame(
      endAtShuttle({ ...game({ noInfluenceVictory: true }), credits: [20, 3] }),
    );
    const last = { ...state, turn: { ...state.turn, number: 3, seat: 0 }, hands: [four, []] };
    expect(endAtShuttle(last).result).toMatchObject({ winners: [0], scores: [1, 0] });
  });

  it.each([
    ["nobody meets a goal", {}, [3, 3], [0, 0]],
    ["nobody meets two at once", { twoGoals: true }, [3, 20], [0, 1]],
  ])("keeps the earlier winners when %s, with the real scores", (_name, rules, credits, scores) => {
    const won = endAtShuttle({
      ...game(rules, [tenColonists, outpost]),
      credits: [20, 3],
    });
    expect(won.result?.winners).toEqual([0]);
    const { state } = continueGame(won);
    const last = {
      ...state,
      bases: game().bases,
      cards: { ...state.cards, ...game().cards },
      turn: { ...state.turn, number: 3, seat: 0 },
      credits,
    };
    expect(endAtShuttle(last).result).toEqual({ reason: "victory", winners: [0], scores });
  });
});

describe("the view", () => {
  it("counts the turns down and keeps the earlier winners", () => {
    const ended = endAtShuttle({ ...game({}, [outpost, outpost, outpost]), credits: [3, 25, 25] });
    let { state } = continueGame(ended);
    const seen = new Map<number, unknown>();
    while (state.pending !== null) {
      seen.set(state.turn.number, viewFor(state, null).extraRound);
      const { id, seat, options } = state.pending;
      const applied = applyChoice(state, { seat, decision: id, option: options[0].id });
      if (!applied.ok) throw new Error(applied.error.message);
      state = applied.state;
    }
    const previousWinners = [1, 2];
    expect([...seen.values()]).toEqual([
      { turnsLeft: 3, previousWinners },
      { turnsLeft: 2, previousWinners },
      { turnsLeft: 1, previousWinners },
    ]);
    expect(viewFor(state, 0).extraRound).toEqual({ turnsLeft: 0, previousWinners });
  });

  it("tells nobody of 4 Influences before the count", () => {
    const { state } = continueGame(endAtShuttle({ ...game(), credits: [20, 3] }));
    const turn = (cards: GameState["cards"]) => shuttle({ ...state, cards, hands: [[], four] });
    const modules = Object.fromEntries(four.map((id) => [id, "mod-depot"]));
    const one = turn(state.cards);
    const other = turn({ ...state.cards, ...modules });
    for (const seat of [null, 0]) {
      expect(viewFor(one.state, seat)).toEqual(viewFor(other.state, seat));
      expect(one.events.map((e) => eventFor(e, seat))).toEqual(
        other.events.map((e) => eventFor(e, seat)),
      );
    }
  });
});

it("can go on again after the round, with rising turn and decision numbers", async () => {
  let state = endAtShuttle({ ...game(), credits: [25, 3] });
  for (let time = 1; time <= 3; time += 1) {
    const before = state.counters.decisions;
    state = (await round(state, passing)).state;
    expect(state.turn.number).toBe(1 + 2 * time);
    expect(state.counters.decisions).toBeGreaterThan(before);
  }
});

test("a round after any victory of a random game is one turn each and one count", async () => {
  const seen = { agent: 0, midTurn: 0, shuttle: 0, paidSupply: 0, kept: 0, changed: 0, reveals: 0 };
  const seats = new Set<number>();
  const rules = new Set<string>();
  await fc.assert(
    fc.property(
      fc.string(),
      fc.integer({ min: 2, max: 6 }),
      fc.integer({ min: 0, max: 31 }),
      async (seed, players, bits) => {
        const played = play(
          {
            seats: players,
            influences: (bits & 1) === 0,
            kickstarter: (bits & 2) !== 0,
            twoGoals: (bits & 4) !== 0,
            biggerBase: (bits & 8) !== 0,
            noInfluenceVictory: (bits & 16) !== 0,
          },
          seed,
          seededPicker(seed),
        );
        let ended = played.state;
        // Twice, for the second round starts from the count of the first.
        for (const time of [1, 2]) {
          if (ended.result?.reason !== "victory") return;
          seats.add(players);
          // As the game has them: without Influences there is no Influence victory to take away.
          const { twoGoals, biggerBase, noInfluenceVictory } = ended.config;
          rules.add([twoGoals, biggerBase, noInfluenceVictory].map(Boolean).join());
          seen.agent += Number(ended.play.length > 0);
          seen.midTurn += Number(ended.turn.step !== "shuttle");
          seen.shuttle += Number(ended.turn.step === "shuttle");
          seen.paidSupply += Number(
            ended.supply.every((card) => cardById(ended.cards[card]).type === "influence"),
          );
          const { state, events } = await round(ended, seededPicker(`${seed}:${String(time)}`));
          const result = state.result;
          if (result?.reason === "victory") {
            const highest = Math.max(...result.scores);
            const kept = highest < (state.config.twoGoals ? 2 : 1);
            const best = result.scores.flatMap((n, seat) => (n === highest ? [seat] : []));
            expect(result.winners).toEqual(kept ? ended.result.winners : best);
            seen.kept += Number(kept);
            seen.changed += Number(String(result.winners) !== String(ended.result.winners));
          }
          seen.reveals += Number(events.some(({ type }) => type === "influences_revealed"));
          ended = state;
        }
      },
    ),
    { numRuns: 60, seed: 20261226, endOnFailure: true },
  );
  process.stdout.write(`extra rounds: ${JSON.stringify(seen)}\n`);
  expect(rules.size).toBe(8);
  expect([...seats].sort()).toEqual([2, 3, 4, 5, 6]);
  for (const [what, count] of Object.entries(seen)) expect(count, what).toBeGreaterThan(0);
}, 60_000);
