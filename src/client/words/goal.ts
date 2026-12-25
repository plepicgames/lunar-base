// What wins, in the words both tables use (rules, section 11).

/** The three public ways to win, in the order the counters show them: the name and the badge of each. */
export const COUNTERS = [
  ["credits", "Credits", "credits"],
  ["colonists", "colonists", "colonists"],
  ["achievements", "achievements", "scientific-achievement"],
] as const;

/** The Influences in your own hand: counted for nobody else, and only with the option. */
export const INFLUENCES = ["influences", "Influences", "influence"] as const;

export const TO_WIN = "To win:";

/** The fourth way, with the Influence option only (R11.4): its number, which has a badge, and when it counts. */
export const FOUR_INFLUENCES = "4 Influences";
export const AT_TURN_END = "in your hand at the end of your turn";
export const INFLUENCES_WIN = `or ${FOUR_INFLUENCES} ${AT_TURN_END}`;
