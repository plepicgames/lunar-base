// The only control on the phone table that sends a choice (concept, rules 1
// to 5). It is bound to one option of one decision. For 400 ms (700 in a
// sheet or the reader) after it is
// drawn, after it starts sending another option, or after it was disabled
// (as while the connection is down), it is muted and drops
// presses, so a finger already on its way lands on nothing. A press counts
// when the finger came down inside this button's box after it was armed, moved
// less than 10 px and lifted on it; a tap beside it, which the browser moves
// to the nearest button, does not count. A press is forgotten when the button
// waits again, when its finger lifts outside the box, and when no click follows
// the lift. The click's own pointer id is not compared: a browser may give the
// click another one than its touch had, and every button would be dead there.
// The keyboard presses an armed button.

import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArmContext, CLICK_MS, CommitContext, MOVE_PX } from "./commit.ts";
import type { Choice } from "./decision-model.ts";

interface CommitButtonProps {
  readonly choice: Choice;
  readonly className?: string;
  /** Called after the choice was sent: the sheet or the reader it lies in may close. */
  readonly onSent?: () => void;
  readonly children: ReactNode;
}

interface Press {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** The time stamp of the event, by which rule 6 knows this press. */
  readonly at: number;
  /** Whether the finger came down inside the armed button and has not moved too far. */
  readonly ok: boolean;
}

function inside(element: Element, x: number, y: number): boolean {
  const box = element.getBoundingClientRect();
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

export function CommitButton({ choice, className, onSent, children }: CommitButtonProps) {
  const committer = useContext(CommitContext);
  const wait = useContext(ArmContext);
  const { decision, option } = choice;
  const disabled =
    committer === null ||
    committer.decision !== decision ||
    committer.sent ||
    committer.interrupted;
  const armedAt = useRef(Number.POSITIVE_INFINITY);
  const [armed, setArmed] = useState(false);
  const press = useRef<Press | null>(null);
  const lifted = useRef<number | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a button that starts sending another option, or is enabled again, waits again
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
  }, [decision, option, disabled, wait]);
  useEffect(
    () => () => {
      window.clearTimeout(lifted.current);
    },
    [],
  );
  const far = (from: Press, x: number, y: number) => Math.hypot(x - from.x, y - from.y) >= MOVE_PX;

  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      data-armed={armed ? "" : undefined}
      data-commit=""
      onPointerDown={(event) => {
        // A browser gives a near miss to the nearest button, but the point stays where it was.
        const { clientX: x, clientY: y } = event;
        const ok = inside(event.currentTarget, x, y) && Date.now() >= armedAt.current;
        window.clearTimeout(lifted.current);
        press.current = { id: event.pointerId, x, y, at: event.timeStamp, ok };
      }}
      onPointerMove={(event) => {
        const down = press.current;
        if (down?.id === event.pointerId && far(down, event.clientX, event.clientY)) {
          press.current = { ...down, ok: false };
        }
      }}
      onPointerUp={(event) => {
        if (press.current?.id !== event.pointerId) return;
        if (!inside(event.currentTarget, event.clientX, event.clientY)) press.current = null;
        // The click comes after the lift, for a touch in a task of its own.
        lifted.current = window.setTimeout(() => {
          press.current = null;
        }, CLICK_MS);
      }}
      // Held and gone: a mouse lifts elsewhere, unseen. A touch leaves only after its lift.
      onPointerLeave={(event) => {
        if (event.buttons !== 0 && press.current?.id === event.pointerId) press.current = null;
      }}
      onPointerCancel={(event) => {
        if (press.current?.id === event.pointerId) press.current = null;
      }}
      onClick={(event) => {
        const down = press.current;
        press.current = null;
        const keyboard = event.detail === 0 && down === null;
        const ok = keyboard
          ? Date.now() >= armedAt.current
          : down !== null && down.ok && !far(down, event.clientX, event.clientY);
        if (ok && committer?.send(decision, option, down?.at ?? null) === true) onSent?.();
      }}
    >
      {children}
    </button>
  );
}
