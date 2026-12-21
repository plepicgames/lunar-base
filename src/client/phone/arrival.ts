// Rule 6 of the concept (architecture, Phone table, Rest): updates do not move
// the player. When your decision arrives the table shows your Base or opens
// the decision's sheet by itself only at rest; otherwise the prompt pulses.

import { useEffect, useRef, useState } from "react";
import type { GameView } from "../../protocol/messages.ts";
import type { DecisionModel } from "./decision-model.ts";
import { atRest, type Ui, type UiAction } from "./ui.ts";

/** Fingers on the screen and the time of the last touch, for rule 6. */
function useTouches() {
  const fingers = useRef(new Set<number>());
  const last = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    const down = (event: PointerEvent) => {
      // The first finger of a touch: any finger still held is one whose lift was lost.
      if (event.isPrimary) fingers.current.clear();
      fingers.current.add(event.pointerId);
      last.current = Date.now();
    };
    const up = (event: PointerEvent) => {
      fingers.current.delete(event.pointerId);
      last.current = Date.now();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);
  return { fingers, last };
}

/**
 * Rule 6: when your decision arrives, the table shows your Base for a decision
 * that is answered on it or from your hand, or opens the decision's sheet, but
 * only at rest and unless it `waits` for something else that opens. Otherwise it returns the id the
 * prompt pulses for. A Module to steal lies on another Base: the table shows the first that has one.
 */
export function useArrival(
  view: GameView,
  model: DecisionModel,
  ui: Ui,
  waits: boolean,
  dispatch: (action: UiAction) => void,
): string | null {
  const touches = useTouches();
  const [pulse, setPulse] = useState<string | null>(null);
  const now = useRef(ui);
  now.current = ui;
  const id = model.asked?.id ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once for each new decision of yours
  useEffect(() => {
    if (id === null || model.asked === null) {
      setPulse(null);
      return;
    }
    const rest = atRest(
      now.current,
      touches.fingers.current.size,
      Date.now() - touches.last.current,
    );
    if (!rest || waits) {
      setPulse(id);
      return;
    }
    setPulse(null);
    if (model.autoOpen) dispatch({ type: "sheet", sheet: "decision" });
    else if (model.where !== "supply") {
      const seat = model.seats[0] ?? view.you;
      if (seat !== null && now.current.shown !== seat) dispatch({ type: "show", seat });
    }
  }, [id]);
  return pulse;
}
