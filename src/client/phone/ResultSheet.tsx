// The result of the game (architecture, Phone table, Result): who won, what
// each player had met, and the winner's Influences once they are revealed. It
// opens by itself once, as soon as nothing lies over the table; after "Explore
// the table" the prompt opens it again, and has "Back to lobby" too.

import type { GameView } from "../../protocol/messages.ts";
import { headline } from "../screens/Result.tsx";
import type { LogEvent } from "../table/Log.tsx";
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

/** The Influences that made `winners` win: only the event of the end names them. */
function Revealed({ view, events, onRead }: Pick<ResultProps, "view" | "events" | "onRead">) {
  const reveal = events.findLast((event) => event.type === "influences_revealed");
  if (reveal?.type !== "influences_revealed") return null;
  if (view.result?.winners.includes(reveal.seat) !== true) return null;
  const from = `${view.players[reveal.seat].name}’s Influences`;
  return (
    <section aria-label="Revealed Influences" className={styles.revealed}>
      <h3>{from}</h3>
      <CardGrid
        cards={reveal.cards}
        label={from}
        onRead={onRead({ kind: "named", from, cards: reveal.cards })}
      />
    </section>
  );
}

export function resultParts(props: ResultProps): SheetParts | null {
  const { view, leaving, onClose } = props;
  if (view.result === null) return null;
  return {
    title: headline(view, view.result),
    body: (
      <>
        <Standings view={view} final />
        <Revealed {...props} />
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
