// A game may go on after its end (architecture, One more turn each). What both tables share of that:
// the name of an end, and where the focus goes when the game goes on.

import { useEffect, useRef } from "react";
import type { GameView } from "../protocol/messages.ts";
import { focusInstead } from "./cards/modal-focus.ts";

/**
 * One end of the game, or null while it runs. A round that fails ends on the turn of the victory
 * before it, for another reason. What is shown, closed or read of a result belongs to one end.
 */
export const endOf = ({ result, turn }: GameView): string | null =>
  result === null ? null : `${String(turn.number)} ${result.reason}`;

/**
 * When the game goes on after its end, the decision takes the focus. The control that had it before
 * may be a card that can be played now, and the next Enter would play it. A dialog that is open
 * keeps the focus until it closes. `drawn` changes when the decision's region is drawn anew.
 */
export function useFocusOnGoingOn(ended: boolean, drawn: string | null = null): void {
  const before = useRef(ended);
  const region = useRef<HTMLElement | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawn` only says when to look again
  useEffect(() => {
    const goesOn = before.current && !ended;
    before.current = ended;
    const lost = region.current?.isConnected === false && document.activeElement === document.body;
    if (ended) focusInstead(null);
    if (!goesOn && !lost) return;
    focusInstead(() => {
      region.current = document.querySelector<HTMLElement>("[data-decision]");
      if (region.current === null) return;
      region.current.tabIndex = -1;
      region.current.focus({ preventScroll: true });
    });
  }, [ended, drawn]);
  useEffect(
    () => () => {
      focusInstead(null);
    },
    [],
  );
}
