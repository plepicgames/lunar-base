// The buttons that lead out of a game (architecture, Phone table, Leave). The
// guard of `usePress` holds for each, with the wait of a sheet wherever it
// lies, so no double tap leaves. A running game asks once more: "Leave game"
// in the More sheet stands at the foot of the screen, and the dialog that
// confirms it at the top, so the two presses are in two different places.

import { useContext, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useModalFocus } from "../cards/modal-focus.ts";
import { LEAVE_WARNING, type Leaving } from "../sending.ts";
import { ArmContext, COVER_ARM_MS } from "./commit.ts";
import { usePress } from "./press.ts";
import styles from "./More.module.css";

interface LeaveButtonProps {
  readonly className?: string;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly children: ReactNode;
}

export function LeaveButton({ className, disabled, onPress, children }: LeaveButtonProps) {
  const wait = Math.max(useContext(ArmContext), COVER_ARM_MS);
  const press = usePress({ does: "leave", disabled, wait, onPress });
  return (
    <button type="button" className={className} {...press}>
      {children}
    </button>
  );
}

interface LeaveDialogProps {
  readonly leaving: Leaving;
  readonly onClose: () => void;
}

export function LeaveDialog({ leaving, onClose }: LeaveDialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  // Stay is first in the document: it gets the focus, so Enter does not leave.
  useModalFocus(ref, { onEscape: onClose });
  return createPortal(
    <div className={styles.confirmLayer}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Leave game?"
        className={styles.confirm}
      >
        <h2>Leave game?</h2>
        <p>{LEAVE_WARNING}</p>
        <div className={styles.confirmButtons}>
          <button type="button" className={styles.way} onClick={onClose}>
            Stay
          </button>
          <LeaveButton
            className={`${styles.way} ${styles.leave}`}
            disabled={leaving.disabled}
            onPress={() => {
              if (leaving.leave()) onClose();
            }}
          >
            Leave game
          </LeaveButton>
        </div>
      </div>
    </div>,
    document.body,
  );
}
