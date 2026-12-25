// What wins the game, always in view on the picture table and first in Help (architecture, Screens).
// Each number has the badge and the word of its counter, so the sentence is their legend too.

import { Fragment } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { AT_TURN_END, COUNTERS, FOUR_INFLUENCES, TO_WIN } from "../words/goal.ts";
import { Badge } from "./Counters.tsx";
import styles from "./Goal.module.css";

/** What follows each of the three public ways to win. */
const AFTER = [", ", " or ", ""];

export function Goal({ view }: { readonly view: GameView }) {
  return (
    <p className={styles.goal} data-goal="">
      <strong>{TO_WIN}</strong>{" "}
      {COUNTERS.map(([counter, name], at) => (
        <Fragment key={counter}>
          <span className={styles.way}>
            <Badge of={counter} />
            {view.targets[counter]} {name}
          </span>
          {AFTER[at]}
        </Fragment>
      ))}
      {view.config.influences && (
        <>
          , or{" "}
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
