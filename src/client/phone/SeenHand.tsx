// The sheet of another player's hand that you looked at (architecture, Phone
// table, A seen hand): the cards as they were then. A tap reads one; nothing
// here sends. While your choice waits on the look, the foot leads to it.

import type { GameView } from "../../protocol/messages.ts";
import { CardGrid } from "./CardGrid.tsx";
import type { Look } from "./look.ts";
import { Sheet } from "./Sheet.tsx";
import { groupLabel, type Group } from "./ui.ts";
import styles from "./DecisionSheet.module.css";
import sheet from "./Sheet.module.css";

interface SeenHandProps {
  readonly view: GameView;
  readonly look: Look;
  /** The sheet opened by itself. */
  readonly alone: boolean;
  readonly onRead: (group: Group) => (instance: string) => void;
  /** Opens your decision's sheet in the place of this one, when one waits. */
  readonly onChoice: (() => void) | null;
  readonly onClose: () => void;
}

/** "Bea’s hand · 3", as the sheet and the button that opens it again say it. */
export function seenLabel(view: GameView, { seat, cards }: Look): string {
  return `${groupLabel(view, { kind: "seen", seat, cards })} · ${String(cards.length)}`;
}

export function SeenHand({ view, look, alone, onRead, onChoice, onClose }: SeenHandProps) {
  const group: Group = { kind: "seen", ...look };
  return (
    <Sheet
      title={seenLabel(view, look)}
      alone={alone}
      onClose={onClose}
      foot={
        onChoice === null ? undefined : (
          <div className={styles.foot}>
            <div className={styles.ways}>
              <button type="button" className={styles.way} onClick={onChoice}>
                Go on to your choice
              </button>
            </div>
          </div>
        )
      }
    >
      {look.cards.length === 0 ? (
        <p className={sheet.hint}>There are no cards in this hand.</p>
      ) : (
        <>
          <p className={sheet.hint}>Only you see this. Tap a card to read it.</p>
          <CardGrid cards={look.cards} label={groupLabel(view, group)} onRead={onRead(group)} />
        </>
      )}
    </Sheet>
  );
}
