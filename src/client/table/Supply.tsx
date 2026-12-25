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
  if (!apart) return <span className={styles.caption}>{`${name} ${String(count)}`}</span>;
  return (
    <>
      <span className={`${styles.caption} ${styles.pileName}`}>{name}</span>{" "}
      <span className={`${styles.caption} ${styles.pileCount}`}>{count}</span>
    </>
  );
}

type Verb = CardOption["tag"]["verb"];

/** What lies out of view past one edge of the column. */
interface Hidden {
  readonly cards: number;
  /** What a press on one of those cards does, when one answers your decision. */
  readonly verb: Verb | null;
  /** Influences whose rules are out of view. */
  readonly rules: number;
}
interface Seen {
  readonly above: Hidden;
  readonly below: Hidden;
  /** The height at the foot of the scrolling part where the piles lie over it. */
  readonly covered: number;
}
const NOTHING: Hidden = { cards: 0, verb: null, rules: 0 };
const ALL: Seen = { above: NOTHING, below: NOTHING, covered: 0 };

/** The words of the sign: the cards first, for they may answer a decision. */
function hiddenWords({ cards, verb, rules }: Hidden): string | null {
  if (cards > 0) return `${String(cards)} more${verb === null ? "" : ` · ${verb}`}`;
  if (rules > 0) return rules === 1 ? "1 rule" : `${String(rules)} rules`;
  return null;
}

/** The height of the line that says so, which covers what lies under it. */
const SIGN = 20;

/**
 * What the column shows of its cards and rules, all of which lie in `content`. Rules of which only a
 * part would show are marked `data-cut` and not drawn.
 */
function seenIn(
  scroller: HTMLElement,
  content: HTMLElement,
  piles: HTMLElement,
  verbOf: (card: string) => Verb | null,
): Seen {
  const view = scroller.getBoundingClientRect();
  const over = piles.getBoundingClientRect();
  const { scrollTop, clientHeight, scrollHeight } = scroller;
  const fits = content.offsetHeight <= clientHeight + 1;
  const atTop = scrollTop <= 1;
  const atEnd = scrollTop + clientHeight >= scrollHeight - 1;
  const parts = [...content.querySelectorAll("[data-supply]")].map((element) => {
    const { top, bottom, right } = element.getBoundingClientRect();
    const above = !fits && !atTop && top < view.top + SIGN;
    const underPiles =
      over.top < view.bottom && right > over.left && bottom > over.top && top < over.bottom;
    const below = !fits && !above && (underPiles || (!atEnd && bottom > view.bottom - SIGN));
    return { element, above, below };
  });
  const count = (edge: "above" | "below"): Hidden => {
    const found = parts.filter((part) => part[edge]).map(({ element }) => element);
    const cards = found.filter((element) => element.getAttribute("data-supply") === "card");
    const verbs = cards.map((card) =>
      verbOf(card.querySelector("[data-card]")?.getAttribute("data-card") ?? ""),
    );
    return {
      cards: cards.length,
      verb: verbs.find((verb) => verb !== null) ?? null,
      rules: found.length - cards.length,
    };
  };
  for (const { element, above, below } of parts)
    element.toggleAttribute(
      "data-cut",
      element.getAttribute("data-supply") === "rules" && (above || below),
    );
  return {
    above: count("above"),
    below: count("below"),
    covered: fits ? 0 : Math.max(0, Math.ceil(view.bottom - over.top)),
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
      data-offered={hidden.verb === null ? undefined : ""}
      aria-label={`${what}${hidden.verb === null ? "" : ","} ${edge} in Supply`}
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
  const content = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(ALL);
  const [reading, setReading] = useReading(over);

  const look = () => {
    if (scroller.current === null || content.current === null || foot.current === null) return;
    const next =
      columns === null
        ? ALL
        : seenIn(
            scroller.current,
            content.current,
            foot.current,
            (card) => options.get(card)?.tag.verb ?? null,
          );
    setSeen((last) => (JSON.stringify(last) === JSON.stringify(next) ? last : next));
  };
  const latest = useRef(look);
  // Every render can change the cards, and which of them answer.
  useLayoutEffect(() => {
    latest.current = look;
    look();
  });
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      latest.current();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  const page = (direction: 1 | -1) => () => {
    const element = scroller.current;
    element?.scrollBy({ top: direction * (element.clientHeight - seen.covered - 2 * SIGN) });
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
    <div
      ref={foot}
      className={styles.piles}
      data-supply="piles"
      data-over={seen.covered > 0 ? "" : undefined}
    >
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
      style={
        {
          "--supply-card": `${String(width)}px`,
          "--covered": `${String(seen.covered)}px`,
        } as CSSProperties
      }
    >
      {columns === null ? null : <h3 className={styles.heading}>Supply</h3>}
      <div className={styles.window}>
        <div
          ref={scroller}
          className={styles.scroller}
          data-clips={columns === null ? undefined : ""}
          onScroll={look}
        >
          <div ref={content} className={styles.content}>
            <div className={styles.cards}>{cards}</div>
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
        </div>
        <MoreSign hidden={seen.above} edge="above" onPress={page(-1)} />
        <MoreSign hidden={seen.below} edge="below" onPress={page(1)} />
      </div>
      {piles}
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
