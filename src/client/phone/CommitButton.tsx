// The only control on the phone table that sends a choice (concept, rules 1
// to 5). It is bound to one option of one decision. For 400 ms (700 in a
// sheet or the reader) after it is
// drawn, after it starts sending another option, or after it was disabled
// (as while the connection is down), it is muted and drops
// presses, so a finger already on its way lands on nothing. A press counts
// when the finger came down inside this button's box after it was armed, moved
// less than 10 px and lifted on it; a tap beside it, which the browser moves
// to the nearest button, does not count. The keyboard presses an armed button.

import { useContext, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArmContext, CommitContext, MOVE_PX } from "./commit.ts";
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
  /** Whether the finger came down inside the armed button and has not moved too far. */
  readonly ok: boolean;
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
  // biome-ignore lint/correctness/useExhaustiveDependencies: a button that starts sending another option, or is enabled again, waits again
  useLayoutEffect(() => {
    armedAt.current = Date.now() + wait;
    setArmed(false);
    const timer = window.setTimeout(() => {
      setArmed(true);
    }, wait);
    return () => {
      window.clearTimeout(timer);
    };
  }, [decision, option, disabled, wait]);
  const press = useRef<Press | null>(null);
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
        const box = event.currentTarget.getBoundingClientRect();
        const inside =
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom;
        const ok = inside && Date.now() >= armedAt.current;
        press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, ok };
      }}
      onPointerMove={(event) => {
        const down = press.current;
        if (down?.id === event.pointerId && far(down, event.clientX, event.clientY)) {
          press.current = { ...down, ok: false };
        }
      }}
      onPointerCancel={() => {
        press.current = null;
      }}
      onClick={(event) => {
        const down = press.current;
        press.current = null;
        const keyboard = event.detail === 0 && down === null;
        const ok = keyboard
          ? Date.now() >= armedAt.current
          : down !== null && down.ok && !far(down, event.clientX, event.clientY);
        if (ok && committer?.send(decision, option) === true) onSent?.();
      }}
    >
      {children}
    </button>
  );
}
