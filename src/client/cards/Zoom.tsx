// What opens a card's zoom view (architecture, The zoom view). A mouse acts: it
// hovers to read and clicks to press the card. A touch examines: it opens the
// view, and a button there presses the card. The view itself is the host's.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { Card, cardLabel } from "./Card.tsx";
import type { CardProps } from "./Card.tsx";
import { useCancelOnLock, useZoomView } from "./ZoomHost.tsx";
import type { OpenedBy } from "./ZoomHost.tsx";
import { isTouch } from "./touch.ts";
import styles from "./Zoom.module.css";

/** How long a touch is held, or a mouse rests, before the card opens. */
export const HOLD_MS = 500;

export interface ZoomCardProps extends CardProps {
  /** Called when the card is pressed: by a click, or by the button of the view a touch opens. */
  readonly onPress?: () => void;
  /** Set when pressing the card answers a decision: the card glows and this names the button. */
  readonly actionLabel?: string;
  /** Names a press that does not answer a game decision. */
  readonly pressLabel?: string;
  /** Set when pressing the card picks it and it stays picked: true for the picked card. */
  readonly pressed?: boolean;
  /** The instance id; the card's motion finds its button by it. */
  readonly instance?: string;
}

/**
 * The end of a held touch can still be a click, and the view that the hold
 * opened now lies under the finger. Only a new press may act there. A click
 * without a `detail` is the keyboard's.
 */
export function dropClickOfThisTouch() {
  const drop = (event: MouseEvent) => {
    if (event.detail > 0) event.stopPropagation();
  };
  window.addEventListener("click", drop, true);
  window.addEventListener(
    "pointerdown",
    () => {
      window.removeEventListener("click", drop, true);
    },
    { capture: true, once: true },
  );
}

function placeOf({ clientX, clientY }: PointerEvent): string {
  return `${String(clientX)} ${String(clientY)}`;
}

/** A card that opens its zoom view; the card is one button named by the card. */
export function ZoomCard({
  onPress,
  actionLabel,
  pressLabel,
  pressed,
  instance,
  ...card
}: ZoomCardProps) {
  const [open, setOpen] = useState<OpenedBy | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  // Whether a finger made the latest press on this card.
  const touched = useRef(false);
  // Where the layer of a modal view took a resting mouse from the card.
  const takenAt = useRef<string | null>(null);

  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  };
  const later = (show: () => void) => {
    cancel();
    timer.current = window.setTimeout(show, HOLD_MS);
  };
  const examine = () => {
    cancel();
    // Safari does not focus a button on a tap, and the focus returns to what had it.
    trigger.current?.focus();
    setOpen("press");
  };
  const close = () => {
    cancel();
    setOpen(null);
  };
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a touch held on the card that was here before does not open the next one
  useLayoutEffect(
    () => () => {
      if (touched.current) window.clearTimeout(timer.current);
    },
    [card.cardId],
  );
  useCancelOnLock(() => {
    if (timer.current !== undefined && touched.current) dropClickOfThisTouch();
    cancel();
  });

  const label = pressLabel ?? actionLabel;
  const action =
    onPress === undefined ? undefined : { label: label ?? cardLabel(card.cardId), onPress };
  useZoomView({ cardId: card.cardId, by: open, origin: trigger, action }, close);

  const onKeyDown = (event: KeyboardEvent) => {
    touched.current = false;
    if (event.key !== " ") return;
    event.preventDefault();
    cancel();
    setOpen("keyboard");
  };
  const onPointerEnter = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    const givenBack = takenAt.current === placeOf(event);
    takenAt.current = null;
    // The view closed and the mouse has not moved: that asks for nothing.
    if (givenBack) return;
    later(() => {
      setOpen((by) => by ?? "hover");
    });
  };
  const onPointerDown = (event: PointerEvent) => {
    touched.current = event.pointerType === "touch";
    if (!touched.current) return;
    later(() => {
      dropClickOfThisTouch();
      examine();
    });
  };
  const onPointerLeave = (event: PointerEvent) => {
    cancel();
    if (event.pointerType === "touch") return;
    if (open === "hover") setOpen(null);
    else if (open !== null) takenAt.current = placeOf(event);
  };

  return (
    <span className={styles.anchor}>
      <button
        ref={trigger}
        type="button"
        className={actionLabel === undefined ? styles.trigger : `${styles.trigger} ${styles.glow}`}
        aria-haspopup="dialog"
        data-zoom-card={card.cardId}
        data-card={instance}
        aria-label={label}
        aria-pressed={pressed}
        data-decision-option={actionLabel === undefined ? undefined : ""}
        onClick={(event) => {
          if (isTouch(event.nativeEvent)) examine();
          else onPress?.();
        }}
        onContextMenu={(event) => {
          if (touched.current) event.preventDefault();
        }}
        onKeyDown={onKeyDown}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onPointerDown={onPointerDown}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onBlur={() => {
          if (open === null || open === "hover") close();
        }}
      >
        <Card {...card} />
      </button>
    </span>
  );
}
