// Your hand as overlapping cards in a fan (architecture, Behaviour). The
// cards share the width of the region: they overlap more as the hand grows,
// and the hovered or focused card rises. A card that an option of the pending
// decision points at glows and is that option's button; a Module the Build
// decision offers glows too and is the button that picks it.

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { GameView } from "../../protocol/messages.ts";
import type { CardTag } from "../cards/Tag.tsx";
import { ZoomCard } from "../cards/Zoom.tsx";
import { HAND_CARD_WIDTH } from "./sizing.ts";
import styles from "./Hand.module.css";

const GAP = 8;

/** The distance between the left edges of neighbours so `count` cards fit `width`. */
export function fanStep(count: number, width: number, cardWidth: number): number {
  if (count < 2) return 0;
  const spread = (width - cardWidth) / (count - 1);
  return Math.max(0, Math.min(cardWidth + GAP, spread));
}

/** The ring of a glowing card, which lies on the neighbour it overlaps. */
const RING = 3;

/** The width of card `index`, and of the tag over it, that its right neighbour leaves uncovered. */
function roomOf(index: number, count: number, step: number, cardWidth: number): number {
  return index === count - 1 || step >= cardWidth ? cardWidth : step - RING;
}

/** What pressing a card of the hand does while a decision points at it. */
export interface HandAction {
  /** The accessible name of the card's button. */
  readonly label: string;
  /** What the press does and pays, drawn on the card. */
  readonly tag?: CardTag;
  readonly onPress: () => void;
  /** Set for a card that is picked and stays picked: true for the one chosen. */
  readonly pressed?: boolean;
}

interface HandProps {
  readonly cards: GameView["hand"];
  /** Card instance to its action. A card without one only opens its zoom view. */
  readonly actions: ReadonlyMap<string, HandAction>;
  /** The width of a card; the fan is twice as tall. */
  readonly cardWidth?: number;
  /** How much larger than 16 px the table's text is: the tags grow with it. */
  readonly text?: number;
  /** The cards lie side by side in as many rows as they need, and none covers another. */
  readonly wraps?: boolean;
}

export function Hand({
  cards,
  actions,
  cardWidth = HAND_CARD_WIDTH,
  text = 1,
  wraps = false,
}: HandProps) {
  const region = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = region.current;
    if (element === null) return;
    const measure = () => {
      setWidth(element.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  // Before the first measure the region has no width: lay the cards out loose.
  const step = width === 0 || wraps ? cardWidth + GAP : fanStep(cards.length, width, cardWidth);
  const total = cards.length === 0 ? 0 : cardWidth + step * (cards.length - 1);
  const start = Math.max(0, (width - total) / 2);

  return (
    <section ref={region} aria-label="Your hand" className={styles.hand}>
      <ul
        className={wraps ? styles.rows : styles.fan}
        style={
          {
            height: wraps ? undefined : cardWidth * 2,
            "--hand-card": `${String(cardWidth)}px`,
          } as CSSProperties
        }
      >
        {cards.map((card, index) => {
          const action = actions.get(card.instance);
          return (
            <li
              key={card.instance}
              className={styles.slot}
              data-instance={card.instance}
              data-raises=""
              style={{ left: wraps ? undefined : start + step * index, width: cardWidth }}
            >
              <ZoomCard
                cardId={card.cardId}
                instance={card.instance}
                width={cardWidth}
                actionLabel={action?.label}
                actionTag={action?.tag}
                room={roomOf(index, cards.length, step, cardWidth) / text}
                pressed={action?.pressed}
                onPress={action?.onPress}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
