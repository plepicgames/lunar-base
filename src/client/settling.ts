// A layer or a screen that takes no touch for a while (architecture, Phone
// table, Sheets and Screens). It comes where a finger may tap a second time, so
// what it draws there must not take that tap. Its style sheet gives the layer
// itself every touch while `data-settling` stands; a tap whose finger came down
// meanwhile, or was down already, and lifts after does nothing either; the next touch is a press
// again. The focus and the keyboard work.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";

/** Longer than the time between the two taps of an impatient finger. */
export const SETTLE_MS = 700;

/** A browser sends the click of a touch this soon after the lift; later it belongs to no press. */
export const CLICK_MS = 500;

// Which pointers are down, wherever they came down: a layer is drawn after the finger it is for.
const down = new Set<number>();
let liftedAt = Number.NEGATIVE_INFINITY;
if (typeof window !== "undefined") {
  const add = (event: PointerEvent) => {
    // The first finger of a touch: one still known had its lift lost.
    if (event.isPrimary) down.clear();
    down.add(event.pointerId);
  };
  const lift = (event: PointerEvent) => {
    down.delete(event.pointerId);
    liftedAt = Date.now();
  };
  const cancel = (event: PointerEvent) => {
    down.delete(event.pointerId);
    // No click follows.
    liftedAt = Number.NEGATIVE_INFINITY;
  };
  window.addEventListener("pointerdown", add, true);
  window.addEventListener("pointerup", lift, true);
  window.addEventListener("pointercancel", cancel, true);
}

export function useSettling(atFirst: boolean) {
  // How often it started: starting again while it settles waits the whole time anew.
  const [round, setRound] = useState(atFirst ? 1 : 0);
  const settling = round > 0;
  useEffect(() => {
    if (round === 0) return;
    const timer = window.setTimeout(() => {
      setRound(0);
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [round]);
  // The press under way came too early: its click is dropped.
  const early = useRef(false);
  useLayoutEffect(() => {
    if (round > 0 && down.size > 0) early.current = true;
  }, [round]);
  const drops = () => early.current && (down.size > 0 || Date.now() - liftedAt < CLICK_MS);
  return {
    start: () => {
      setRound((count) => count + 1);
    },
    layer: {
      "data-settling": settling ? "" : undefined,
      onPointerDownCapture: () => {
        // A second finger beside an early one does not make that one's lift a press.
        early.current = settling || (early.current && down.size > 1);
      },
      // A finger that lifts gives the focus here: no field may open the keyboard.
      onMouseDownCapture: (event: MouseEvent) => {
        if (drops()) event.preventDefault();
      },
      onClickCapture: (event: MouseEvent) => {
        if (event.detail === 0 || !drops()) return;
        early.current = false;
        event.stopPropagation();
        // Nor what the browser does of itself: submit a form, turn a box on, follow a link.
        event.preventDefault();
      },
    },
  };
}

/**
 * A screen that replaces another under a finger settles: a second tap on "Back to lobby" must not
 * create or join a game. After a press of the mouse or the keyboard there is nothing to wait for.
 */
export function useScreenSettling(screen: string) {
  const { start, layer } = useSettling(false);
  const touched = useRef(false);
  useEffect(() => {
    const press = (event: PointerEvent) => {
      touched.current = event.pointerType === "touch";
    };
    window.addEventListener("pointerdown", press, true);
    return () => {
      window.removeEventListener("pointerdown", press, true);
    };
  }, []);
  const [drawn, setDrawn] = useState(screen);
  if (drawn !== screen) {
    setDrawn(screen);
    if (touched.current) start();
  }
  return layer;
}
