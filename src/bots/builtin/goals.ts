import type { PlayerView, ViewPlayer } from "../../engine/index.ts";

/** The score of an option that wins the game. */
export const WIN = 1_000_000;
export const CREDIT = 3;
/** A Credit beyond the target can still be spent, and no more. */
const SPARE_CREDIT = 1;
/** One met condition where two are needed (R15): worth keeping, not a win. */
const GOAL = 60;
/** The same condition while 4 Influences wait for the end of the turn: both together may win there. */
const PAIR = 250;

/** The public numbers that conditions 1 to 3 count. */
export interface Standing {
  readonly credits: number;
  readonly colonists: number;
  readonly achievements: number;
}

export const standingOf = (player: ViewPlayer): Standing => ({
  credits: player.credits,
  colonists: player.colonists,
  achievements: new Set(player.achievements).size,
});

/** What the view says about winning this game, as scores. The config is never read. */
export function goalsOf(view: PlayerView) {
  const { targets } = view;
  const needed = view.goalsNeeded ?? 1;
  const met = (standing: Standing): number =>
    Number(standing.credits >= targets.credits) +
    Number(standing.colonists >= targets.colonists) +
    Number(standing.achievements >= targets.achievements);

  /**
   * A win or its loss, or the conditions gained or lost on the way to two. Only what is public is
   * counted: it wins at once. Influences win later if at all, so they never make a win here.
   */
  function change(before: Standing, after: Standing, fourWait = false): number {
    const was = met(before);
    const is = met(after);
    if (is >= needed) return was >= needed ? 0 : WIN;
    if (was >= needed) return -WIN;
    return needed === 1 ? 0 : (is - was) * (fourWait ? PAIR : GOAL);
  }

  /** The Credits alone. With two conditions needed, those beyond the target count less. */
  function money(from: number, to: number): number {
    if (needed === 1) return (to - from) * CREDIT;
    const worth = (credits: number) =>
      Math.min(credits, targets.credits) * CREDIT +
      Math.max(0, credits - targets.credits) * SPARE_CREDIT;
    return worth(to) - worth(from);
  }

  /** Credits gained or spent, and the condition they meet or give up where two are needed. */
  function credits(player: Standing, from: number, to: number, fourWait = false): number {
    const plain = money(from, to);
    if (needed === 1) return plain;
    return plain + change({ ...player, credits: from }, { ...player, credits: to }, fourWait);
  }

  return {
    needed,
    /** Whether 4 Influences meet a condition. */
    influenceVictory: view.influenceVictory !== false,
    met,
    wins: (standing: Standing) => met(standing) >= needed,
    change,
    money,
    credits,
  };
}
