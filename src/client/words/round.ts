// The words of one more turn each (rules, R15.5 to R15.9), which both tables use.

import type { GameView } from "../../protocol/messages.ts";
import { goalsNeeded, TWO_GOALS } from "./goal.ts";

/** The button after a victory, and what the round is called. */
export const ONE_MORE = "One more turn each";

/** "One more turn each: 3 turns left", with the current one, or null when no such round is played. */
export function roundLine({ extraRound, result }: GameView): string | null {
  if (extraRound === undefined || result !== null) return null;
  const { turnsLeft } = extraRound;
  return `${ONE_MORE}: ${String(turnsLeft)} ${turnsLeft === 1 ? "turn" : "turns"} left`;
}

/** "Ann", "Ann and Bea" or "Ann, Bea and Cy". */
export const namesOf = (names: readonly string[]): string =>
  names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
    : (names[0] ?? "");

const before = ({ extraRound, players }: GameView): readonly string[] =>
  (extraRound?.previousWinners ?? []).map((seat) => players[seat].name);

const keep = (names: readonly string[]): string =>
  `${namesOf(names)} ${names.length > 1 ? "keep" : "keeps"} the victory`;

/** What happens when the count finds nobody (R15.9). */
export const whoKeeps = (view: GameView): string =>
  `If nobody has reached ${goalsNeeded(view) === 2 ? "two" : "any"} of them, ${keep(before(view))}.`;

/** What the result of such a round says of who had won before it, or null when that is the same. */
export function beforeRound(view: GameView): string | null {
  const { extraRound, result } = view;
  if (extraRound === undefined || result === null) return null;
  const names = before(view);
  const needed = goalsNeeded(view);
  if (result.reason === "victory" && Math.max(...result.scores) < needed)
    return `After one more turn each nobody meets ${needed === 2 ? TWO_GOALS : "a goal"}, so ${keep(names)}.`;
  const same =
    result.winners.length === names.length &&
    extraRound.previousWinners.every((seat) => result.winners.includes(seat));
  return same ? null : `Before one more turn each, ${namesOf(names)} had won.`;
}
