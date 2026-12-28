// The reader (architecture, Phone table): one card at reading size on a dark
// screen. It opens on a card of a group, and a swipe, on the browser's own
// scroll snapping, goes to the next card of that group. It holds the card by
// instance: when an update takes the card out of its group, the reader keeps
// it, says where it went, and never puts another card in its place. While a
// finger is on the cards, and until their scroll settles, the list stays as it
// was when the finger came down; an update meanwhile is drawn after. Close is
// at the top and at the bottom left, always in the same place. When the card
// answers your decision, the buttons that send it stand at the right of the
// bottom Close, named by the engine's label; a card that left has none.

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent, TouchEvent } from "react";
import { createPortal } from "react-dom";
import source from "../../../docs/design/cards.json" with { type: "json" };
import type { GameView } from "../../protocol/messages.ts";
import { DECK_BACK } from "../cards/Card.tsx";
import { useModalFocus } from "../cards/modal-focus.ts";
import { cardName, cardTexts } from "../cards.ts";
import { NamedText } from "../table/NamedText.tsx";
import { stationBack } from "../words/stations.ts";
import { ArmContext, COVER_ARM_MS } from "./commit.ts";
import { CommitButton } from "./CommitButton.tsx";
import type { Choice } from "./decision-model.ts";
import { Held } from "../moments/Held.tsx";
import { PhoneCard } from "./PhoneCard.tsx";
import { useOnSide } from "./shell.ts";
import {
  groupCards,
  groupLabel,
  groupText,
  whereIs,
  type Group,
  type GroupCard,
  type Reading,
} from "./ui.ts";
import styles from "./Reader.module.css";

const TYPES: ReadonlyMap<string, string> = new Map(
  source.cards.map((card): [string, string] => [
    card.id,
    card.type.charAt(0).toUpperCase() + card.type.slice(1),
  ]),
);

/** With no `scrollend`, a scroll is settled after this long without a scroll event. */
const SCROLL_END_MS = 150;

/** Slides further than this from the card in view are drawn empty, so 40 cards load 5 images. */
const NEAR = 2;

interface ReaderProps {
  readonly view: GameView;
  readonly reading: Reading;
  /** Another card of the same group came into view. */
  readonly onRead: (instance: string) => void;
  readonly onClose: () => void;
  /** The choices that send a card of the group, none when it answers nothing. */
  readonly choices?: (instance: string) => readonly Choice[];
  /** A choice was sent from the reader. */
  readonly onSent?: () => void;
  /** Buttons for a card of the group that change the table and send nothing. */
  readonly steps?: (instance: string) => readonly ReaderStep[];
}

/** A button of the reader that sends nothing, such as "Build this Module". */
export interface ReaderStep {
  readonly label: string;
  readonly onPress: () => void;
}

const NONE: readonly Choice[] = [];
const NO_STEPS: readonly ReaderStep[] = [];

/** Where a card lies, as the end of a sentence. */
function placeOf(view: GameView, group: Group): string {
  switch (group.kind) {
    case "hand":
      return "your hand";
    case "supply":
      return "the Supply";
    case "discard":
      return "the Discard";
    case "base":
    case "seen":
    case "named":
      return groupLabel(view, group).replace(/^Your/, "your");
  }
}

/** The other side of a Station that this view may know, or null. */
function otherSide(view: GameView, group: Group, instance: string): string | null {
  if (group.kind !== "base") return null;
  const station = view.players[group.seat]?.base.station;
  if (station?.instance !== instance) return null;
  return stationBack(station);
}

