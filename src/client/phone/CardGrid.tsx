// The grid of cards with their names, and what the Supply and Discard sheets
// hold (architecture, Phone table). A tap on a card opens the reader; nothing
// here sends. A card that answers your decision glows and carries "Pick".

import type { GameView } from "../../protocol/messages.ts";
import { DECK_BACK } from "../cards/Card.tsx";
import { cardName } from "../cards.ts";
import { PhoneCard } from "./PhoneCard.tsx";
import { groupCards, type GroupCard } from "./ui.ts";
import styles from "./Sheet.module.css";

interface CardGridProps {
  readonly cards: readonly GroupCard[];
  readonly label: string;
  readonly onRead: (instance: string) => void;
  readonly picks?: ReadonlySet<string>;
}

const NO_PICKS: ReadonlySet<string> = new Set();

/** Four columns on a phone held upright, more on its side, each card with its name under it. */
export function CardGrid({ cards, label, onRead, picks = NO_PICKS }: CardGridProps) {
  return (
    <ul className={styles.grid} aria-label={label}>
      {cards.map((card) => (
        <li key={card.instance} data-pick={picks.has(card.instance) ? "" : undefined}>
          <button
            type="button"
            className={styles.gridCard}
            aria-label={`${cardName(card.cardId)}${picks.has(card.instance) ? ", answers your decision" : ""}`}
            data-instance={card.instance}
            onClick={() => {
              onRead(card.instance);
            }}
          >
            <span className={styles.gridFace}>
              <PhoneCard cardId={card.cardId} />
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
    </ul>
  );
}

const plural = (count: number) => `${String(count)} ${count === 1 ? "card" : "cards"}`;

interface SupplyBodyProps {
  readonly view: GameView;
  readonly onRead: (instance: string) => void;
  /** The cards that answer your decision: you confirm on the card. */
  readonly picks?: ReadonlySet<string>;
}

/** Every card of the Supply. */
export function SupplyBody({ view, onRead, picks = NO_PICKS }: SupplyBodyProps) {
  return (
    <>
      <p className={styles.hint}>
        {picks.size > 0
          ? "Tap a card to read it. You confirm on the card."
          : "Tap a card to read it."}
      </p>
      {view.supply.length === 0 ? (
        <p className={styles.hint}>The Supply is empty.</p>
      ) : (
        <CardGrid
          cards={groupCards(view, { kind: "supply" })}
          label="Supply"
          onRead={onRead}
          picks={picks}
        />
      )}
    </>
  );
}

interface PilesProps {
  readonly view: GameView;
  /** Opens the Discard's sheet in the place of this one. */
  readonly onDiscard: () => void;
}

/** The Deck's count and the Discard's top card: the Supply sheet's foot, which never scrolls. */
export function Piles({ view, onDiscard }: PilesProps) {
  const top = view.discard.at(-1)?.cardId ?? DECK_BACK;
  return (
    <div className={styles.piles}>
      <div className={styles.pile}>
        <span className={styles.pileCard}>
          <PhoneCard cardId={view.deckTop?.cardId ?? DECK_BACK} width={28} />
        </span>
        <span>
          <b>Deck</b>
          <br />
          {plural(view.deck)}
        </span>
      </div>
      <button
        type="button"
        className={styles.pile}
        aria-label={`Discard, ${plural(view.discardCount)}`}
        onClick={onDiscard}
      >
        <span className={styles.pileCard}>
          {view.discardCount > 0 && <PhoneCard cardId={top} width={28} />}
        </span>
        <span>
          <b>Discard</b>
          <br />
          {plural(view.discardCount)} ›
        </span>
      </button>
    </div>
  );
}

interface DiscardBodyProps {
  readonly view: GameView;
  readonly onRead: (instance: string) => void;
}

/** The Discard from its top card down; a face-down Discard shows its back and no list. */
export function DiscardBody({ view, onRead }: DiscardBodyProps) {
  if (view.discardCount === 0) return <p className={styles.hint}>The Discard is empty.</p>;
  if (view.discard.length === 0) {
    return (
      <div className={styles.hidden}>
        <PhoneCard cardId={DECK_BACK} width={72} />
        <p>The Discard lies face down: {plural(view.discardCount)}. No one may look through it.</p>
      </div>
    );
  }
  return (
    <>
      <p className={styles.hint}>The top card first. Tap a card to read it.</p>
      <CardGrid cards={groupCards(view, { kind: "discard" })} label="Discard" onRead={onRead} />
    </>
  );
}
