// What wins, in the words both tables use (rules, section 11).

/** The three public ways to win, in the order the counters show them: the name and the badge of each. */
export const COUNTERS = [
  ["credits", "Credits", "credits"],
  ["colonists", "colonists", "colonists"],
  ["achievements", "achievements", "scientific-achievement"],
] as const;

export const TO_WIN = "To win:";

/** The fourth way, with the Influence option only (R11.4). */
export const INFLUENCES_WIN = "or 4 Influences in your hand at the end of your turn";
