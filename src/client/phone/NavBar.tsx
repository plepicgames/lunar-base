// The bar at the foot of the phone table (architecture, Phone table): Supply
// and Discard with their counts, each opening its sheet. Log and More join it
// later.

import type { GameView } from "../../protocol/messages.ts";
import type { SheetName } from "./ui.ts";
import styles from "./phone.module.css";

interface NavBarProps {
  readonly view: GameView;
  readonly onOpen: (sheet: SheetName) => void;
}

export function NavBar({ view, onOpen }: NavBarProps) {
  const items = [
    ["supply", "Supply", view.supply.length],
    ["discard", "Discard", view.discardCount],
  ] as const;
  return (
    <nav className={styles.bar} aria-label="Table">
      {items.map(([sheet, name, count]) => (
        <button
          key={sheet}
          type="button"
          className={styles.barButton}
          aria-label={`${name}, ${String(count)} ${count === 1 ? "card" : "cards"}`}
          aria-haspopup="dialog"
          onClick={() => {
            onOpen(sheet);
          }}
        >
          <b>{count}</b>
          {name}
        </button>
      ))}
    </nav>
  );
}
