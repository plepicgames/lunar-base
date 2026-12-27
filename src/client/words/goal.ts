// What wins, and how far a player is, in the words both tables use (rules, section 11).

import type { GameView } from "../../protocol/messages.ts";
import { cardType } from "../cards.ts";

type Player = GameView["players"][number];

/** The three public ways to win, in the order the counters show them: the name and the badge of each. */
export const COUNTERS = [
  ["credits", "Credits", "credits"],
  ["colonists", "colonists", "colonists"],
  ["achievements", "achievements", "scientific-achievement"],
] as const;

/** The Influences in your own hand: counted for nobody else, and only where four of them win. */
export const INFLUENCES = ["influences", "Influences", "influence"] as const;

/** How many of the ways a player must meet at the same moment (R15.1). */
export const goalsNeeded = (view: GameView): number => view.goalsNeeded ?? 1;

/** What wins there, in the middle of a sentence. */
export const TWO_GOALS = "two goals at once";

/** Whether the game is, or was, decided by the one count after one more turn each (R15.8). */
export const oneCount = (view: GameView): boolean => view.extraRound !== undefined;

/** What stands before the ways to win. */
export function toWin(view: GameView): string {
  const two = goalsNeeded(view) === 2;
  if (oneCount(view))
    return two ? "Most of these at the end wins, at least two:" : "Most of these at the end wins:";
  return two ? "To win, any two at once:" : "To win:";
}

/** Whether four Influences are one of the ways: with the option, unless a house rule says no. */
export const influencesWin = (view: GameView): boolean =>
  view.config.influences && view.influenceVictory !== false;

/** How many Influences in the hand win (R11.1): no card changes the number, so no view carries it. */
const INFLUENCES_TO_WIN = 4;

/** The fourth way, where `influencesWin` (R11.4): its number, which has a badge, and when it counts. */
export const FOUR_INFLUENCES = `${String(INFLUENCES_TO_WIN)} Influences`;
export const influencesCount = (view: GameView): string =>
  oneCount(view) ? "in the hand" : "in your hand at the end of your turn";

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

export const countOf = (player: Player, counter: (typeof COUNTERS)[number][0]): number =>
  counter === "achievements" ? player.achievements.length : player[counter];

/** By the catalogue; a card that it does not know yet goes by its id. */
const isInfluence = (cardId: string): boolean => {
  const type = cardType(cardId);
  return type === undefined ? /^(ks-)?inf-/.test(cardId) : type === "influence";
};

/** The Influences in your own hand, the only ones this view knows, or null when four do not win. */
export function ownInfluences(view: GameView): number | null {
  if (!influencesWin(view)) return null;
  return view.hand.filter(({ cardId }) => isInfluence(cardId)).length;
}

/** The picture of an achievement in words. */
export const achievementName = (achievement: string): string =>
  `Achievement ${achievement.replaceAll("_", " ")}`;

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
