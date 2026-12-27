// Rule 6 of the concept (architecture, Phone table, Rest): updates do not move
// the player. When your decision arrives the table shows your Base or opens
// the decision's sheet by itself only at rest; otherwise the prompt pulses.
// What counts as rest is `atRest` in ui.ts.

import { useEffect, useRef, useState } from "react";
import type { GameView } from "../../protocol/messages.ts";
import type { Committer } from "./commit.ts";
import type { DecisionModel } from "./decision-model.ts";
import { atRest, type Ui, type UiAction } from "./ui.ts";

/**
 * The end of the game: `open` is called once for each, as soon as nothing lies over the table or
 * `waits` to. The result answers no decision, so like a hand you looked at it needs no table at
 * rest. `end` names the end (`endOf`), or is null while the game runs.
 */
export function useEnd(end: string | null, waits: boolean, open: () => void): void {
  const opened = useRef<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs at the end, and when what waited is gone
  useEffect(() => {
    if (end === null || end === opened.current || waits) return;
    opened.current = end;
    open();
  }, [end, waits]);
}

/** Fingers on the screen, the time of the last touch and which came down last, for rule 6. */
function useTouches() {
  const fingers = useRef(new Set<number>());
  const last = useRef(Number.NEGATIVE_INFINITY);
  /** The event's own time stamp: the button that was pressed knows its press by the same one. */
  const down = useRef<number | null>(null);
  useEffect(() => {
    const press = (event: PointerEvent) => {
      // The first finger of a touch: any finger still held is one whose lift was lost.
      if (event.isPrimary) fingers.current.clear();
      fingers.current.add(event.pointerId);
      last.current = Date.now();
      down.current = event.timeStamp;
    };
    const up = (event: PointerEvent) => {
      fingers.current.delete(event.pointerId);
      last.current = Date.now();
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);
  return { fingers, last, down };
}

/**
 * Rule 6: when your decision arrives, the table shows your Base for a decision
 * that is answered on it or from your hand, or opens the decision's sheet, but
 * only at rest and unless it `waits` for something else that opens. A decision that follows
 * your own choice finds the table at rest while nothing was touched since the press that sent it,
 * which `sentBy` names. Otherwise it returns the id the prompt pulses for. A Module to steal lies on another Base: the table shows the first that has one.
 */
export function useArrival(
  view: GameView,
  model: DecisionModel,
  ui: Ui,
  waits: boolean,
  sentBy: Committer["sentBy"],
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
    const rest = atRest(now.current, {
      fingers: touches.fingers.current.size,
      since: Date.now() - touches.last.current,
      sent: sentBy.current !== null && sentBy.current === touches.down.current,
    });
    if (!rest || waits) {
      setPulse(id);
      return;
    }
    setPulse(null);
    if (model.autoOpen) dispatch({ type: "sheet", sheet: "decision", alone: true });
    else if (model.where !== "supply") {
      const seat = model.seats[0] ?? view.you;
      if (seat !== null && now.current.shown !== seat) dispatch({ type: "show", seat });
    }
  }, [id]);
  return pulse;
}
