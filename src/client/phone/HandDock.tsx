// The hand on the phone table (architecture, Phone table): the top of each
// card and its name as text, in a row that scrolls sideways and never
// overlaps. A tap on a card opens the reader. A card that answers your
// decision glows and carries a "Pick" tag; it is still only read by a tap.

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
  /** The cards that answer your decision. */
  readonly picks?: ReadonlySet<string>;
}

const NO_PICKS: ReadonlySet<string> = new Set();

export function HandDock({ view, onRead, picks = NO_PICKS }: HandDockProps) {
  const { hand } = view;
  const row = useRef<HTMLUListElement>(null);
  const more = useOverflow(row);
  // A row at its first card stays there when cards come: the browser's snapping would keep the
  // card it was on, and a new first card, perhaps one to pick, would lie out of view at the left.
  const atStart = useRef(true);
  const cards = hand.map((card) => card.instance).join(" ");
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the cards of the hand change
  useLayoutEffect(() => {
    const element = row.current;
    if (element !== null && atStart.current) element.scrollLeft = 0;
  }, [cards]);
  return (
    <div className={styles.hand}>
      <p className={styles.handLabel}>
        <span>{view.you === null ? "You are watching" : `Your hand · ${String(hand.length)}`}</span>
        {more && <span>Swipe for more →</span>}
      </p>
      <ul
        ref={row}
        className={styles.handRow}
        aria-label="Your hand"
        onScroll={(event) => {
          atStart.current = event.currentTarget.scrollLeft < 4;
        }}
      >
        {hand.map((card) => (
          <li
            key={card.instance}
            className={styles.handCard}
            data-pick={picks.has(card.instance) ? "" : undefined}
          >
            <button
              type="button"
              className={styles.handButton}
              data-instance={card.instance}
              aria-label={`${cardName(card.cardId)}${picks.has(card.instance) ? ", answers your decision" : ""}`}
              aria-haspopup="dialog"
              onClick={() => {
                onRead(card.instance);
              }}
            >
              <span className={styles.crop}>
                <PhoneCard cardId={card.cardId} width={70} />
                {picks.has(card.instance) && (
                  <span className={styles.pick} aria-hidden="true">
                    Pick
                  </span>
                )}
              </span>
              <span className={styles.caption}>{cardName(card.cardId)}</span>
            </button>
          </li>
        ))}
        {hand.length === 0 && (
          <li className={styles.empty}>
            {view.you === null ? "You have no seat in this game" : "No cards in your hand"}
          </li>
        )}
      </ul>
    </div>
  );
}
