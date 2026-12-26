// The house rules in words (rules, section 15): the lobby, the waiting room and Help say the same.

import type { HouseRules } from "../../protocol/messages.ts";

export const HOUSE_RULES = "House rules";

/** The settings of a new game, in the order of the form. */
export const HOUSE_RULE_LABELS = [
  ["twoGoals", "Meet two goals at once"],
  ["biggerBase", "Bigger base: 30 Credits, 12 colonists or 6 different achievements"],
  ["noInfluenceVictory", "No Influence victory"],
] as const satisfies readonly (readonly [keyof HouseRules, string])[];

/** The house rules that a game has, or null without any. */
export function houseRulesSaid(game: HouseRules): string | null {
  const said = HOUSE_RULE_LABELS.flatMap(([rule, label]) => (game[rule] ? [label] : []));
  return said.length === 0 ? null : `${HOUSE_RULES}: ${said.join(" · ")}`;
}
