// The buttons that lead out of a game (architecture, Phone table, Leave), and the one that lets it
// go on after its end. The
// guard of `usePress` holds for each, with the wait of a sheet wherever it
// lies, so no double tap leaves. A running game asks once more: "Leave game"
// in the More sheet stands at the foot of the screen, and the dialog that
// confirms it at the top, so the two presses are in two different places.

import { useContext, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useModalFocus } from "../cards/modal-focus.ts";
import { LEAVE_WARNING, type Continuing, type Leaving } from "../sending.ts";
import { ONE_MORE } from "../words/round.ts";
import { ArmContext, COVER_ARM_MS } from "./commit.ts";
import { usePress } from "./press.ts";
import styles from "./More.module.css";

interface LeaveButtonProps {
  readonly className?: string;
  /** What the press does, when that is not to leave. */
  readonly does?: string;
  /** It stands beside the main way on, and is drawn so. */
  readonly quiet?: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly children: ReactNode;
}

export function LeaveButton(props: LeaveButtonProps) {
  const { className, disabled, onPress, does = "leave", quiet, children } = props;
  const wait = Math.max(useContext(ArmContext), COVER_ARM_MS);
  const press = usePress({ does, disabled, wait, onPress });
  return (
    <button type="button" className={className} data-quiet={quiet ? "" : undefined} {...press}>
      {children}
    </button>
  );
}

interface ContinueButtonProps {
  readonly className?: string;
  readonly continuing: Continuing | null;
}

/** "One more turn each", for a player after a victory. */
export function ContinueButton({ className, continuing }: ContinueButtonProps) {
  if (continuing === null) return null;
  return (
    <LeaveButton
      className={className}
      does="continue"
      quiet
      disabled={continuing.disabled}
      onPress={continuing.goOn}
    >
      {ONE_MORE}
    </LeaveButton>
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
