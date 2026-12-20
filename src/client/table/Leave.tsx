import { useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useModalFocus } from "../cards/modal-focus.ts";
import dialogs from "../styles/dialog.module.css";
import styles from "./Leave.module.css";

interface LeaveDialogProps {
  readonly onStay: () => void;
  readonly onLeave: () => void;
}

function LeaveDialog({ onStay, onLeave }: LeaveDialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Stay is first in the document: it gets the focus, so Enter does not leave.
  useModalFocus(ref, { onEscape: onStay });
  return (
    <div className={`${dialogs.backdrop} ${styles.backdrop}`}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${dialogs.dialog} ${styles.dialog}`}
      >
        <h2 id={titleId}>Leave game?</h2>
        <p className={dialogs.scroll}>
          You cannot come back to this game. If other people are still playing, a non-human player
          takes your seat and plays it to the end.
        </p>
        <div className={styles.actions}>
          <button type="button" onClick={onStay}>
            Stay
          </button>
          <button type="button" onClick={onLeave}>
            Leave game
          </button>
        </div>
      </div>
    </div>
  );
}

interface LeaveOptions {
  /** Called after the player confirmed: once, unless the connection dropped since. */
  readonly onLeave: () => void;
  /** The connection is down, so a `game.leave` sent on it may be lost. */
  readonly interrupted: boolean;
}

interface Leave {
  /** Opens the confirmation. */
  readonly ask: () => void;
  /** The table stays until lobby.state answers; a second game.leave would be refused. */
  readonly sent: boolean;
  /** The confirmation while it is open. */
  readonly dialog: ReactNode;
}

/** The way out of a running game for a seated player: one confirmation. */
export function useLeave({ onLeave, interrupted }: LeaveOptions): Leave {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  if (sent && interrupted) setSent(false);
  return {
    ask: () => {
      setOpen(true);
    },
    sent,
    dialog: open && (
      <LeaveDialog
        onStay={() => {
          setOpen(false);
        }}
        onLeave={() => {
          setOpen(false);
          setSent(true);
          onLeave();
        }}
      />
    ),
  };
}
