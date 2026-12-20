import { useEffect, useRef, useState } from "react";
import type { HTMLAttributes, ReactNode } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";
import type { GameState } from "../connection.ts";
import { ZoomCard } from "../cards/Zoom.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { useZoomView, type ZoomAction } from "../cards/ZoomHost.tsx";
import dialogs from "../styles/dialog.module.css";
import styles from "./Log.module.css";

interface LogProps {
  /** What makes the element around the log the panel of a tab. The dialogs stay outside it. */
  readonly panel?: HTMLAttributes<HTMLDivElement>;
  /** What the panel has above the log. */
  readonly children?: ReactNode;
  readonly lines: readonly string[];
  /** The seat-projected events, in the same order as lines. */
  readonly events: readonly ViewEvent[];
  readonly players?: GameView["players"];
}

export type LogEvent = GameState["events"][number];
type ViewEvent = LogEvent;

function cardIds(event: ViewEvent | undefined): readonly string[] {
  if (event === undefined) return [];
  if ("card" in event) return [event.card.cardId];
  if (event.type === "hand_seen" && "cards" in event) return event.cards.map((card) => card.cardId);
  if (event.type === "station_flipped") return event.flips.map((flip) => flip.card.cardId);
  if (event.type === "influences_revealed") return event.cards.map((card) => card.cardId);
  return [];
}

function Sentence({
  text,
  event,
  onZoom,
}: {
  readonly text: string;
  readonly event: ViewEvent | undefined;
  readonly onZoom: (cardId: string) => void;
}) {
  const cards = cardIds(event);
  const names = cards
    .map((id) => ({ id, name: cardName(id) }))
    .sort((a, b) => b.name.length - a.name.length);
  if (cards.length === 0) return <>{text}</>;
  const parts = [];
  let rest = text;
  let key = 0;
  while (rest.length > 0) {
    const matches = names
      .map(({ id, name }) => ({ id, name, at: rest.indexOf(name) }))
      .filter((match) => match.at >= 0);
    matches.sort((a, b) => a.at - b.at || b.name.length - a.name.length);
    if (matches.length === 0) {
      parts.push(rest);
      break;
    }
    const match = matches[0];
    if (match.at > 0) parts.push(rest.slice(0, match.at));
    parts.push(
      <button
        className={styles.cardLink}
        type="button"
        key={key++}
        onClick={() => {
          onZoom(match.id);
        }}
      >
        {match.name}
      </button>,
    );
    rest = rest.slice(match.at + match.name.length);
  }
  return <>{parts}</>;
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
  useModalFocus(ref, { onEscape: onClose, fallback: true });
  return (
    <div className={`${dialogs.backdrop} ${styles.backdrop}`}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={`${name}'s hand`}
        tabIndex={-1}
        className={`${dialogs.dialog} ${styles.dialog}`}
      >
        <h2>{name}'s hand</h2>
        <div className={`${dialogs.scroll} ${styles.cards}`}>
          {cards.map((card) => (
            <ZoomCard key={card.instance} cardId={card.cardId} width={110} />
          ))}
        </div>
        <button type="button" autoFocus className={dialogs.close} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

/**
 * Asks the host for a card with a Close button while it is mounted: one named
 * in a log line, one of a Base, or a Station's other side.
 */
export function ZoomDialog({
  cardId,
  action,
  onClose,
}: {
  readonly cardId: string;
  readonly action?: ZoomAction;
  readonly onClose: () => void;
}) {
  useZoomView({ cardId, by: "press", action }, onClose);
  return null;
}

/** The visible, seat-projected event history. */
export function Log({ panel, children, lines, events, players = [] }: LogProps) {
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

  // A log that is not drawn cannot scroll: it catches up when it gets its height.
  useEffect(() => {
    const element = region.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (pinned.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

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
      <div {...panel}>
        {children}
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
                  <Sentence text={line} event={event} onZoom={setZoom} />
                </li>
              );
            })}
          </ul>
        </section>
      </div>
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
