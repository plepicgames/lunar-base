// The bar at the foot of the phone table (architecture, Phone table): Supply
// and Discard with their counts, Log and More. Each opens its sheet. The
// reader's lower Close lies over the bar on a phone on its side, so for a
// moment after the reader closes the bar takes no tap.

import { useLayoutEffect, useRef } from "react";
import type { GameView } from "../../protocol/messages.ts";
import type { SheetName } from "./ui.ts";
import styles from "./phone.module.css";

interface NavBarProps {
  readonly view: GameView;
  /** The reader lies over the table. */
  readonly covered: boolean;
  readonly onOpen: (sheet: SheetName) => void;
}

/** Longer than most second taps of an impatient finger. Nothing in the bar sends. */
const QUIET_MS = 400;

const cards = (count: number) => `${String(count)} ${count === 1 ? "card" : "cards"}`;

export function NavBar({ view, covered, onOpen }: NavBarProps) {
  const uncovered = useRef(Number.NEGATIVE_INFINITY);
  useLayoutEffect(() => {
    if (!covered) return;
    return () => {
      uncovered.current = Date.now();
    };
  }, [covered]);
  const items = [
    ["supply", "Supply", view.supply.length, `, ${cards(view.supply.length)}`],
    ["discard", "Discard", view.discardCount, `, ${cards(view.discardCount)}`],
    ["log", "Log", "≡", null],
    ["more", "More", "⋯", null],
  ] as const;
  return (
    <nav className={styles.bar} aria-label="Table">
      {items.map(([sheet, name, sign, heard]) => (
        <button
          key={sheet}
          type="button"
          className={styles.barButton}
          // Where cards come from and go to, for what moves (moments/anchors.ts).
          data-pile={sheet === "supply" || sheet === "discard" ? sheet : undefined}
          aria-haspopup="dialog"
          onClick={(event) => {
            // A press of the keyboard or a screen reader has a detail of 0.
            if (event.detail !== 0 && Date.now() - uncovered.current < QUIET_MS) return;
            onOpen(sheet);
          }}
        >
          <b aria-hidden="true">{sign}</b>
          <span>
            {name}
            {heard !== null && <span className={styles.heard}>{heard}</span>}
          </span>
        </button>
      ))}
    </nav>
  );
}
