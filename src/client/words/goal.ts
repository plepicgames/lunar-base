// What wins, and how far a player is, in the words both tables use (rules, section 11).

import type { GameView } from "../../protocol/messages.ts";

type Player = GameView["players"][number];

/** The three public ways to win, in the order the counters show them: the name and the badge of each. */
export const COUNTERS = [
  ["credits", "Credits", "credits"],
  ["colonists", "colonists", "colonists"],
  ["achievements", "achievements", "scientific-achievement"],
] as const;

/** The Influences in your own hand: counted for nobody else, and only with the option. */
export const INFLUENCES = ["influences", "Influences", "influence"] as const;

export const TO_WIN = "To win:";

/** How many Influences in the hand win (R11.1): no card changes the number, so no view carries it. */
const INFLUENCES_TO_WIN = 4;

/** The fourth way, with the Influence option only (R11.4): its number, which has a badge, and when it counts. */
export const FOUR_INFLUENCES = `${String(INFLUENCES_TO_WIN)} Influences`;
export const AT_TURN_END = "in your hand at the end of your turn";
export const INFLUENCES_WIN = `or ${FOUR_INFLUENCES} ${AT_TURN_END}`;

/** One way to win as far as a player is: the number against its target. */
export interface Condition {
  readonly counter: (typeof COUNTERS | readonly [typeof INFLUENCES])[number][0];
  /** Its name at the beginning of a line: "Colonists". */
  readonly label: string;
  readonly badge: string;
  readonly value: number;
  readonly target: number;
  readonly met: boolean;
  /** All of it for a screen reader: "Colonists 7 of 10". */
  readonly says: string;
}

const countOf = (player: Player, counter: (typeof COUNTERS)[number][0]): number =>
  counter === "achievements" ? player.achievements.length : player[counter];

/**
 * How far a player is, against the targets of the view: the three public counters, and the
 * Influences where this view may know their number.
 */
export function conditionsOf(
  player: Player,
  targets: GameView["targets"],
  influences: number | null,
): readonly Condition[] {
  const condition = (
    [counter, name, badge]: (typeof COUNTERS)[number] | typeof INFLUENCES,
    value: number,
    target: number,
  ): Condition => {
    const label = name.charAt(0).toUpperCase() + name.slice(1);
    const says = `${label} ${String(value)} of ${String(target)}`;
    return { counter, label, badge, value, target, met: value >= target, says };
  };
  return [
    ...COUNTERS.map((of) => condition(of, countOf(player, of[0]), targets[of[0]])),
    ...(influences === null ? [] : [condition(INFLUENCES, influences, INFLUENCES_TO_WIN)]),
  ];
}
