// The hand on the phone table (architecture, Phone table): the top of each
// card and its name as text, in a row that scrolls sideways and never
// overlaps. A tap on a card opens the reader.

import { useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import { PhoneCard } from "./PhoneCard.tsx";
import styles from "./phone.module.css";

/** Whether the row holds more than it shows, measured after each render and each resize. */
function useOverflow(row: RefObject<HTMLElement | null>): boolean {
  const [overflow, setOverflow] = useState(false);
  const measure = () => {
    const element = row.current;
    if (element !== null) setOverflow(element.scrollWidth > element.clientWidth + 1);
  };
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const element = row.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => {
      setOverflow(element.scrollWidth > element.clientWidth + 1);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [row]);
  return overflow;
}

interface HandDockProps {
  readonly view: GameView;
  readonly onRead: (instance: string) => void;
}

export function HandDock({ view, onRead }: HandDockProps) {
  const { hand } = view;
  const row = useRef<HTMLUListElement>(null);
  const more = useOverflow(row);
  return (
    <div className={styles.hand}>
      <p className={styles.handLabel}>
        <span>Your hand · {hand.length}</span>
        {more && <span>Swipe for more →</span>}
      </p>
      <ul ref={row} className={styles.handRow} aria-label="Your hand">
        {hand.map((card) => (
          <li key={card.instance} className={styles.handCard}>
            <button
              type="button"
              className={styles.handButton}
              aria-label={cardName(card.cardId)}
              aria-haspopup="dialog"
              onClick={() => {
                onRead(card.instance);
              }}
            >
              <span className={styles.crop}>
                <PhoneCard cardId={card.cardId} width={70} />
              </span>
              <span className={styles.caption}>{cardName(card.cardId)}</span>
            </button>
          </li>
        ))}
        {hand.length === 0 && <li className={styles.empty}>No cards in your hand</li>}
      </ul>
    </div>
  );
}
