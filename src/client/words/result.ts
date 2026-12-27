// How a game ended, for the result of both tables (rules, section 11): who won, and what each player
// had met. Influences come from the event of the end alone, never from a hand.

import type { GameView } from "../../protocol/messages.ts";
import type { GameState } from "../connection.ts";
import { conditionsOf, goalsNeeded, TWO_GOALS, type Condition } from "./goal.ts";
import { beforeRound, namesOf } from "./round.ts";

type Player = GameView["players"][number];

/** One player's row. */
export interface Standing {
  readonly player: Player;
  readonly won: boolean;
  /** How many conditions were met, as the engine counted them (R11.3). */
  readonly score: number;
  readonly conditions: readonly Condition[];
}

export interface Outcome {
  readonly headline: string;
  /** What a victory took, where one goal was not enough (R15.1). */
  readonly needed: string | null;
  /** Who had won before one more turn each, when that says something new (R15.8, R15.9). */
  readonly before: string | null;
  /** The winners first, then the others, each in seat order. */
  readonly standings: readonly Standing[];
  /** The Influences that winners showed. Who showed them and did not win has only the number. */
  readonly revealed: readonly Revealed[];
}

export interface Revealed {
  readonly player: Player;
  readonly cards: readonly { readonly instance: string; readonly cardId: string }[];
}

/** A condition of the result for a screen reader: "Colonists 7 of 10, not met". */
export const heardAtEnd = ({ says, met }: Condition): string =>
  `${says}, ${met ? "met" : "not met"}`;

/** Who won, or why the game was stopped. */
export function headline(view: GameView, result: NonNullable<GameView["result"]>): string {
  switch (result.reason) {
    case "victory": {
      const names = result.winners.map((seat) => view.players[seat].name);
      return names.length > 1 ? `${namesOf(names)} share the victory` : `${names[0]} wins`;
    }
    case "step_limit":
      return "The game was stopped: it ran past its step limit. Nobody won.";
    case "turn_limit":
      return "The game was stopped: it ran past its turn limit. Nobody won.";
    case "engine_error":
      return "The game was stopped by an error. Nobody won.";
  }
}

/**
 * The Influences shown at the victory: the events right before its end. The log of a game that went
 * on also holds those of an earlier end, which say nothing about the hands now.
 */
function revealsOf(view: GameView, history: GameState["events"]) {
  if (view.result?.reason !== "victory") return [];
  const end = history.findLastIndex(({ type }) => type === "game_ended");
  const upTo = history.slice(0, Math.max(0, end));
  const first = upTo.findLastIndex(({ type }) => type !== "influences_revealed") + 1;
  return upTo.slice(first).filter((event) => event.type === "influences_revealed");
}

/** The end of the game, or null while it runs. */
export function outcomeOf(view: GameView, history: GameState["events"]): Outcome | null {
  const { players, result, targets } = view;
  if (result === null) return null;
  const reveals = revealsOf(view, history);
  const standings = players.map((player) => ({
    player,
    won: result.winners.includes(player.seat),
    score: result.scores[player.seat] ?? 0,
    conditions: conditionsOf(
      player,
      targets,
      reveals.find(({ seat }) => seat === player.seat)?.cards.length ?? null,
    ),
  }));
  return {
    headline: headline(view, result),
    needed:
      result.reason === "victory" && goalsNeeded(view) === 2
        ? `House rule: ${TWO_GOALS} were needed.`
        : null,
    before: beforeRound(view),
    standings: [...standings.filter(({ won }) => won), ...standings.filter(({ won }) => !won)],
    revealed: reveals
      .filter(({ seat }) => result.winners.includes(seat))
      .map(({ seat, cards }) => ({ player: players[seat], cards })),
  };
}
