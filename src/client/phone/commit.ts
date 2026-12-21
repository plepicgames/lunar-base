// The one function that sends a choice from the phone table (concept, "A tap
// never sends by accident"). `PhoneTable` makes the committer from its view
// and `onDecide`; only `CommitButton` reads it. A press is dropped unless it
// names your pending decision and one of its options (rule 2), and a decision
// is sent at most once (rule 5): after a press every button is disabled until
// the next decision. While the connection is down every button is disabled and
// a press sends nothing; a lost connection may have lost the choice, so once
// it is back the decision may be sent again. So may one that the server refused.

import { createContext, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { ErrorMessage, GameView } from "../../protocol/messages.ts";
import { yours } from "./decision-model.ts";

/** A button drops presses for this long after it is drawn or starts sending another option. */
export const ARM_MS = 400;
/**
 * In a sheet or the reader it drops them for this long: these come over the control that opened
 * them, so the second tap of an impatient finger lands on what they draw there.
 */
export const COVER_ARM_MS = 700;
/** A finger that moves this far from where it came down is no press. */
export const MOVE_PX = 10;

/** A browser sends the click of a touch this soon after the lift; later it belongs to no press. */
export const CLICK_MS = 500;
/** The wait of the table's own buttons under a sheet or the reader: they wait anew when it closes. */
export const COVERED_MS = 2 ** 31 - 1;

export interface Committer {
  /** The id of your pending decision, or null while nothing is asked of you. */
  readonly decision: string | null;
  /** Whether a choice of that decision has been sent. */
  readonly sent: boolean;
  /** The connection is down: nothing can be sent. */
  readonly interrupted: boolean;
  /**
   * Sends `option` of `decision` when the rules allow it; says whether it sent. `press` is the time
   * stamp of the `pointerdown` that pressed the button, or null for the keyboard.
   */
  readonly send: (decision: string, option: string, press: number | null) => boolean;
  /** The `press` of the last choice sent: while no finger came down since, the table is at rest. */
  readonly sentBy: RefObject<number | null>;
}

/** How long the buttons drawn here wait. A sheet and the reader set `COVER_ARM_MS`. */
export const ArmContext = createContext(ARM_MS);

export const CommitContext = createContext<Committer | null>(null);

export function useCommitter(
  view: GameView,
  onDecide: (decision: string, option: string) => void,
  interrupted: boolean,
  /** The server's latest refusal, a new object each time, or null. */
  refusal: ErrorMessage | null = null,
): Committer {
  const asked = yours(view);
  const sentIds = useRef(new Set<string>());
  const sentBy = useRef<number | null>(null);
  const [, redraw] = useState(0);
  // Both edges: a choice pressed just before the drop may be lost, so it may be sent again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the connection drops or returns
  useEffect(() => {
    sentIds.current.clear();
    redraw((count) => count + 1);
  }, [interrupted]);
  const decision = asked?.id ?? null;
  // The refused choice was the pending one's: the buttons wait anew, then take a press. The server
  // still thinks for a player who came back, as one case. A stale one was of a decision now gone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once for each refusal
  useEffect(() => {
    if (refusal === null || refusal.code === "stale_decision" || decision === null) return;
    if (sentIds.current.delete(decision)) redraw((count) => count + 1);
  }, [refusal]);
  return {
    decision,
    sent: decision !== null && sentIds.current.has(decision),
    interrupted,
    sentBy,
    send: (id, option, press) => {
      if (interrupted) return false;
      if (asked === null || asked.id !== id || sentIds.current.has(id)) return false;
      if (!asked.options.some((candidate) => candidate.id === option)) return false;
      sentIds.current.add(id);
      sentBy.current = press;
      onDecide(id, option);
      redraw((count) => count + 1);
      return true;
    },
  };
}
