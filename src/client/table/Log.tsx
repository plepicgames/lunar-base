import { useEffect, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import type { GameView } from "../../protocol/messages.ts";
import type { GameState } from "../connection.ts";
import { Card } from "../cards/Card.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { readAlone, useReading } from "../cards/reading.ts";
import { RETURN_TO, ZoomView } from "../cards/Zoom.tsx";
import {
  cardsOf,
  isSeenHand,
  sentenceParts,
  SINCE_CHOICE,
  turnHeading,
  type SeenHand,
} from "../words/log.ts";
import { useLogPlace } from "./log-place.ts";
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
  /** How many older lines were let go. */
  readonly dropped?: number;
}

export type LogEvent = GameState["events"][number];
type ViewEvent = LogEvent;

/** A sentence cut as by `sentenceParts`, with the stop or comma after a name taken to its card. */
function partsOf(text: string, event: ViewEvent | undefined, players: GameView["players"]) {
  const parts = sentenceParts(text, cardsOf(event), players);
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
 * One line: its cards are links and its players have names. A link is a box that text wraps
 * around, so the stop after it lies inside it: alone it could fall on the next line.
 */
function Sentence({
  text,
  event,
  players,
  onRead,
}: {
  readonly text: string;
  readonly event: ViewEvent | undefined;
  readonly players: GameView["players"];
  readonly onRead: ReturnType<typeof useCardReader>["read"];
}) {
  return (
    <>
      {partsOf(text, event, players).map((part, key) =>
        typeof part === "string" ? (
          part
        ) : (
          <button
            className={styles.cardLink}
            type="button"
            key={key}
            aria-label={part.name}
            onClick={onRead(part.card.cardId)}
          >
            <span>{part.name}</span>
            {part.stop}
          </button>
        ),
      )}
    </>
  );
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
 * A card to read in the zoom view with a Close button, a modal dialog: `read` is for the press of the
 * button that opens it, `reader` is what to draw.
 */
export function useCardReader() {
  const [cardId, setCardId] = useReading<string>();
  const close = () => {
    setCardId(null);
  };
  return {
    read: (id: string) => (event: MouseEvent<HTMLButtonElement>) => {
      // Safari gives a pressed button no focus, and the dialog returns it here.
      event.currentTarget.focus();
      readAlone(setCardId, id);
    },
    close,
    reader: cardId !== null && (
      <Backdrop>
        <ZoomView cardId={cardId} onEscape={close}>
          <CloseButton onClose={close} />
        </ZoomView>
      </Backdrop>
    ),
  };
}

/** The visible, seat-projected event history. */
export function Log(props: LogProps) {
  const { lines, events, players = [], you = null, sinceChoice = null, dropped = 0 } = props;
  const region = useRef<HTMLElement>(null);
  const { onScroll, away, toEnd } = useLogPlace(region, dropped + lines.length);
  const seenCount = useRef(dropped + events.length);
  const [look, setLook] = useState<SeenHand | null>(null);
  const { read, reader } = useCardReader();

  useEffect(() => {
    for (const event of events.slice(Math.max(0, seenCount.current - dropped))) {
      if (isSeenHand(event)) setLook(event);
    }
    seenCount.current = dropped + events.length;
  }, [events, dropped]);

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
        onScroll={onScroll}
      >
        <h3 className={styles.heading}>Log</h3>
        <ul className={styles.list}>
          {lines.map((line, index) => {
            const event = index < events.length ? events[index] : undefined;
            const turn = event?.type === "turn_started" ? event : null;
            const heading = turn === null ? null : turnHeading(turn, players, you);
            return (
              <li key={dropped + index}>
                {you !== null && index === sinceChoice && (
                  <div className={styles.since}>{SINCE_CHOICE}</div>
                )}
                {heading !== null ? (
                  <h4 className={styles.turn} data-turn={turn?.turn}>
                    {heading}
                  </h4>
                ) : (
                  <Sentence text={line} event={event} players={players} onRead={read} />
                )}
              </li>
            );
          })}
        </ul>
        {away && (
          <div className={styles.newest} aria-live="off">
            <button type="button" onClick={toEnd}>
              Newest <span aria-hidden="true">↓</span>
            </button>
          </div>
        )}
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
      {reader}
    </>
  );
}
