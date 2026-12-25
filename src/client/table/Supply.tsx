// Supply with the Deck and the Discard pile (architecture, Screens). From 1024 px wide it is a
// column beside the Base, two or three cards wide, with room for nine cards; more scroll inside it,
// and a line at the edge says how many are out of view. In a narrower window it is a strip above
// the Base.

import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { Card, DECK_BACK, cardLabel } from "../cards/Card.tsx";
import { ZoomCard } from "../cards/Zoom.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { supplyInfluenceText } from "../cards.ts";
import type { CardOption } from "./card-options.ts";
import { CloseButton, ZoomDialog, keepFocus, useReading } from "./Log.tsx";
import styles from "./Supply.module.css";

interface SupplySize {
  /** The width of a card. */
  readonly card: number;
  /** How many cards lie side by side in the column, or null for the strip. */
  readonly columns: 2 | 3 | null;
}

/**
 * The first window that matches decides. Two cards wide leaves a narrow window's width to the Base,
 * and five rows of them need its height. The cards grow where three rows, the piles and the rules
 * of two Influences still fit.
 */
const SIZES: readonly (readonly [query: string, size: SupplySize])[] = [
  ["(max-width: 63.99rem)", { card: 44, columns: null }],
  ["(max-width: 79.99rem) and (min-height: 700px)", { card: 44, columns: 2 }],
  ["(min-width: 2240px) and (min-height: 1250px)", { card: 112, columns: 3 }],
  ["(min-width: 1760px) and (min-height: 1000px)", { card: 86, columns: 3 }],
  ["(min-width: 1440px) and (min-height: 851px)", { card: 66, columns: 3 }],
];
/** The cards above the piles in a column: a deal for six players. The rest go on below. */
const FIRST = 9;
const COLUMN: SupplySize = { card: 44, columns: 3 };
const STRIP: SupplySize = { card: 44, columns: null };

function subscribeWindow(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const lists = SIZES.map(([query]) => window.matchMedia(query));
  for (const list of lists) list.addEventListener("change", onChange);
  return () => {
    for (const list of lists) list.removeEventListener("change", onChange);
  };
}

function supplySize(): SupplySize {
  if (typeof window.matchMedia !== "function") return STRIP;
  return SIZES.find(([query]) => window.matchMedia(query).matches)?.[1] ?? COLUMN;
}

