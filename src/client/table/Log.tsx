import { useEffect, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import type { GameState } from "../connection.ts";
import { Card } from "../cards/Card.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { ZoomView } from "../cards/Zoom.tsx";
import { withNames } from "../words/decisions.ts";
import { turnHeading } from "../words/log.ts";
import styles from "./Log.module.css";

interface LogProps {
  readonly lines: readonly string[];
  /** The seat-projected events, in the same order as lines. */
  readonly events: readonly ViewEvent[];
  readonly players?: GameView["players"];
  /** Your seat, or null when you only watch. */
  readonly you?: number | null;
  /** The place in `lines` of the first event after your last choice. */
  readonly sinceChoice?: number | null;
  /** What lies over the table and must be seen: see `useReading`. */
  readonly over?: string | null;
}

export type LogEvent = GameState["events"][number];
type ViewEvent = LogEvent;

interface NamedCard {
  readonly instance: string;
  readonly cardId: string;
}

/** The cards an event names, as far as this seat was told. */
export function cardsOf(event: ViewEvent | undefined): readonly NamedCard[] {
  if (event === undefined) return [];
  if ("card" in event) return [event.card];
  if (event.type === "hand_seen" && "cards" in event) return event.cards;
  if (event.type === "station_flipped") return event.flips.map((flip) => flip.card);
  if (event.type === "influences_revealed") return event.cards;
  return [];
}

/** A sentence cut at the names of `cards`: text, and each name with its card. */
export function splitNames(
  text: string,
  cards: readonly NamedCard[],
): readonly (string | { readonly name: string; readonly card: NamedCard })[] {
  const names = cards
    .map((card) => ({ card, name: cardName(card.cardId) }))
    .sort((a, b) => b.name.length - a.name.length);
  const parts = [];
  let rest = text;
  while (rest.length > 0) {
    const matches = names
      .map(({ card, name }) => ({ card, name, at: rest.indexOf(name) }))
      .filter((match) => match.at >= 0);
    matches.sort((a, b) => a.at - b.at || b.name.length - a.name.length);
    if (matches.length === 0) {
      parts.push(rest);
      break;
    }
    const { card, name, at } = matches[0];
    if (at > 0) parts.push(rest.slice(0, at));
    parts.push({ name, card });
    rest = rest.slice(at + name.length);
  }
  return parts;
}

/** A sentence cut as by `splitNames`, with the stop or comma after a name taken to its card. */
function partsOf(text: string, event: ViewEvent | undefined) {
  const parts = splitNames(text, cardsOf(event));
  const stopAfter = (at: number) => {
    const next = parts.at(at);
    return typeof next === "string" && /^[.,]/.test(next) ? next[0] : "";
  };
  return parts.map((part, at) => {
    if (typeof part !== "string") return { ...part, stop: stopAfter(at + 1) };
    return at > 0 && typeof parts[at - 1] !== "string" ? part.slice(stopAfter(at).length) : part;
  });
}

/**
 * One line: its cards are links and its players have names. The engine's own words are cut at the
 * cards first, so a player named "Depot" is never a link. A link is a box that text wraps around,
 * so the stop after it lies inside it: alone it could fall on the next line.
 */
function Sentence({
  text,
  event,
  players,
  onZoom,
}: {
  readonly text: string;
  readonly event: ViewEvent | undefined;
  readonly players: GameView["players"];
  readonly onZoom: (cardId: string) => void;
}) {
  return (
    <>
      {partsOf(text, event).map((part, key) =>
        typeof part === "string" ? (
          withNames(part, players)
        ) : (
          <button
            className={styles.cardLink}
            type="button"
            key={key}
            aria-label={part.name}
            onClick={() => {
              onZoom(part.card.cardId);
            }}
          >
            <span>{part.name}</span>
            {part.stop}
          </button>
        ),
      )}
    </>
  );
}

const RETURN_TO =
  '[data-focus-self], section[aria-label="Your decision"] button, section[aria-label="Your hand"] button';

/**
 * The card that is open to read, or null, and its setter. When `over` changes, a choice dialog or
 * the result has come over the table: it takes the place of the card, which stays closed after it.
 */
export function useReading(over: string | null) {
  const [reading, setReading] = useState<string | null>(null);
  const [seen, setSeen] = useState(over);
  if (seen !== over) {
    setSeen(over);
    if (over !== null) setReading(null);
  }
  return [reading, setReading] as const;
}

/** For what lies under a dialog: a press beside a button leaves the focus, so Escape is heard. */
export function keepFocus(event: MouseEvent): void {
  if (!(event.target instanceof Element) || event.target.closest("button") === null)
    event.preventDefault();
}

/** Covers the table under a dialog, so that a press beside it answers nothing. */
function Backdrop({ children }: { readonly children: ReactNode }) {
  return (
    <div className={styles.backdrop} onMouseDown={keepFocus}>
      {children}
    </div>
  );
}

/** The Close of a dialog that only shows cards. */
export function CloseButton({ onClose }: { readonly onClose: () => void }) {
  return (
    <button type="button" className={styles.close} onClick={onClose}>
      Close
    </button>
  );
}

/** Another player's hand, seen through a private look. A modal dialog. */
function HandDialog({
  name,
  cards,
  onClose,
}: {
  readonly name: string;
  readonly cards: readonly { readonly instance: string; readonly cardId: string }[];
  readonly onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useModalFocus(ref, { onEscape: onClose, fallback: RETURN_TO });
  return (
    <Backdrop>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={`${name}'s hand`}
        tabIndex={-1}
        className={styles.dialog}
      >
        <h2>{name}'s hand</h2>
        <div className={styles.cards}>
          {cards.map((card) => (
            <Card key={card.instance} cardId={card.cardId} width={110} />
          ))}
        </div>
        <CloseButton onClose={onClose} />
      </div>
    </Backdrop>
  );
}

/**
 * A card in the zoom view with a Close button: one named in a log line, or a
 * Station's other side. A modal dialog.
 */
export function ZoomDialog({
  cardId,
  onClose,
}: {
  readonly cardId: string;
  readonly onClose: () => void;
}) {
  return (
    <Backdrop>
      <ZoomView cardId={cardId} focusOnOpen modal returnTo={RETURN_TO} onEscape={onClose}>
        <CloseButton onClose={onClose} />
      </ZoomView>
    </Backdrop>
  );
}

/** The visible, seat-projected event history. */
export function Log({
  lines,
  events,
  players = [],
  you = null,
  sinceChoice = null,
  over = null,
}: LogProps) {
  const region = useRef<HTMLElement>(null);
  const pinned = useRef(true);
  const seenCount = useRef(events.length);
  const [look, setLook] = useState<
    | (Extract<ViewEvent, { type: "hand_seen" }> & {
        readonly cards: readonly { readonly instance: string; readonly cardId: string }[];
      })
    | null
  >(null);
  const [zoom, setZoom] = useReading(over);

  // biome-ignore lint/correctness/useExhaustiveDependencies: each new line scrolls a pinned log to the bottom
  useEffect(() => {
    if (pinned.current && region.current) region.current.scrollTop = region.current.scrollHeight;
  }, [lines.length]);

  useEffect(() => {
    for (const event of events.slice(seenCount.current)) {
      if (event.type === "hand_seen" && "cards" in event) setLook(event);
    }
    seenCount.current = events.length;
  }, [events]);

  const name =
    look === null
      ? ""
      : (players.find((player) => player.seat === look.opponent)?.name ??
        `Player ${String(look.opponent + 1)}`);
  return (
    <>
      <section
        ref={region}
        aria-label="Log"
        aria-live="polite"
        className={styles.log}
        onScroll={(event) => {
          const node = event.currentTarget;
          pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight <= 24;
        }}
      >
        <h3 className={styles.heading}>Log</h3>
        <ul className={styles.list}>
          {lines.map((line, index) => {
            const event = index < events.length ? events[index] : undefined;
            return (
              <li key={index}>
                {you !== null && index === sinceChoice && (
                  <div className={styles.since}>Since your last choice</div>
                )}
                {event?.type === "turn_started" ? (
                  <h4 className={styles.turn} data-turn={event.turn}>
                    {turnHeading(event, players, you)}
                  </h4>
                ) : (
                  <Sentence text={line} event={event} players={players} onZoom={setZoom} />
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {look === null ? null : (
        <HandDialog
          name={name}
          cards={look.cards}
          onClose={() => {
            setLook(null);
          }}
        />
      )}
      {zoom === null ? null : (
        <ZoomDialog
          cardId={zoom}
          onClose={() => {
            setZoom(null);
          }}
        />
      )}
    </>
  );
}
