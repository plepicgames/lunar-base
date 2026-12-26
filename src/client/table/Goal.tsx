// What wins the game, always in view on the picture table and first in Help (architecture, Screens).
// Each number has the badge and the word of its counter, so the sentence is their legend too.

import { Fragment } from "react";
import type { GameView } from "../../protocol/messages.ts";
import {
  AT_TURN_END,
  COUNTERS,
  FOUR_INFLUENCES,
  goalsNeeded,
  influencesWin,
  toWin,
} from "../words/goal.ts";
import { Badge } from "./Counters.tsx";
import styles from "./Goal.module.css";

/** What follows each of the three public ways to win: one of them wins, or any two together. */
const ONE = [", ", " or ", ""];
const TWO = [", ", ", ", ""];

export function Goal({ view }: { readonly view: GameView }) {
  const two = goalsNeeded(view) === 2;
  const after = two ? TWO : ONE;
  return (
    <p className={styles.goal} data-goal="">
      <strong>{toWin(view)}</strong>{" "}
      {COUNTERS.map(([counter, name], at) => (
        <Fragment key={counter}>
          <span className={styles.way}>
            <Badge of={counter} />
            {view.targets[counter]} {name}
          </span>
          {after[at]}
        </Fragment>
      ))}
      {influencesWin(view) && (
        <>
          {two ? ", " : ", or "}
          <span className={styles.way}>
            <Badge of="influences" />
            {FOUR_INFLUENCES}
          </span>{" "}
          {AT_TURN_END}
        </>
      )}
    </p>
  );
}