function DiscardDialog({
  cards,
  onClose,
}: {
  readonly cards: GameView["discard"];
  readonly onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const title = useId();
  useModalFocus(ref);
  return (
    <div className={styles.discardBackdrop} onMouseDown={keepFocus}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        className={styles.discardDialog}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <h2 id={title}>Discard pile</h2>
        <CloseButton onClose={onClose} />
        <div className={styles.discardCards}>
          {cards.map((card) => (
            <ZoomCard key={card.instance} cardId={card.cardId} width={90} />
          ))}
        </div>
      </div>
    </div>
  );
}

function PublicDiscard({
  cards,
  width,
}: {
  readonly cards: GameView["discard"];
  readonly width: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ZoomCard
        cardId={cards.at(-1)?.cardId ?? DECK_BACK}
        width={width}
        pressLabel="View Discard pile"
        onPress={() => {
          setOpen(true);
        }}
      />
      {open && (
        <DiscardDialog
          cards={cards}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

/** "Deck 35"; in two columns the number stands apart, beside the picture. */
function PileCount({
  name,
  count,
  apart,
}: {
  readonly name: string;
  readonly count: number;
  readonly apart: boolean;
}) {
  if (!apart) return <span>{`${name} ${String(count)}`}</span>;
  return (
    <>
      <span className={styles.pileName}>{name}</span>{" "}
      <span className={styles.pileCount}>{count}</span>
    </>
  );
}

/** What lies out of view past one edge of the column. */
interface Hidden {
  readonly cards: number;
  /** One of the cards answers your decision. */
  readonly offered: boolean;
  /** Influences whose rules are out of view. */
  readonly rules: number;
  readonly piles: boolean;
}
const NOTHING: Hidden = { cards: 0, offered: false, rules: 0, piles: false };

/** The words of the sign: the cards first, for they may answer a decision. */
function hiddenWords({ cards, rules, piles }: Hidden): string | null {
  if (cards > 0) return `${String(cards)} more`;
  if (piles) return "Deck, Discard";
  if (rules > 0) return rules === 1 ? "1 rule" : `${String(rules)} rules`;
  return null;
}

/** The height of the line that says so, which covers what lies under it. */
const SIGN = 20;

function hiddenIn(scroller: HTMLElement): { above: Hidden; below: Hidden } {
  const { top, bottom } = scroller.getBoundingClientRect();
  const { scrollTop, clientHeight, scrollHeight } = scroller;
  const count = (isHidden: (box: DOMRect) => boolean): Hidden => {
    const found = [...scroller.querySelectorAll("[data-supply]")].filter((element) =>
      isHidden(element.getBoundingClientRect()),
    );
    const of = (part: string) =>
      found.filter((element) => element.getAttribute("data-supply") === part);
    const cards = of("card");
    return {
      cards: cards.length,
      offered: cards.some((card) => card.querySelector("[data-decision-option]") !== null),
      rules: of("rules").length,
      piles: of("piles").length > 0,
    };
  };
  return {
    above: scrollTop <= 1 ? NOTHING : count((box) => box.top < top + SIGN),
    below:
      scrollTop + clientHeight >= scrollHeight - 1
        ? NOTHING
        : count((box) => box.bottom > bottom - SIGN),
  };
}

function MoreSign({
  hidden,
  edge,
  onPress,
}: {
  readonly hidden: Hidden;
  readonly edge: "above" | "below";
  readonly onPress: () => void;
}) {
  const what = hiddenWords(hidden);
  if (what === null) return null;
  return (
    // Not in the tab order: the keyboard reaches the cards themselves, which come into view.
    <button
      type="button"
      tabIndex={-1}
      className={styles.more}
      data-edge={edge}
      data-offered={hidden.offered ? "" : undefined}
      aria-label={`${what} ${edge} in Supply`}
      onClick={onPress}
    >
      {what} <span aria-hidden="true">{edge === "below" ? "↓" : "↑"}</span>
    </button>
  );
}

interface SupplyProps {
  readonly view: GameView;
  /** The cards that answer your decision. */
  readonly options: ReadonlyMap<string, CardOption>;
  readonly onPick: (card: string) => void;
  /** What lies over the table or asks you something new: see `useReading`. */
  readonly over: string | null;
}

export function Supply({ view, options, onPick, over }: SupplyProps) {
  const { card: width, columns } = useSyncExternalStore(subscribeWindow, supplySize, () => STRIP);
  // In two columns the piles share the place of one card.
  const pile = columns === 2 ? 24 : Math.min(56, Math.round(width * 0.7));
  const scroller = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState({ above: NOTHING, below: NOTHING });
  const [reading, setReading] = useReading(over);

  const look = () => {
    const element = scroller.current;
    if (element === null) return;
    const next = columns === null ? { above: NOTHING, below: NOTHING } : hiddenIn(element);
    setHidden((last) => (JSON.stringify(last) === JSON.stringify(next) ? last : next));
  };
  // Every render can change the cards, and which of them answer.
  useLayoutEffect(look);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `look` differs only by the columns
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(look);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [columns]);
  const page = (direction: 1 | -1) => () => {
    const element = scroller.current;
    element?.scrollBy({ top: direction * (element.clientHeight - 2 * SIGN) });
  };

  const cards = view.supply.map((card) => {
    const option = options.get(card.instance);
    const text = supplyInfluenceText(card.cardId);
    return (
      <div key={card.instance} className={styles.card} data-supply="card" data-tags="low">
        <ZoomCard
          cardId={card.cardId}
          instance={card.instance}
          width={width}
          actionLabel={option?.label}
          actionTag={option?.tag}
          onPress={
            option === undefined
              ? undefined
              : () => {
                  onPick(card.instance);
                }
          }
        />
        {columns !== null || text === null ? null : <p className={styles.effect}>{text}</p>}
      </div>
    );
  });
  const piles = (
    <div className={styles.piles} data-supply="piles" key="piles">
      <span data-pile="deck" aria-label={`Deck ${String(view.deck)} cards`}>
        <ZoomCard cardId={view.deckTop?.cardId ?? DECK_BACK} width={pile} />
        <PileCount name="Deck" count={view.deck} apart={columns === 2} />
      </span>
      <span data-pile="discard" aria-label={`Discard ${String(view.discardCount)} cards`}>
        {view.discard.length > 0 ? (
          <PublicDiscard cards={view.discard} width={pile} />
        ) : (
          <Card cardId={DECK_BACK} width={pile} />
        )}
        <PileCount name="Discard" count={view.discardCount} apart={columns === 2} />
      </span>
    </div>
  );
  const rules = view.supply.flatMap(({ instance, cardId }) => {
    const text = supplyInfluenceText(cardId);
    return text === null ? [] : [{ instance, cardId, text }];
  });
  return (
    <section
      aria-label="Supply"
      className={styles.supply}
      data-columns={columns ?? undefined}
      style={{ "--supply-card": `${String(width)}px` } as CSSProperties}
    >
      {columns === null ? null : <h3 className={styles.heading}>Supply</h3>}
      <div ref={scroller} className={styles.scroller} onScroll={look}>
        <div className={styles.cards}>
          {/* One list, so that a card keeps its focus when it moves up past the piles. */}
          {cards.toSpliced(columns === null ? cards.length : FIRST, 0, piles)}
        </div>
        {columns === null || rules.length === 0 ? null : (
          <ul className={styles.rules}>
            {rules.map(({ instance, cardId, text }) => (
              <li key={instance} data-supply="rules">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={`Read ${cardLabel(cardId)}: ${text}`}
                  onClick={(event) => {
                    // Safari gives a pressed button no focus, and the dialog returns it here.
                    event.currentTarget.focus();
                    setReading(cardId);
                  }}
                >
                  <strong>{cardLabel(cardId)}</strong> {text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <MoreSign hidden={hidden.above} edge="above" onPress={page(-1)} />
      <MoreSign hidden={hidden.below} edge="below" onPress={page(1)} />
      {reading !== null && (
        <ZoomDialog
          cardId={reading}
          onClose={() => {
            setReading(null);
          }}
        />
      )}
    </section>
  );
}
