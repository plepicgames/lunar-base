// A card that is held up to be read (docs/working/visuals/plan.md, row 11): the
// large picture of the desktop's zoom view and of the phone's reader. With the
// fancy visuals on, light runs over it once as it is shown, and where it
// `follows` it leans towards the pointer and the light moves with it. It says
// nothing and takes no press. With the fancy visuals off, or where the system
// asks for less motion, it draws the picture alone, as before.

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useFancyWanted, useReducedMotion } from "./switches.ts";
import styles from "./Held.module.css";

/** The furthest the card leans, in degrees: enough to see, too little to hide its text. */
export const LEAN = { across: 7, along: 4 };

interface HeldProps {
  readonly children: ReactNode;
  /** The class of the box, for where it stands in its parent. */
  readonly className?: string;
  /** It leans towards the pointer, wherever in the window that is. */
  readonly follows?: boolean;
  /** Set to false while the card is drawn and not yet the one that is read: the light waits. */
  readonly shown?: boolean;
}

export function Held({ children, className, follows = false, shown = true }: HeldProps) {
  const fancy = useFancyWanted();
  const less = useReducedMotion();
  const box = useRef<HTMLSpanElement>(null);
  const on = fancy && !less;
  useEffect(() => {
    const element = box.current;
    if (!on || !follows || element === null) return;
    let frame = 0;
    let at: { x: number; y: number } | null = null;
    const lean = () => {
      frame = 0;
      if (at === null) return;
      // From -1 at the left and top edges of the window to 1 at the right and bottom.
      const across = (at.x / Math.max(1, window.innerWidth)) * 2 - 1;
      const along = (at.y / Math.max(1, window.innerHeight)) * 2 - 1;
      element.style.setProperty("--lean-across", `${(across * LEAN.across).toFixed(2)}deg`);
      element.style.setProperty("--lean-along", `${(-along * LEAN.along).toFixed(2)}deg`);
      element.style.setProperty("--light-at", `${(50 - across * 45).toFixed(1)}%`);
      element.dataset["lit"] = "";
    };
    const onMove = (event: PointerEvent) => {
      at = { x: event.clientX, y: event.clientY };
      if (frame === 0) frame = window.requestAnimationFrame(lean);
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.cancelAnimationFrame(frame);
    };
  }, [on, follows]);
  if (!on)
    return className === undefined ? children : <span className={className}>{children}</span>;
  return (
    <span
      ref={box}
      className={className === undefined ? styles.held : `${styles.held} ${className}`}
      data-held=""
      data-shown={shown ? "" : undefined}
    >
      {children}
      <i className={styles.light} aria-hidden="true" />
    </span>
  );
}
