// A bottom sheet (architecture, Phone table): it rises over at most 70% of
// the height, so the tabs and part of the stage stay in view. It closes by its
// Close button, a tap outside, Escape, or a drag down on its header. It is a
// modal dialog with the focus rules of `modal-focus.ts`. While it is open it
// never gets lower: a sheet anchored at the bottom that shrank would move
// every card in it down, under a finger; turning the phone starts anew. The table keeps one sheet mounted and
// changes what it holds, so on close the focus returns to what opened the
// first. One that opened by itself takes no touch at all for 700 ms: not its
// buttons, its cards, Close, nor a tap outside it (concept, rule 6). The focus
// and the keyboard work meanwhile.

import { useId, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { useModalFocus } from "../cards/modal-focus.ts";
import { useSettling } from "../settling.ts";
import { ArmContext, COVER_ARM_MS, COVERED_MS } from "./commit.ts";
import { useOnSide } from "./shell.ts";
import styles from "./Sheet.module.css";

/** A drag on the header longer than this closes the sheet. */
const CLOSE_PX = 80;

/**
 * No more than this out of view at an end of the body is its padding and its last row's. The row of
 * the label under the body is as high, so that its coming and going never changes the answer.
 */
const MORE_PX = 20;

/** The label over the body, which covers its first lines while more lies above. */
const LABEL_PX = 24;

/** When a sheet takes no touch for a while: as it opens, or also as the reader over it closes. */
export type Settles = "opened" | "uncovered" | null;

/** The layer of a sheet that `settles`, once more when the reader over it goes. */
function useSheetSettling(settles: Settles, covered: boolean) {
  const { start, layer } = useSettling(settles !== null);
  const [under, setUnder] = useState(covered);
  if (under !== covered) {
    setUnder(covered);
    if (!covered && settles === "uncovered") start();
  }
  return layer;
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
      // A control in the head is pressed, not dragged: Close, and the settings of the More sheet.
      if ((event.target as Element).closest('button, input, label, [role="group"]') !== null)
        return;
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
 * render and scroll. With `fromEnd` it shows its end first, or from its `data-sheet-start` on if
 * that lies higher. From then on it follows its end as it grows, while it is there.
 */
function useEnds(fromEnd: boolean) {
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const [above, setAbove] = useState(false);
  /** How much lay below what the body showed, or null until it was placed. */
  const left = useRef<number | null>(null);
  const touching = useRef(false);
  const panned = useRef<number | null>(null);
  /** Says whether the label has its row under the body. */
  const measure = () => {
    const element = scroller.current;
    if (element === null) return false;
    const over = element.scrollTop > MORE_PX;
    left.current = element.scrollHeight - element.scrollTop - element.clientHeight;
    const under = left.current > MORE_PX;
    setMore(under);
    setAbove(over);
    return over || under;
  };
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element === null) return;
    const end = element.scrollHeight - element.clientHeight;
    const last = left.current;
    if (fromEnd && last === null) {
      const start = element.querySelector("[data-sheet-start]");
      const from = start?.getBoundingClientRect().top ?? Infinity;
      const down = from - element.getBoundingClientRect().top - LABEL_PX;
      element.scrollTop = Math.min(end, element.scrollTop + down);
    } else if (fromEnd && last !== null && last <= MORE_PX && !touching.current) {
      // As near its end as it was, whatever came or went. Never under a finger: it would lift on
      // another line than the one it came down on.
      element.scrollTop = end - last;
    }
    // The row under the body comes with a second drawing: the body is placed once that is right.
    if (measure() !== (more || above) && last === null) left.current = null;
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
  // The labels lie outside the scroll, so the browser does not scroll from them: a swipe on one
  // moves the body along with the finger. A tap on one does nothing.
  const letGo = () => {
    panned.current = null;
    lift();
  };
  const label = {
    "aria-hidden": true,
    onPointerDown: (event: PointerEvent) => {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      panned.current = event.clientY;
      touching.current = true;
    },
    onPointerMove: (event: PointerEvent) => {
      if (panned.current === null || scroller.current === null) return;
      scroller.current.scrollTop += panned.current - event.clientY;
      panned.current = event.clientY;
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
  };
  return { more, above, scroller, body, label };
}

/** What one of the table's sheets holds. */
export interface SheetParts {
  readonly title: string;
  /** Controls in the head, between the title and Close. */
  readonly tools?: ReactNode;
  readonly body: ReactNode;
  /** A row pinned under the body, outside its scroll. */
  readonly foot?: ReactNode;
  /**
   * The body shows its end first, or from the element with `data-sheet-start` on, and follows its
   * end as it grows until you scroll away.
   */
  readonly fromEnd?: boolean;
  /** The body may have no control in it: while it scrolls it takes the focus, so that keys move it. */
  readonly reads?: boolean;
}

interface SheetProps extends SheetParts {
  /** What the sheet holds. Another content starts at its top, in a sheet of its own height. */
  readonly name: string;
  readonly onClose: () => void;
  /** The reader lies over the sheet: its buttons that send are held, and wait anew after it. */
  readonly covered?: boolean;
  /** It takes no touch at first: it opened by itself, or where a finger may tap twice. */
  readonly settles?: Settles;
  /** It opened by itself: it rises into place, so that a new question is seen to be new. */
  readonly rises?: boolean;
}

export function Sheet(props: SheetProps) {
  const { name, title, tools, body, foot, fromEnd = false, reads = false, onClose } = props;
  const { covered = false, settles = null, rises = false } = props;
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const settling = useSheetSettling(settles, covered);
  const { drag, header } = useDragDown(onClose);
  useModalFocus(panel, {
    onEscape: onClose,
    fallback: '[data-layout="phone"] [role="tab"][aria-selected="true"]',
  });
  const ends = useEnds(fromEnd);
  // On its side the label under the body keeps its row while the body scrolls, so that no button
  // moves under a finger as the end comes in view.
  const scrolls = ends.more || ends.above;
  const tallest = useRef(0);
  const drawn = useRef(name);
  const onSide = useOnSide();
  const kept = useRef(onSide);
  useLayoutEffect(() => {
    const element = panel.current;
    if (element === null) return;
    if (kept.current !== onSide) {
      // The phone was turned: the height kept for the other way would reach over the screen's top.
      kept.current = onSide;
      tallest.current = 0;
      element.style.minHeight = "";
    }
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
    // Never over what the sheet may have, also in a window that got lower since.
    element.style.minHeight = `min(${String(tallest.current)}px, 70%)`;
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
          data-rises={rises ? "" : undefined}
          data-more={ends.more ? "" : undefined}
          data-above={ends.above ? "" : undefined}
          data-scrolls={scrolls ? "" : undefined}
          style={drag > 0 ? { transform: `translateY(${String(drag)}px)` } : undefined}
          onContextMenu={(event) => {
            event.preventDefault();
          }}
        >
          <div className={styles.grip} data-sheet-handle="" {...header}>
            <span className={styles.handle} aria-hidden="true" />
            <header className={styles.head}>
              <h2 id={titleId}>{title}</h2>
              {tools}
              <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
                <span aria-hidden="true">✕</span>
              </button>
            </header>
          </div>
          <div className={styles.edge}>
            {ends.above && (
              <p className={styles.above} {...ends.label}>
                ↑ more above
              </p>
            )}
          </div>
          <div
            className={styles.body}
            {...(reads && scrolls ? { tabIndex: 0, role: "group", "aria-label": title } : {})}
            {...ends.body}
          >
            {body}
          </div>
          {scrolls && (
            <p className={styles.more} data-upright={fromEnd ? "" : undefined} {...ends.label}>
              {ends.more && "Swipe up for more ↓"}
            </p>
          )}
          {foot !== undefined && <div className={styles.foot}>{foot}</div>}
        </div>
      </div>
    </ArmContext>,
    document.body,
  );
}
