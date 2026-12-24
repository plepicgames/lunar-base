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

export interface CardTag {
  readonly verb: keyof typeof VERBS;
  /** Credits the engine asks for. Left out when it names no price: never read as zero. */
  readonly price?: number;
}

/** One line, the price under the verb, or a strip read from top to bottom. */
export type TagShape = "line" | "stack" | "strip";

/** The widest shape whose text fits `room`, the pixels of the card that nothing covers. */
export function tagShape({ verb, price }: CardTag, checked: boolean, room: number): TagShape {
  const word = EDGE + (checked ? CHECK : 0) + VERBS[verb];
  const line = price === undefined ? word : word + SEPARATOR + DIGIT * String(price).length;
  if (line <= room) return "line";
  return word <= room ? "stack" : "strip";
}

interface TagProps {
  readonly tag: CardTag;
  /** The card is picked and stays picked. */
  readonly checked?: boolean;
  /** The width of the card that shows at rest. Left out in the zoom view. */
  readonly room?: number;
}

export function Tag({ tag, checked = false, room }: TagProps) {
  return (
    <span
      aria-hidden="true"
      className={styles.tag}
      data-tag={room === undefined ? "text" : tagShape(tag, checked, room)}
      data-checked={checked ? "" : undefined}
    >
      {checked ? <span>✓ </span> : null}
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
