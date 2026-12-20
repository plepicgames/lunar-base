// What opens a card's zoom view: hover for half a second, a long press, or the
// space bar on the focused card. Escape or moving away closes it (architecture,
// Behaviour). The view itself is the host's.

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { Card } from "./Card.tsx";
import type { CardProps } from "./Card.tsx";
import { useZoomView } from "./ZoomHost.tsx";
import type { OpenedBy } from "./ZoomHost.tsx";
import styles from "./Zoom.module.css";

const DELAY_MS = 500;

export interface ZoomCardProps extends CardProps {
  /** Called when the card is pressed; the zoom view does not use it. */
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
    setOpen(null);
  };
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );

  useZoomView({ cardId: card.cardId, by: open, origin: trigger }, close);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== " ") return;
    event.preventDefault();
    cancel();
    setOpen("keyboard");
  };
  const onPointerEnter = (event: PointerEvent) => {
    if (event.pointerType === "mouse" || event.pointerType === "pen") later();
  };
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "touch") later();
  };

  return (
    <span className={styles.anchor}>
      <button
        ref={trigger}
        type="button"
        className={actionLabel === undefined ? styles.trigger : `${styles.trigger} ${styles.glow}`}
        aria-haspopup="dialog"
        data-zoom-card=""
        data-card={instance}
        aria-label={pressLabel ?? actionLabel}
        aria-pressed={pressed}
        data-decision-option={actionLabel === undefined ? undefined : ""}
        onClick={onPress}
        onKeyDown={onKeyDown}
        onPointerEnter={onPointerEnter}
        onPointerLeave={close}
        onPointerDown={onPointerDown}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onBlur={() => {
          if (open !== "keyboard") close();
        }}
      >
        <Card {...card} />
      </button>
    </span>
  );
}
