// The only control on the phone table that sends a choice (concept, rules 1
// to 5). It is bound to one option of one decision. For 400 ms (700 in a sheet
// or the reader) after it is drawn, after it starts sending another option, or
// after it was disabled (as while the connection is down, or after a choice the
// server refused), it is muted and drops presses. What counts as a press is
// `usePress`.

import { useContext } from "react";
import type { ReactNode } from "react";
import { ArmContext, CommitContext } from "./commit.ts";
import type { Choice } from "./decision-model.ts";
import { usePress } from "./press.ts";

interface CommitButtonProps {
  readonly choice: Choice;
  readonly className?: string;
  /** Called after the choice was sent: the sheet or the reader it lies in may close. */
  readonly onSent?: () => void;
  readonly children: ReactNode;
}

export function CommitButton({ choice, className, onSent, children }: CommitButtonProps) {
  const committer = useContext(CommitContext);
  const { decision, option } = choice;
  const press = usePress({
    does: `${decision}:${option}`,
    disabled:
      committer === null ||
      committer.decision !== decision ||
      committer.sent ||
      committer.interrupted,
    wait: useContext(ArmContext),
    onPress: (at) => {
      if (committer?.send(decision, option) !== true) return;
      committer.sentBy.current = at;
      onSent?.();
    },
  });
  return (
    <button type="button" className={className} data-commit="" {...press}>
      {children}
    </button>
  );
}
