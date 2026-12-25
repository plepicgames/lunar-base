// A card on the phone table (architecture, Phone table). The same picture as
// `Card`, which the desktop keeps, but it takes the w591 image when the card is
// drawn wider than the w240 one can stay sharp on a dense screen, and it can
// fill the box it is put in. The w240 image, which the table has most likely
// loaded already, lies under the w591 one, so the card shows while that loads.

import type { CSSProperties } from "react";
import { assetUrl } from "../base.ts";
import { cardName } from "../cards.ts";
import { cardLabel, type Turns } from "../cards/Card.tsx";
import card from "../cards/Card.module.css";
import styles from "./phone.module.css";

/** Wider than this, the w240 image would be stretched on a phone's screen. */
const SHARP_W240 = 120;

/** The name of a card's button: the words it draws, the card first, and what the glow says. */
export const pickName = (cardId: string, pick: boolean) =>
  pick ? `${cardName(cardId)}, Pick: answers your decision` : cardName(cardId);

interface PhoneCardProps {
  readonly cardId: string;
  /** Width in pixels; left out, the card fills the width of its box. */
  readonly width?: number;
  readonly turns?: Turns;
  /** The reader's size: always the w591 image. */
  readonly large?: boolean;
  /** Out of view on a zoomed stage: the large image waits until the card comes into view. */
  readonly away?: boolean;
}

export function PhoneCard({
  cardId,
  width,
  turns = 0,
  large = false,
  away = false,
}: PhoneCardProps) {
  const wide = large || (!away && width !== undefined && width > SHARP_W240);
  const style = {
    "--card-width": width === undefined ? undefined : `${String(width)}px`,
    transform: turns === 0 ? undefined : `rotate(${String(turns * 90)}deg)`,
    backgroundImage: wide ? `url("${assetUrl(`cards/w240/${cardId}.webp`)}")` : undefined,
    backgroundSize: wide ? "100% 100%" : undefined,
  } as CSSProperties;
  return (
    <span
      className={`${card.card} ${styles.card}`}
      style={style}
      data-fill={width === undefined ? "" : undefined}
    >
      <img
        className={card.image}
        src={assetUrl(`cards/${wide ? "w591" : "w240"}/${cardId}.webp`)}
        alt={cardLabel(cardId)}
        draggable={false}
      />
    </span>
  );
}
