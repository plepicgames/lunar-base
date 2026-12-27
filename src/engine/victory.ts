import { achievementsOf, colonistsOf, type CardOf } from "./base.ts";
import { cardById } from "./catalogue.ts";
import type { GameEvent } from "./events.ts";
import { supplyEffects } from "./influences/supply.ts";
import type { AfterStep, Step } from "./loop.ts";
import type { ExtraRound, GameConfig, GameResult, GameState, HouseRules, Seat } from "./state.ts";

export interface VictoryThresholds {
  readonly credits: number;
  readonly colonists: number;
  readonly achievements: number;
}

/** What wins this game: the rulebook's section 11 with the house rules of the game (section 15). */
export interface VictoryRules {
  readonly targets: VictoryThresholds;
  /** How many conditions a player must meet at the same moment. */
  readonly goalsNeeded: 1 | 2;
  /** Whether 4 Influences meet condition 4. */
  readonly influenceVictory: boolean;
}

/**
 * R15: the house rules that are on. One that is off is left out, so old games and old pages see
 * none; without Influences there is no Influence victory to turn off.
 */
export function houseRulesOf(config: HouseRules & Pick<GameConfig, "influences">): HouseRules {
  return {
    ...(config.twoGoals ? { twoGoals: true } : {}),
    ...(config.biggerBase ? { biggerBase: true } : {}),
    ...(config.influences && config.noInfluenceVictory ? { noInfluenceVictory: true } : {}),
  };
}

/** R11.1 / R12.7 / R15: derived from the config and the Supply at each check; decided here alone. */
export function victoryRules(state: GameState): VictoryRules {
  const { twoGoals, biggerBase, noInfluenceVictory } = state.config;
  let colonists = biggerBase ? 12 : 10;
  let achievements = biggerBase ? 6 : 5;
  for (const { effect } of supplyEffects(state)) {
    if ("rule" in effect && effect.rule === "draft_influence_extra_cost") {
      colonists = Math.max(colonists, effect.colonists_to_win ?? colonists);
      achievements = Math.max(achievements, effect.achievements_to_win ?? achievements);
    }
  }
  return {
    targets: { credits: biggerBase ? 30 : 20, colonists, achievements },
    goalsNeeded: twoGoals ? 2 : 1,
    influenceVictory: noInfluenceVictory !== true,
  };
}

/** R11.1: Influences the active player must hold in the end-of-turn check for condition 4. */
export const INFLUENCES_TO_WIN = 4;

type Reveal = Extract<GameEvent, { type: "influences_revealed" }>;

interface Count {
  /** Conditions met by each seat. */
  readonly scores: readonly number[];
  /** The seats with the highest score. */
  readonly best: readonly Seat[];
  /** Whether that score ends the game. */
  readonly enough: boolean;
  /** The Influences that met condition 4, in seat order and each hand in its own. */
  readonly reveals: readonly Reveal[];
}

/** R11.3: conditions 1–3 for every seat, and condition 4 for the seats in `revealing`. */
function countGoals(state: GameState, revealing: readonly Seat[]): Count {
  const { targets, goalsNeeded, influenceVictory } = victoryRules(state);
  const cardOf: CardOf = (instance) => cardById(state.cards[instance]);
  const reveals = (influenceVictory ? revealing : []).flatMap((seat) => {
    const cards = state.hands[seat]
      .filter((instance) => cardOf(instance).type === "influence")
      .map((instance) => ({ instance, cardId: state.cards[instance] }));
    return cards.length < INFLUENCES_TO_WIN
      ? []
      : [{ type: "influences_revealed" as const, seat, cards }];
  });
  const scores = state.bases.map(
    (base, seat) =>
      Number(state.credits[seat] >= targets.credits) +
      Number(colonistsOf(base, cardOf) >= targets.colonists) +
      Number(achievementsOf(base, cardOf).size >= targets.achievements) +
      Number(reveals.some((reveal) => reveal.seat === seat)),
  );
  const highest = Math.max(...scores);
  const best = scores.flatMap((points, seat) => (points === highest ? [seat] : []));
  return { scores, best, enough: highest >= goalsNeeded, reveals };
}

function endGame(state: GameState, winners: readonly Seat[], { scores, reveals }: Count): Step {
  const result: GameResult = { reason: "victory", winners, scores };
  return {
    state: { ...state, result, stack: [], pending: null },
    events: [...reveals, { type: "game_ended", ...result }],
  };
}

/**
 * The game ends when a seat meets enough conditions; the highest number wins.
 * Only then are the Influences revealed (R11.4). When the game goes on, no
 * event tells of them.
 */
function endIfWon(state: GameState, revealing: readonly Seat[]): Step {
  const count = countGoals(state, revealing);
  return count.enough ? endGame(state, count.best, count) : { state };
}

/** R11.2 / R11.6: count conditions 1–3 for every seat at this moment; never condition 4. */
export function checkVictory(state: GameState): Step {
  return state.result === null ? endIfWon(state, []) : { state };
}

/**
 * R11.4: Shuttle Credits are already paid to everyone. The active player's 4
 * or more Influences meet condition 4 in the same count as everyone's
 * conditions 1–3. The reveal moves no card.
 */
export function checkEndOfTurn(state: GameState): Step {
  return state.result === null ? endIfWon(state, [state.turn.seat]) : { state };
}

/**
 * R15.8: the one count of the round, with condition 4 for every seat. It
 * always ends the game: when nobody meets enough, the winners from before the
 * round keep the victory (R15.9).
 */
function endExtraRound(state: GameState, { previousWinners }: ExtraRound): Step {
  const count = countGoals(state, [...state.hands.keys()]);
  return endGame(state, count.enough ? count.best : previousWinners, count);
}

/**
 * Use as Registry.afterStep: one check after the entire Shuttle payment, before
 * the deal. In a round of one more turn each only the last turn has one (R15.7).
 */
export const victoryAfterStep: AfterStep = (state, frame) => {
  const { extraRound, result } = state;
  const payment = frame.kind === "shuttle_step";
  if (extraRound === undefined || result !== null)
    return payment ? checkEndOfTurn(state) : checkVictory(state);
  return payment && state.turn.number === extraRound.lastTurn
    ? endExtraRound(state, extraRound)
    : { state };
};