export function Reader({
  view,
  reading,
  onRead,
  onClose,
  choices = () => NONE,
  onSent,
  steps = () => NO_STEPS,
}: ReaderProps) {
  const { group, instance } = reading;
  const root = useRef<HTMLDivElement>(null);
  const slides = useRef<HTMLUListElement>(null);
  const titleId = useId();
  useModalFocus(root, {
    onEscape: onClose,
    fallback: '[data-layout="phone"] [role="tab"][aria-selected="true"]',
  });
  const [text, setText] = useState(false);
  const onSide = useOnSide();
  const [flipped, setFlipped] = useState<string | null>(null);

  // Every card the group has shown, so a card that leaves is still drawn as itself.
  const seen = useRef(new Map<string, string>());
  const live = groupCards(view, group);
  for (const card of live) seen.current.set(card.instance, card.cardId);
  // The list as it was when a finger came down on the cards, held until the scroll settles.
  const [held, setHeld] = useState<readonly GroupCard[] | null>(null);
  const cards = held ?? live;
  const found = cards.findIndex((card) => card.instance === instance);
  const gone = found < 0;
  const list = gone ? [{ instance, cardId: seen.current.get(instance) ?? DECK_BACK }] : cards;
  const index = gone ? 0 : found;
  const current = list[index];
  const other = otherSide(view, group, current.instance);
  const faceOf = (card: { instance: string; cardId: string }) => {
    const back = otherSide(view, group, card.instance);
    return flipped === card.instance && back !== null ? back : card.cardId;
  };
  const face = faceOf(current);
  // A card that left its group answers nothing here, whatever the view says of it.
  const sends = gone ? NONE : choices(current.instance);
  const moves = gone ? NO_STEPS : steps(current.instance);

  let line: string;
  if (gone) {
    const now = whereIs(view, instance);
    line =
      now === null
        ? `This card has left ${placeOf(view, group)}`
        : `This card is now in ${placeOf(view, now)}`;
  } else if (list.length > 1) {
    line = `${String(index + 1)} of ${String(list.length)} · swipe for the next card`;
  } else line = "The only card here";

  // Keep the card in view under the scroll position when its place in the list changes,
  // unless the scroll put it there.
  const indexNow = useRef(index);
  indexNow.current = index;
  useLayoutEffect(() => {
    const row = slides.current;
    if (row === null || row.clientWidth === 0) return;
    if (Math.round(row.scrollLeft / row.clientWidth) !== index) {
      row.scrollLeft = index * row.clientWidth;
    }
  }, [index]);

  const touching = useRef(false);
  const settle = useRef<number | undefined>(undefined);
  const hold = () => {
    touching.current = true;
    window.clearTimeout(settle.current);
    setHeld((before) => before ?? live);
  };
  const release = () => {
    window.clearTimeout(settle.current);
    settle.current = undefined;
    if (!touching.current) setHeld(null);
  };
  const settleLater = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(release, SCROLL_END_MS);
  };
  const lift = () => {
    touching.current = false;
    settleLater();
  };
  /** The first of two fingers to lift leaves the list to the other. */
  const liftTouch = (event: TouchEvent) => {
    if (event.touches.length === 0) lift();
  };
  /** A mouse button may be let go anywhere on the screen. */
  const holdMouse = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    hold();
    window.addEventListener("pointerup", lift, { once: true });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: added once; `release` reads only refs and the state setter
  useEffect(() => {
    const row = slides.current;
    row?.addEventListener("scrollend", release);
    return () => {
      row?.removeEventListener("scrollend", release);
      window.clearTimeout(settle.current);
    };
  }, []);
  useLayoutEffect(() => {
    const realign = () => {
      const row = slides.current;
      if (row !== null) row.scrollLeft = indexNow.current * row.clientWidth;
    };
    window.addEventListener("resize", realign);
    return () => {
      window.removeEventListener("resize", realign);
    };
  }, []);

  const step = (by: 1 | -1) => {
    const next = list[index + by];
    if (!gone && next !== undefined) onRead(next.instance);
  };

  const type = TYPES.get(face) ?? "Card";
  return createPortal(
    <ArmContext value={COVER_ARM_MS}>
      <div
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.reader}
        data-text={text ? "" : undefined}
        onContextMenu={(event) => {
          event.preventDefault();
        }}
        onKeyDown={(event) => {
          const by = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : null;
          if (by === null) return;
          // The cards would also scroll by themselves while they have the focus.
          event.preventDefault();
          step(by);
        }}
      >
        <header className={styles.head}>
          <div className={styles.titles}>
            <h2 id={titleId}>{cardName(face)}</h2>
            <p>
              {group.kind === "named" ? (
                `${group.from} · ${type}`
              ) : (
                <NamedText
                  row
                  text={`${groupText(view, group)} · ${type}`}
                  players={view.players}
                />
              )}
            </p>
          </div>
          {/* On its side the text stands beside the card. Not only hidden: the focus goes in here. */}
          {!onSide && (
            <button
              type="button"
              className={styles.textButton}
              aria-pressed={text}
              onClick={() => {
                setText(!text);
              }}
            >
              Text
            </button>
          )}
          <button type="button" className={styles.round} aria-label="Close" onClick={onClose}>
            <span aria-hidden="true">✕</span>
          </button>
        </header>
        <ul
          ref={slides}
          className={styles.slides}
          aria-label={groupLabel(view, group)}
          // It scrolls, so the keyboard must reach it; one card alone does not.
          tabIndex={list.length > 1 ? 0 : -1}
          onTouchStart={hold}
          onTouchEnd={liftTouch}
          onTouchCancel={liftTouch}
          onPointerDown={holdMouse}
          onScroll={(event) => {
            const row = event.currentTarget;
            if (held !== null && !touching.current) settleLater();
            if (row.clientWidth === 0) return;
            const at = list[Math.round(row.scrollLeft / row.clientWidth)];
            if (!gone && at !== undefined && at.instance !== instance) onRead(at.instance);
          }}
        >
          {list.map((card, at) => {
            const near = Math.abs(at - index) <= NEAR;
            const cardFace = faceOf(card);
            return (
              <li
                key={card.instance}
                className={styles.slide}
                aria-current={at === index ? "true" : undefined}
              >
                {near && (
                  <>
                    <figure className={styles.figure}>
                      <Held shown={at === index}>
                        <PhoneCard cardId={cardFace} large />
                      </Held>
                    </figure>
                    <article className={styles.article}>
                      <h3>{cardName(cardFace)}</h3>
                      <p className={styles.type}>{TYPES.get(cardFace) ?? "Card"}</p>
                      {cardTexts(cardFace).map((paragraph) => (
                        <p key={paragraph}>{paragraph}</p>
                      ))}
                    </article>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <p className={styles.count} data-note={gone ? "" : undefined} aria-live="polite">
          {line}
        </p>
        <footer className={styles.foot}>
          <div className={styles.side}>
            {other !== null && (
              <button
                type="button"
                className={styles.other}
                aria-pressed={flipped === current.instance}
                onClick={() => {
                  setFlipped(flipped === current.instance ? null : current.instance);
                }}
              >
                Other side
              </button>
            )}
            <button type="button" className={styles.close} onClick={onClose}>
              Close
            </button>
          </div>
          <div className={styles.slot}>
            {moves.map(({ label, onPress }) => (
              <button key={label} type="button" className={styles.step} onClick={onPress}>
                {label}
              </button>
            ))}
            {sends.map((choice) => (
              <CommitButton
                key={`${choice.decision}:${choice.option}`}
                className={styles.send}
                choice={choice}
                onSent={onSent}
              >
                {choice.label}
              </CommitButton>
            ))}
          </div>
        </footer>
      </div>
    </ArmContext>,
    document.body,
  );
}
