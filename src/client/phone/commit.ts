// The one function that sends a choice from the phone table (concept, "A tap
// never sends by accident"). `PhoneTable` makes the committer from its view
// and `onDecide`; only `CommitButton` reads it. A press is dropped unless it
// names your pending decision and one of its options (rule 2), and a decision
// is sent at most once (rule 5): after a press every button is disabled until
// the next decision. A lost connection may have lost the choice, so it lets
// the decision be sent again.

import { createContext, useEffect, useRef, useState } from "react";
import type { GameView } from "../../protocol/messages.ts";
import { yours } from "./decision-model.ts";

/** A button drops presses for this long after it is drawn or starts sending another option. */
export const ARM_MS = 400;
/** A finger that moves this far from where it came down is no press. */
export const MOVE_PX = 10;

export interface Committer {
  /** The id of your pending decision, or null while nothing is asked of you. */
  readonly decision: string | null;
  /** Whether a choice of that decision has been sent. */
  readonly sent: boolean;
  /** Sends `option` of `decision` when the rules allow it; says whether it sent. */
  readonly send: (decision: string, option: string) => boolean;
}

export const CommitContext = createContext<Committer | null>(null);

export function useCommitter(
  view: GameView,
  onDecide: (decision: string, option: string) => void,
  interrupted: boolean,
): Committer {
  const asked = yours(view);
  const sentIds = useRef(new Set<string>());
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!interrupted) return;
    sentIds.current.clear();
    redraw((count) => count + 1);
  }, [interrupted]);
  const decision = asked?.id ?? null;
  return {
    decision,
    sent: decision !== null && sentIds.current.has(decision),
    send: (id, option) => {
      if (asked === null || asked.id !== id || sentIds.current.has(id)) return false;
      if (!asked.options.some((candidate) => candidate.id === option)) return false;
      sentIds.current.add(id);
      onDecide(id, option);
      redraw((count) => count + 1);
      return true;
    },
  };
}
