// A bottom sheet (architecture, Phone table): it rises over at most 70% of
// the height, so the tabs and part of the stage stay in view. It closes by its
// Close button, a tap outside, Escape, or a drag down on its header. It is a
// modal dialog with the focus rules of `modal-focus.ts`. While it is open it
// never gets lower: a sheet anchored at the bottom that shrank would move
// every card in it down, under a finger. The table keeps one sheet mounted and
// changes what it holds, so on close the focus returns to what opened the
// first. One that opened by itself takes no touch at all for 700 ms: not its
// buttons, its cards, Close, nor a tap outside it (concept, rule 6). The focus
// and the keyboard work meanwhile.

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent, PointerEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { useModalFocus } from "../cards/modal-focus.ts";
import { ArmContext, COVER_ARM_MS, COVERED_MS } from "./commit.ts";
import styles from "./Sheet.module.css";

/** A drag on the header longer than this closes the sheet. */
const CLOSE_PX = 80;

/** No more than this out of view at an end of the body is its padding and its last row's. */
const MORE_PX = 20;

/** When a sheet takes no touch for a while: as it opens, or also as the reader over it closes. */
export type Settles = "opened" | "uncovered" | null;

/**
 * What a layer that `settles` does with touches. While it does, its style sheet gives it every
 * touch (`data-settling`); a tap whose finger came down meanwhile and lifts after does nothing
 * either.
 */
function useSettling(settles: Settles, covered: boolean) {
  const [settling, setSettling] = useState(settles !== null);
  const [under, setUnder] = useState(covered);
  if (under !== covered) {
    setUnder(covered);
    if (!covered && settles === "uncovered") setSettling(true);
  }
  useEffect(() => {
    if (!settling) return;
    const timer = window.setTimeout(() => {
      setSettling(false);
    }, COVER_ARM_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [settling]);
  const early = useRef(false);
  return {
    "data-settling": settling ? "" : undefined,
    onPointerDownCapture: () => {
      early.current = settling;
    },
    onClickCapture: (event: MouseEvent) => {
      if (early.current && event.detail !== 0) event.stopPropagation();
    },
  };
}

/** A drag down on the header, except on Close. */
function useDragDown(onClose: () => void) {
  const from = useRef<number | null>(null);
  const [drag, setDrag] = useState(0);
  const stop = () => {
    from.current = null;
    setDrag(0);
  };
  const header = {
    onPointerDown: (event: PointerEvent) => {
      if ((event.target as Element).closest("button") !== null) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      from.current = event.clientY;
    },
    onPointerMove: (event: PointerEvent) => {
      if (from.current !== null) setDrag(Math.max(0, event.clientY - from.current));
    },
    onPointerUp: (event: PointerEvent) => {
      const moved = from.current === null ? 0 : event.clientY - from.current;
      stop();
      if (moved >= CLOSE_PX) onClose();
    },
    onPointerCancel: stop,
  };
  return { drag, header };
}

/**
 * The body's scroll: whether it holds more below and above what it shows, measured after each
 * render and scroll. With `fromEnd` it shows its end first and follows it while it is there.
 */
function useEnds(fromEnd: boolean) {
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const [above, setAbove] = useState(false);
  const atEnd = useRef(true);
  const touching = useRef(false);
  const measure = () => {
    const element = scroller.current;
    if (element === null) return;
    const left = element.scrollHeight - element.scrollTop - element.clientHeight;
    atEnd.current = left <= MORE_PX;
    setMore(left > MORE_PX);
    setAbove(element.scrollTop > MORE_PX);
  };
  useLayoutEffect(() => {
    const element = scroller.current;
    // Never under a finger: it would lift on another line than the one it came down on.
    if (fromEnd && atEnd.current && !touching.current && element !== null) {
      element.scrollTop = element.scrollHeight;
    }
    measure();
  });
  const lift = () => {
    touching.current = false;
  };
  const body = {
    ref: scroller,
    onScroll: measure,
    onTouchStart: () => {
      touching.current = true;
    },
    onTouchEnd: lift,
    onTouchCancel: lift,
  };
  return { more, above, scroller, body };
}

/** What one of the table's sheets holds. */
export interface SheetParts {
  readonly title: string;
  readonly body: ReactNode;
  /** A row pinned under the body, outside its scroll. */
  readonly foot?: ReactNode;
  /** The body shows its end first, and follows it as it grows until you scroll away. */
  readonly fromEnd?: boolean;
}

interface SheetProps extends SheetParts {
  /** What the sheet holds. Another content starts at its top, in a sheet of its own height. */
  readonly name: string;
  readonly onClose: () => void;
  /** The reader lies over the sheet: its buttons that send are held, and wait anew after it. */
  readonly covered?: boolean;
  /** It takes no touch at first: it opened by itself, or where a finger may tap twice. */
  readonly settles?: Settles;
}

export function Sheet(props: SheetProps) {
  const { name, title, body, foot, fromEnd = false, onClose } = props;
  const { covered = false, settles = null } = props;
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const settling = useSettling(settles, covered);
  const { drag, header } = useDragDown(onClose);
  useModalFocus(panel, {
    onEscape: onClose,
    fallback: '[data-layout="phone"] [role="tab"][aria-selected="true"]',
  });
  const ends = useEnds(fromEnd);
  const tallest = useRef(0);
  const drawn = useRef(name);
  useLayoutEffect(() => {
    const element = panel.current;
    if (element === null) return;
    if (drawn.current !== name) {
      drawn.current = name;
      tallest.current = 0;
      element.style.minHeight = "";
      if (ends.scroller.current !== null) ends.scroller.current.scrollTop = 0;
      // The control that led here went with what it lay in: the sheet itself takes the focus.
      if (!element.contains(document.activeElement)) element.focus();
    }
    if (element.offsetHeight <= tallest.current) return;
    tallest.current = element.offsetHeight;
    element.style.minHeight = `${String(tallest.current)}px`;
  });
  return createPortal(
    <ArmContext value={covered ? COVERED_MS : COVER_ARM_MS}>
      <div className={styles.layer} {...settling}>
        <div
          className={styles.outside}
          data-sheet-outside=""
          aria-hidden="true"
          onClick={onClose}
        />
        <div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={styles.sheet}
          data-more={ends.more ? "" : undefined}
          data-above={ends.above ? "" : undefined}
          style={drag > 0 ? { transform: `translateY(${String(drag)}px)` } : undefined}
          onContextMenu={(event) => {
            event.preventDefault();
          }}
        >
          <div className={styles.grip} data-sheet-handle="" {...header}>
            <span className={styles.handle} aria-hidden="true" />
            <header className={styles.head}>
              <h2 id={titleId}>{title}</h2>
              <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
                <span aria-hidden="true">✕</span>
              </button>
            </header>
          </div>
          <div className={styles.body} {...ends.body}>
            {body}
          </div>
          {foot !== undefined && <div className={styles.foot}>{foot}</div>}
        </div>
      </div>
    </ArmContext>,
    document.body,
  );
}
