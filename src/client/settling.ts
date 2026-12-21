// A layer or a screen that takes no touch for a while (architecture, Phone
// table, Sheets and Screens). It comes where a finger may tap a second time, so
// what it draws there must not take that tap. Its style sheet gives the layer
// itself every touch while `data-settling` stands; a tap whose finger came down
// meanwhile and lifts after does nothing either. The focus and the keyboard work.

import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";

/** Longer than the time between the two taps of an impatient finger. */
export const SETTLE_MS = 700;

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
  const early = useRef(false);
  return {
    start: () => {
      setRound((count) => count + 1);
    },
    layer: {
      "data-settling": settling ? "" : undefined,
      onPointerDownCapture: () => {
        early.current = settling;
      },
      onClickCapture: (event: MouseEvent) => {
        if (!early.current || event.detail === 0) return;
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
