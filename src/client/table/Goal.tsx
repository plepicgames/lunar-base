// What wins the game, always in view on the picture table and first in Help (architecture, Screens).
// Each number has the badge and the word of its counter, so the sentence is their legend too.

import { Fragment } from "react";
import type { GameView } from "../../protocol/messages.ts";
import {
  COUNTERS,
  FOUR_INFLUENCES,
  goalsNeeded,
  influencesCount,
  influencesWin,
  oneCount,
  toWin,
} from "../words/goal.ts";
import { Badge } from "./Counters.tsx";
import styles from "./Goal.module.css";

/** What follows each of the three public ways to win: one of them wins, or they are counted. */
const ONE = [", ", " or ", ""];
const COUNTED = [", ", ", ", ""];

export function Goal({ view }: { readonly view: GameView }) {
  const counted = goalsNeeded(view) === 2 || oneCount(view);
  const after = counted ? COUNTED : ONE;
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
          {counted ? ", " : ", or "}
          <span className={styles.way}>
            <Badge of="influences" />
            {FOUR_INFLUENCES}
          </span>{" "}
          {influencesCount(view)}
        </>
      )}
    </p>
  );
}
