// The result of the game (architecture, Phone table, Result): who won, what
// each player had met, and the winner's Influences once they are revealed. It
// opens by itself once, as soon as nothing lies over the table; after "Explore
// the table" the prompt opens it again, and has the other two buttons too.

import type { GameView } from "../../protocol/messages.ts";
import type { LogEvent } from "../table/Log.tsx";
import { outcomeOf, type Revealed } from "../words/result.ts";
import { CardGrid } from "./CardGrid.tsx";
import type { Continuing, Leaving } from "../sending.ts";
import { ContinueButton, GuardedButton } from "./GuardedButton.tsx";
import type { SheetParts } from "./Sheet.tsx";
import { Standings } from "./Standings.tsx";
import type { Group } from "./ui.ts";
import styles from "./More.module.css";

interface ResultProps {
  readonly view: GameView;
  readonly events: readonly LogEvent[];
  readonly leaving: Leaving;
  readonly continuing: Continuing | null;
  readonly onRead: (group: Group) => (instance: string) => void;
  readonly onClose: () => void;
}

/** The Influences that made `player` win. */
function RevealedCards({ player, cards, onRead }: Revealed & Pick<ResultProps, "onRead">) {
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
  continuing,
  onRead,
  onClose,
}: ResultProps): SheetParts | null {
  const outcome = outcomeOf(view, events);
  if (outcome === null) return null;
  return {
    title: outcome.headline,
    reads: true,
    body: (
      <>
        {outcome.before !== null && <p className={styles.needed}>{outcome.before}</p>}
        {outcome.needed !== null && <p className={styles.needed}>{outcome.needed}</p>}
        <Standings view={view} final={outcome.standings} />
        {outcome.revealed.map((one) => (
          <RevealedCards key={one.player.seat} {...one} onRead={onRead} />
        ))}
      </>
    ),
    foot: (
      <div className={styles.foot}>
        <button type="button" className={styles.way} onClick={onClose}>
          Explore the table
        </button>
        <ContinueButton className={`${styles.way} ${styles.again}`} continuing={continuing} />
        <GuardedButton
          className={`${styles.way} ${styles.lobby}`}
          disabled={leaving.disabled}
          onPress={leaving.leave}
        >
          Back to lobby
        </GuardedButton>
      </div>
    ),
  };
}
