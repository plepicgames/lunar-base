import { useId, useRef, useState } from "react";
import { useModalFocus } from "../cards/modal-focus.ts";
import { LEAVE_WARNING, type Leaving } from "../sending.ts";
import styles from "./Leave.module.css";

interface LeaveDialogProps {
  readonly leaving: Leaving;
  readonly onClose: () => void;
}

function LeaveDialog({ leaving, onClose }: LeaveDialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Stay is first in the document: it gets the focus, so Enter does not leave.
  useModalFocus(ref, { onEscape: onClose });
  return (
    <div className={styles.backdrop}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={styles.dialog}
      >
        <h2 id={titleId}>Leave game?</h2>
        <p>{LEAVE_WARNING}</p>
        <div className={styles.actions}>
          <button type="button" onClick={onClose}>
            Stay
          </button>
          <button
            type="button"
            disabled={leaving.disabled}
            onClick={() => {
              if (leaving.leave()) onClose();
            }}
          >
            Leave game
          </button>
        </div>
      </div>
    </div>
  );
}

interface LeaveProps {
  readonly leaving: Leaving;
  /** The picture table: a wide window has the button in the footer band, off the table. */
  readonly below: boolean;
}

/** The way out of a running game for a seated player: a button and one confirmation. */
export function Leave({ leaving, below }: LeaveProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`${styles.leaveButton} ${below ? styles.below : ""}`}
        disabled={leaving.disabled}
        onClick={() => {
          setOpen(true);
        }}
      >
        Leave game
      </button>
      {open && (
        <LeaveDialog
          leaving={leaving}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
