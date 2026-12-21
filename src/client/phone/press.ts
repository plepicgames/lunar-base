// The guard of a button whose press cannot be taken back (concept, rules 3
// and 4): `CommitButton`, which sends a choice, and `LeaveButton`; and of the
// prompt's way to the Log, which appears where a button that sends was. For a while
// after it is drawn, enabled again, or given something else to do, it is muted
// and drops presses, so a finger already on its way lands on nothing. A press
// counts when the finger came down inside this button's box after it was armed,
// moved less than 10 px and lifted on it; a tap beside it, which the browser
// moves to the nearest button, does not count, nor one on a part of the button
// that a label or a sheet's edge covers. A press is forgotten when the
// button waits again, when its finger lifts outside the box, and when no click
// follows the lift. The click's own pointer id is not compared: a browser may
// give the click another one than its touch had, and every button would be dead
// there. The keyboard presses an armed button.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent, PointerEvent } from "react";
import { CLICK_MS } from "../settling.ts";
import { MOVE_PX } from "./commit.ts";

interface Press {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** The time stamp of the event, by which rule 6 knows this press. */
  readonly at: number;
  /** Whether the finger came down inside the armed button and has not moved too far. */
  readonly ok: boolean;
}

/** Whether the point is on the part of `element` that a person can see: in its box, uncovered. */
function inside(element: Element, x: number, y: number): boolean {
  const box = element.getBoundingClientRect();
  if (x < box.left || x > box.right || y < box.top || y > box.bottom) return false;
  // The test DOM draws nothing, and has no such question.
  if (typeof document.elementFromPoint !== "function") return true;
  return element.contains(document.elementFromPoint(x, y));
}

const far = (from: Press, x: number, y: number) => Math.hypot(x - from.x, y - from.y) >= MOVE_PX;

interface Guard {
  /** What a press does now. When it changes, the button waits again. */
  readonly does: string;
  readonly disabled: boolean;
  /** Milliseconds a new button waits. */
  readonly wait: number;
  /** `at` is the time stamp of the `pointerdown`, or null for the keyboard. */
  readonly onPress: (at: number | null) => void;
}

/** The attributes and handlers of a guarded `<button>`. */
export function usePress({ does, disabled, wait, onPress }: Guard) {
  const armedAt = useRef(Number.POSITIVE_INFINITY);
  const [armed, setArmed] = useState(false);
  const press = useRef<Press | null>(null);
  const lifted = useRef<number | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a button that starts doing something else, or is enabled again, waits again
  useLayoutEffect(() => {
    armedAt.current = Date.now() + wait;
    press.current = null;
    setArmed(false);
    const timer = window.setTimeout(() => {
      setArmed(true);
    }, wait);
    return () => {
      window.clearTimeout(timer);
    };
  }, [does, disabled, wait]);
  useEffect(
    () => () => {
      window.clearTimeout(lifted.current);
    },
    [],
  );
  type Pointer = PointerEvent<HTMLButtonElement>;
  return {
    disabled,
    "data-armed": armed ? "" : undefined,
    onPointerDown: (event: Pointer) => {
      // A browser gives a near miss to the nearest button, but the point stays where it was.
      const { clientX: x, clientY: y } = event;
      const ok = inside(event.currentTarget, x, y) && Date.now() >= armedAt.current;
      window.clearTimeout(lifted.current);
      press.current = { id: event.pointerId, x, y, at: event.timeStamp, ok };
    },
    onPointerMove: (event: Pointer) => {
      const down = press.current;
      if (down?.id === event.pointerId && far(down, event.clientX, event.clientY)) {
        press.current = { ...down, ok: false };
      }
    },
    onPointerUp: (event: Pointer) => {
      if (press.current?.id !== event.pointerId) return;
      if (!inside(event.currentTarget, event.clientX, event.clientY)) press.current = null;
      // The click comes after the lift, for a touch in a task of its own.
      lifted.current = window.setTimeout(() => {
        press.current = null;
      }, CLICK_MS);
    },
    // Held and gone: a mouse lifts elsewhere, unseen. A touch leaves only after its lift.
    onPointerLeave: (event: Pointer) => {
      if (event.buttons !== 0 && press.current?.id === event.pointerId) press.current = null;
    },
    onPointerCancel: (event: Pointer) => {
      if (press.current?.id === event.pointerId) press.current = null;
    },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      const down = press.current;
      press.current = null;
      const keyboard = event.detail === 0 && down === null;
      const ok = keyboard
        ? Date.now() >= armedAt.current
        : down !== null && down.ok && !far(down, event.clientX, event.clientY);
      if (ok) onPress(down?.at ?? null);
    },
  };
}

/**
 * The handlers of a button that waits for nothing but takes no near miss, as one that closes a
 * sheet beside a button that sends: a tap that just misses the other one must not close it.
 */
export function useOwnBox(onPress: () => void) {
  const missed = useRef(false);
  return {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      missed.current = !inside(event.currentTarget, event.clientX, event.clientY);
    },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (event.detail === 0 || !missed.current) onPress();
    },
  };
}
