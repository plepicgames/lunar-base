// The hand on the phone table (architecture, Phone table): the top of each
// card and its name as text, in a row that scrolls sideways and never
// overlaps. A tap on a card opens the reader. A card that answers your
// decision glows and carries a "Pick" tag; it is still only read by a tap.
// While none of them is in view a button at the edge of the row says on which
// side one lies and scrolls to it. The row never scrolls by itself: a card
// would move under a finger.

import { useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import { PhoneCard } from "./PhoneCard.tsx";
import styles from "./phone.module.css";

type Side = "left" | "right";

/** A card to pick and the middle of its box, from the left edge of the row as it shows. */
interface Pick {
  readonly card: HTMLElement;
  readonly at: number;
}

function picksOf(row: HTMLElement): readonly Pick[] {
  const { left } = row.getBoundingClientRect();
  return [...row.querySelectorAll<HTMLElement>("[data-pick]")].map((card) => {
    const box = card.getBoundingClientRect();
    return { card, at: box.left + box.width / 2 - left };
  });
}

/** The nearest card to pick, and its side, when the middle of none is in view. */
function outOfView(row: HTMLElement): (Pick & { readonly side: Side }) | null {
  const width = row.clientWidth;
  const picks = picksOf(row);
  if (width === 0 || picks.some(({ at }) => at >= 0 && at <= width)) return null;
  const away = ({ at }: Pick) => (at < 0 ? -at : at - width);
  const [nearest] = [...picks].sort((one, other) => away(one) - away(other));
  return nearest === undefined ? null : { ...nearest, side: nearest.at < 0 ? "left" : "right" };
}

/**
 * Whether the row holds more than it shows, and on which side the cards to pick lie when none is
 * in view: measured after each render, scroll and resize.
 */
function useRow(row: RefObject<HTMLElement | null>) {
  const [overflow, setOverflow] = useState(false);
  const [side, setSide] = useState<Side | null>(null);
  const measure = () => {
    const element = row.current;
    if (element === null) return;
    setOverflow(element.scrollWidth > element.clientWidth + 1);
    setSide(outOfView(element)?.side ?? null);
  };
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const element = row.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => {
      setOverflow(element.scrollWidth > element.clientWidth + 1);
      setSide(outOfView(element)?.side ?? null);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [row]);
  return { overflow, side, measure };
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
  const { overflow: more, side, measure } = useRow(row);
  // A row at its first card stays there when cards come: the browser's snapping would keep the
  // card it was on, and a new first card, perhaps one to pick, would lie out of view at the left.
  const atStart = useRef(true);
  const cards = hand.map((card) => card.instance).join(" ");
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the cards of the hand change
  useLayoutEffect(() => {
    const element = row.current;
    if (element !== null && atStart.current) element.scrollLeft = 0;
  }, [cards]);
  const showPick = () => {
    const element = row.current;
    const pick = element === null ? null : outOfView(element);
    if (element === null || pick === null) return;
    element.scrollLeft += pick.at - element.clientWidth / 2;
  };
  return (
    <div className={styles.hand}>
      <p className={styles.handLabel}>
        <span>{view.you === null ? "You are watching" : `Your hand · ${String(hand.length)}`}</span>
        {more && <span>Swipe for more →</span>}
      </p>
      <div className={styles.handCards}>
        <ul
          ref={row}
          className={styles.handRow}
          aria-label="Your hand"
          onScroll={(event) => {
            atStart.current = event.currentTarget.scrollLeft < 4;
            measure();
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
        {side !== null && (
          <button
            type="button"
            className={styles.handMore}
            data-side={side}
            aria-label={`Show the card to pick, further ${side}`}
            onClick={showPick}
          >
            <span aria-hidden="true">{side === "left" ? "← Pick" : "Pick →"}</span>
          </button>
        )}
      </div>
    </div>
  );
}
