// Which press on the Base is a tap, a held touch, a drag or a pinch
// (architecture, Reading and pressing a card).

import { useEffect, useRef } from "react";
import type { MouseEvent, PointerEvent } from "react";
import { HOLD_MS, dropClickOfThisTouch } from "../cards/Zoom.tsx";
import { useCancelOnLock } from "../cards/ZoomHost.tsx";
import { isDrag, type Point } from "./gestures.ts";

/** What a press on the stage can be on, as selectors: a card of the Base, a button. */
export const CARD = "[data-card]";
export const BUTTON = "button";

interface GestureHandlers {
  /** The pointers on the Base moved, from these points to those. */
  readonly onMove: (before: readonly Point[], after: readonly Point[]) => void;
  /** A press that is no drag: a tap, a click, or a finger held on a card. */
  readonly onRead: (pressed: Element) => void;
}

/**
 * The pointer handlers of the Base's viewport. A press is a tap until it moves
 * 8 px or a second finger joins it. A mouse on a button of the stage only
 * presses that button; a finger there can also drag, because on a phone the
 * places of a Build leave little else to touch.
 */
export function useGestures({ onMove, onRead }: GestureHandlers) {
  const pointers = useRef(new Map<number, Point>());
  const press = useRef<{ from: Point; on: Element; touch: boolean; moved: boolean } | null>(null);
  const hold = useRef<number | undefined>(undefined);
  const stopHold = () => {
    window.clearTimeout(hold.current);
    hold.current = undefined;
  };
  useEffect(
    () => () => {
      window.clearTimeout(hold.current);
    },
    [],
  );
  useCancelOnLock(() => {
    if (hold.current !== undefined) dropClickOfThisTouch();
    stopHold();
  });

  const pointOf = ({ clientX, clientY, currentTarget }: PointerEvent): Point => {
    const box = currentTarget.getBoundingClientRect();
    return {
      x: clientX - box.left - box.width / 2,
      y: clientY - box.top - box.height / 2,
    };
  };
  const end = (event: PointerEvent) => {
    stopHold();
    pointers.current.delete(event.pointerId);
  };

  return {
    /** Whether the latest press was a finger's. */
    byTouch: () => press.current?.touch === true,
    handlers: {
      onPointerDown: (event: PointerEvent) => {
        stopHold();
        const on = event.target as Element;
        const touch = event.pointerType === "touch";
        const from = pointOf(event);
        // The first finger of a touch: one whose lift was lost is not there any more.
        if (event.isPrimary) pointers.current.clear();
        if (pointers.current.size === 0) press.current = { from, on, touch, moved: false };
        else if (press.current !== null) press.current.moved = true;
        // A finger is captured by the browser; a mouse on a button is the button's.
        if (!touch && on.closest(BUTTON) !== null) return;
        if (!touch) event.currentTarget.setPointerCapture(event.pointerId);
        pointers.current.set(event.pointerId, from);
        if (!touch || pointers.current.size > 1 || on.closest(CARD) === null) return;
        hold.current = window.setTimeout(() => {
          stopHold();
          pointers.current.clear();
          dropClickOfThisTouch();
          onRead(on);
        }, HOLD_MS);
      },
      onPointerMove: (event: PointerEvent) => {
        if (press.current === null || !pointers.current.has(event.pointerId)) return;
        const point = pointOf(event);
        if (!press.current.moved && !isDrag(press.current.from, point)) return;
        press.current.moved = true;
        stopHold();
        const before = [...pointers.current.values()];
        pointers.current.set(event.pointerId, point);
        onMove(before, [...pointers.current.values()]);
      },
      onPointerUp: end,
      onPointerCancel: end,
      /** A drag can end in a click, on whatever it began. The keyboard's click has no `detail`. */
      onClickCapture: (event: MouseEvent) => {
        if (press.current?.moved === true && event.detail > 0) event.stopPropagation();
      },
      onClick: (event: MouseEvent) => {
        const on = event.target as Element;
        if (on.closest(BUTTON) !== null) return;
        // The click of a captured mouse names the viewport and not the card.
        onRead(on.closest(CARD) ?? press.current?.on ?? on);
      },
      onContextMenu: (event: MouseEvent) => {
        if (press.current?.touch === true) event.preventDefault();
      },
      onKeyDownCapture: () => {
        press.current = null;
      },
    },
  };
}
