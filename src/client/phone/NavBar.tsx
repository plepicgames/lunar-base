// The bar at the foot of the phone table (architecture, Phone table): Supply
// and Discard with their counts, Log and More. Each opens its sheet.

import type { GameView } from "../../protocol/messages.ts";
import type { SheetName } from "./ui.ts";
import styles from "./phone.module.css";

interface NavBarProps {
  readonly view: GameView;
  readonly onOpen: (sheet: SheetName) => void;
}

const cards = (count: number) => `${String(count)} ${count === 1 ? "card" : "cards"}`;

export function NavBar({ view, onOpen }: NavBarProps) {
  const items = [
    ["supply", "Supply", view.supply.length, `Supply, ${cards(view.supply.length)}`],
    ["discard", "Discard", view.discardCount, `Discard, ${cards(view.discardCount)}`],
    ["log", "Log", "≡", "Log"],
    ["more", "More", "⋯", "More"],
  ] as const;
  return (
    <nav className={styles.bar} aria-label="Table">
      {items.map(([sheet, name, sign, label]) => (
        <button
          key={sheet}
          type="button"
          className={styles.barButton}
          aria-label={label}
          aria-haspopup="dialog"
          onClick={() => {
            onOpen(sheet);
          }}
        >
          <b aria-hidden="true">{sign}</b>
          {name}
        </button>
      ))}
    </nav>
  );
}
