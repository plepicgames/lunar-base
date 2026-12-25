// The tag of a card that a decision points at: what a press does and, where the
// engine names one, the price it pays (architecture, Behaviour). The card's
// button has its own accessible name, so the tag is not announced.

import styles from "./Tag.module.css";

/** What a press on a card does, with the width of the word in the tag's type, in pixels. */
const VERBS = {
  Play: 24,
  Draft: 31,
  Discard: 43,
  Resell: 34,
  Build: 27,
  Steal: 29,
  Action: 37,
} as const;
const CHECK = 12;
const SEPARATOR = 6;
const DIGIT = 7;
/** The tag's inset and padding before the text, and a pixel after it. */
const EDGE = 7;
/** Smaller type, no point and less air: what is left of a word's width, and the rest in pixels. */
const TIGHT = { word: 11 / 12, gap: 3, digit: 6.5, edge: 5 } as const;

export interface CardTag {
  readonly verb: keyof typeof VERBS;
  /** Credits the engine asks for. Left out when it names no price: never read as zero. */
  readonly price?: number;
}

/** One line, a shorter line, the price under the verb, or a strip read from top to bottom. */
export type TagShape = "line" | "tight" | "stack" | "strip";

/**
 * The widest shape whose text fits `room`, the pixels of the card that nothing covers. Only a tag
 * that `hangs` over the edge has the shorter line.
 */
export function tagShape(
  { verb, price }: CardTag,
  checked: boolean,
  room: number,
  hangs = false,
): TagShape {
  // A hanging tag has its check mark at the foot of the card.
  const letters = (checked && !hangs ? CHECK : 0) + VERBS[verb];
  const digits = price === undefined ? 0 : String(price).length;
  const word = EDGE + letters;
  if (word + (digits === 0 ? 0 : SEPARATOR + DIGIT * digits) <= room) return "line";
  const tight = TIGHT.edge + TIGHT.word * letters;
  if (hangs && tight + (digits === 0 ? 0 : TIGHT.gap + TIGHT.digit * digits) <= room)
    return "tight";
  return word <= room ? "stack" : "strip";
}

/** The words of a tag on one line: "Play · 2". */
export const tagText = ({ verb, price }: CardTag): string =>
  price === undefined ? verb : `${verb} · ${String(price)}`;

interface TagProps {
  readonly tag: CardTag;
  /** The card is picked and stays picked. */
  readonly checked?: boolean;
  /** The width of the card that shows at rest. Left out in the zoom view. */
  readonly room?: number;
  /** A card of the hand: the tag hangs over its top edge, clear of the printed name. */
  readonly hangs?: boolean;
}

export function Tag({ tag, checked = false, room, hangs = false }: TagProps) {
  return (
    <span
      aria-hidden="true"
      className={styles.tag}
      data-tag={room === undefined ? "text" : tagShape(tag, checked, room, hangs)}
      data-hangs={hangs ? "" : undefined}
      data-checked={checked ? "" : undefined}
    >
      {checked ? <span data-check="">✓ </span> : null}
      <span className={styles.verb}>{tag.verb}</span>
      {tag.price === undefined ? null : (
        <>
          <span className={styles.separator}> · </span>
          <span>{tag.price}</span>
        </>
      )}
    </span>
  );
}
