// The result of the game (architecture, Phone table, Result): who won, what
// each player had met, and the winner's Influences once they are revealed. It
// opens by itself once, as soon as nothing lies over the table; after "Explore
// the table" the prompt opens it again, and has "Back to lobby" too.

import type { GameView } from "../../protocol/messages.ts";
import type { LogEvent } from "../table/Log.tsx";
import { outcomeOf, type Outcome } from "../words/result.ts";
import { CardGrid } from "./CardGrid.tsx";
import type { Leaving } from "../sending.ts";
import { LeaveButton } from "./LeaveButton.tsx";
import type { SheetParts } from "./Sheet.tsx";
import { Standings } from "./Standings.tsx";
import type { Group } from "./ui.ts";
import styles from "./More.module.css";

interface ResultProps {
  readonly view: GameView;
  readonly events: readonly LogEvent[];
  readonly leaving: Leaving;
  readonly onRead: (group: Group) => (instance: string) => void;
  readonly onClose: () => void;
}

/** The Influences that made `player` win. */
function Revealed({
  player,
  cards,
  onRead,
}: NonNullable<Outcome["revealed"]> & Pick<ResultProps, "onRead">) {
  const from = `${player.name}’s Influences`;
  return (
    <section aria-label="Revealed Influences" className={styles.revealed}>
      <h3>{from}</h3>
      <CardGrid cards={cards} label={from} onRead={onRead({ kind: "named", from, cards })} />
    </section>
  );
}

export function resultParts({
  view,
  events,
  leaving,
  onRead,
  onClose,
}: ResultProps): SheetParts | null {
  const outcome = outcomeOf(view, events);
  if (outcome === null) return null;
  return {
    title: outcome.headline,
    body: (
      <>
        {outcome.needed !== null && <p className={styles.needed}>{outcome.needed}</p>}
        <Standings view={view} final={outcome.standings} />
        {outcome.revealed && <Revealed {...outcome.revealed} onRead={onRead} />}
      </>
    ),
    foot: (
      <div className={styles.foot}>
        <button type="button" className={styles.way} onClick={onClose}>
          Explore the table
        </button>
        <LeaveButton
          className={`${styles.way} ${styles.lobby}`}
          disabled={leaving.disabled}
          onPress={leaving.leave}
        >
          Back to lobby
        </LeaveButton>
      </div>
    ),
  };
}
