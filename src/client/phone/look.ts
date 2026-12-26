// A private look at another player's hand (architecture, Phone table, A seen
// hand): it opens as a sheet of its own once, when it arrives and nothing else
// lies over the table. While it is the last thing that happened, as during the
// choice that follows it, the decision's sheet offers it again.

import { useEffect, useRef } from "react";
import type { LogEvent } from "../table/Log.tsx";
import { isSeenHand } from "../words/log.ts";
import type { GroupCard } from "./ui.ts";

export interface Look {
  readonly seat: number;
  readonly cards: readonly GroupCard[];
}

interface Looking {
  /** The latest hand you looked at, or null. */
  readonly look: Look | null;
  /** Nothing has happened since the look. */
  readonly current: boolean;
  /** The look has not been opened yet. */
  readonly fresh: boolean;
}

/**
 * The latest look among the events you were sent, and `open` called once for each that arrives.
 * Events that are there when the table is first drawn are old: a page loaded again opens nothing.
 */
export function useLook(
  history: readonly LogEvent[],
  /** How many older events were let go. */
  dropped: number,
  covered: boolean,
  open: () => void,
): Looking {
  const at = history.findLastIndex(isSeenHand);
  const seen = at < 0 ? undefined : history[at];
  const old = useRef(dropped + history.length);
  const fresh = at >= 0 && dropped + at >= old.current;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs for new events, and when what lay over the table closes
  useEffect(() => {
    if (fresh && covered) return;
    old.current = dropped + history.length;
    if (fresh) open();
  }, [history, covered]);
  return {
    look:
      seen !== undefined && isSeenHand(seen) ? { seat: seen.opponent, cards: seen.cards } : null,
    current: at >= 0 && at === history.length - 1,
    fresh,
  };
}
