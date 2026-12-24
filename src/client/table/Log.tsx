import { useEffect, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import type { GameState } from "../connection.ts";
import { Card } from "../cards/Card.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { ZoomView } from "../cards/Zoom.tsx";
import { withNames } from "../words/decisions.ts";
import styles from "./Log.module.css";

interface LogProps {
  readonly lines: readonly string[];
  /** The seat-projected events, in the same order as lines. */
  readonly events: readonly ViewEvent[];
  readonly players?: GameView["players"];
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

/**
 * One line: its cards are links and its players have names. The engine's own words are cut at the
 * cards first, so a player named "Depot" is never a link.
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
      {splitNames(text, cardsOf(event)).map((part, key) =>
        typeof part === "string" ? (
          withNames(part, players)
        ) : (
          <button
            className={styles.cardLink}
            type="button"
            key={key}
            onClick={() => {
              onZoom(part.card.cardId);
            }}
          >
            {part.name}
          </button>
        ),
      )}
    </>
  );
}

const RETURN_TO =
  'section[aria-label="Your decision"] button, section[aria-label="Your hand"] button';

/** Covers the table under a dialog, so that a press beside it answers nothing. */
function Backdrop({ children }: { readonly children: ReactNode }) {
  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event: MouseEvent) => {
        // A press beside the controls leaves the focus in the dialog, where Escape is heard.
        if (!(event.target instanceof HTMLButtonElement)) event.preventDefault();
      }}
    >
      {children}
    </div>
  );
}

/** The Close of a dialog that only shows cards. */
function CloseButton({ onClose }: { readonly onClose: () => void }) {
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
export function Log({ lines, events, players = [] }: LogProps) {
  const region = useRef<HTMLElement>(null);
  const pinned = useRef(true);
  const seenCount = useRef(events.length);
  const [look, setLook] = useState<
    | (Extract<ViewEvent, { type: "hand_seen" }> & {
        readonly cards: readonly { readonly instance: string; readonly cardId: string }[];
      })
    | null
  >(null);
  const [zoom, setZoom] = useState<string | null>(null);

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
                {event?.type === "turn_started" && (
                  <div className={styles.turn}>Turn {event.turn}</div>
                )}
                <Sentence text={line} event={event} players={players} onZoom={setZoom} />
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
