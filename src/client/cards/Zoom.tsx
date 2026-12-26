// The zoom view: hover for half a second, a long press, or the space bar on a
// focused card opens the w591 image with the card's name and rules text as
// real text beside it. Escape or moving away closes it (architecture,
// Behaviour).

import { useEffect, useId, useRef } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { assetUrl } from "../base.ts";
import { cardTexts } from "../cards.ts";
import { Card, DECK_BACK, cardLabel } from "./Card.tsx";
import type { CardProps } from "./Card.tsx";
import { nameShowing } from "../words/names.ts";
import { Tag, tagText } from "./Tag.tsx";
import type { CardTag } from "./Tag.tsx";
import { COLUMN, useSize } from "../table/sizing.ts";
import { useModalFocus } from "./modal-focus.ts";
import { useReading } from "./reading.ts";
import { holdHover, pointerIsStill } from "./still-pointer.ts";
import styles from "./Zoom.module.css";

const DELAY_MS = 500;

interface ZoomViewProps {
  readonly cardId: string;
  /** What a press on the card does and pays: the view can cover the card's own tag. */
  readonly tag?: CardTag;
  /** The card is picked and stays picked. */
  readonly checked?: boolean;
  readonly onEscape: () => void;
  readonly focusOnOpen: boolean;
  /** Set when the view is a modal dialog of its own: focus is kept in it. */
  readonly modal?: boolean;
  /** A selector for where the focus goes on close when its origin is gone. */
  readonly returnTo?: string;
  /** Controls inside the dialog, after the card's text. */
  readonly children?: ReactNode;
}

export function ZoomView({
  cardId,
  tag,
  checked,
  onEscape,
  focusOnOpen,
  modal = false,
  returnTo,
  children,
}: ZoomViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  useModalFocus(ref, { enabled: modal, fallback: returnTo });
  const titleId = useId();
  const name = cardLabel(cardId);
  useEffect(() => {
    if (!focusOnOpen || ref.current === null) return;
    ref.current.focus();
    // A small window may have scrolled to the Close button, which had the focus first.
    ref.current.scrollTop = 0;
  }, [focusOnOpen]);
  // In a small window the text can be longer than the view. The pointer stays on the card, so the
  // wheel there scrolls the view; with Ctrl it is the zoom of the browser.
  useEffect(() => {
    if (modal) return;
    const onWheel = (event: WheelEvent) => {
      const view = ref.current;
      if (view === null || event.ctrlKey || view.scrollHeight <= view.clientHeight) return;
      event.preventDefault();
      view.scrollTop += event.deltaY;
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("wheel", onWheel);
    };
  }, [modal]);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal={modal ? true : undefined}
      aria-labelledby={titleId}
      tabIndex={-1}
      className={styles.zoom}
      onKeyDown={(event) => {
        if (event.key === "Escape") onEscape();
      }}
    >
      <img className={styles.image} src={assetUrl(`cards/w591/${cardId}.webp`)} alt="" />
      <div className={styles.text}>
        <div className={styles.title}>
          <h2 id={titleId} className={styles.name}>
            {name}
          </h2>
          {tag === undefined ? null : <Tag tag={tag} checked={checked} />}
        </div>
        {cardId === DECK_BACK
          ? null
          : cardTexts(cardId).map((text) => (
              <p key={text} className={styles.rules}>
                {text}
              </p>
            ))}
        {children}
      </div>
    </div>
  );
}

export interface ZoomCardProps extends CardProps {
  /** Called when the card is pressed; the zoom view does not use it. */
  readonly onPress?: () => void;
  /**
   * Set when pressing the card answers a decision: the card glows and this names the button, after
   * the words of the tag where it lacks them.
   */
  readonly actionLabel?: string;
  /** What that press does and pays, drawn on the card. */
  readonly actionTag?: CardTag;
  /** In a hand, the width that no neighbour covers at rest: the tag hangs over the top edge. */
  readonly room?: number;
  /** Names a press that does not answer a game decision. */
  readonly pressLabel?: string;
  /** Set when pressing the card picks it and it stays picked: true for the picked card. */
  readonly pressed?: boolean;
  /** The instance id; the card's motion finds its button by it. */
  readonly instance?: string;
}

/**
 * A card that opens its zoom view; the card is one button named by the card. In the column of a small
 * window a press on a card that does nothing else opens the view to stay, with a Close button.
 */
export function ZoomCard({
  onPress,
  actionLabel,
  actionTag,
  room,
  pressLabel,
  pressed,
  instance,
  ...card
}: ZoomCardProps) {
  const [open, setOpen] = useReading<"hover" | "keyboard">();
  const small = useSize(COLUMN, false, false);
  const trigger = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  /** The pointer lies on the card, but has not moved there: see `holdHover`. */
  const still = useRef(false);

  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  };
  const later = () => {
    cancel();
    timer.current = window.setTimeout(() => {
      setOpen("hover");
    }, DELAY_MS);
  };
  const close = () => {
    cancel();
    still.current = false;
    setOpen(null);
  };
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );

  // Escape also closes it when focus is on the card and not in the dialog.
  useEffect(() => {
    if (open === null) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(null);
      trigger.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  const read = () => {
    cancel();
    setOpen("keyboard");
  };
  /** The view that stays, closed by the pointer: what then lies under that opens nothing. */
  const closeReader = () => {
    holdHover();
    close();
  };
  const stays = small && open === "keyboard";
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== " ") return;
    event.preventDefault();
    read();
  };
  const onPointerEnter = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    if (pointerIsStill()) still.current = true;
    else later();
  };
  const onPointerMove = () => {
    if (!still.current || pointerIsStill()) return;
    still.current = false;
    later();
  };
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "touch") later();
  };

  const tag = actionLabel === undefined ? undefined : actionTag;
  const named =
    actionLabel === undefined || tag === undefined
      ? actionLabel
      : nameShowing(tagText(tag), actionLabel);
  return (
    <span className={styles.anchor}>
      <button
        ref={trigger}
        type="button"
        className={actionLabel === undefined ? styles.trigger : `${styles.trigger} ${styles.glow}`}
        aria-haspopup="dialog"
        data-zoom-card=""
        data-card={instance}
        aria-label={pressLabel ?? named}
        aria-pressed={pressed}
        data-decision-option={actionLabel === undefined ? undefined : ""}
        onClick={onPress ?? (small ? read : undefined)}
        onKeyDown={onKeyDown}
        onPointerEnter={onPointerEnter}
        onPointerMove={onPointerMove}
        onPointerLeave={stays ? undefined : close}
        onPointerDown={onPointerDown}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onBlur={() => {
          if (open !== "keyboard") close();
        }}
      >
        <Card {...card} />
        {tag === undefined ? null : (
          <Tag tag={tag} checked={pressed} room={room ?? card.width} hangs={room !== undefined} />
        )}
      </button>
      {/* It covers the table: a press beside the view closes it and answers nothing. */}
      {stays && <span className={styles.cover} onClick={closeReader} />}
      {open === null ? null : (
        <ZoomView
          cardId={card.cardId}
          tag={tag}
          checked={pressed}
          focusOnOpen={open === "keyboard"}
          modal={open === "keyboard"}
          onEscape={() => {
            close();
            trigger.current?.focus();
          }}
        >
          {stays && (
            <button type="button" className={styles.close} onClick={closeReader}>
              Close
            </button>
          )}
        </ZoomView>
      )}
    </span>
  );
}
