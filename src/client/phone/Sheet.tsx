// A bottom sheet (architecture, Phone table): it rises over at most 70% of
// the height, so the tabs and part of the stage stay in view. It closes by its
// Close button, a tap outside, Escape, or a drag down on its handle. It is a
// modal dialog with the focus rules of `modal-focus.ts`. While it is open it
// never gets lower: a sheet anchored at the bottom that shrank would move
// every card in it down, under a finger. One that opened by itself takes no
// touch at all for 700 ms: not its buttons, its cards, Close, nor a tap
// outside it (concept, rule 6). The focus and the keyboard work meanwhile.

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { useModalFocus } from "../cards/modal-focus.ts";
import { ArmContext, COVER_ARM_MS, COVERED_MS } from "./commit.ts";
import styles from "./Sheet.module.css";

/** A drag on the handle longer than this closes the sheet. */
const CLOSE_PX = 80;

/** No more than this out of view at the foot of the body is its padding and its last row's. */
const MORE_PX = 20;

/**
 * What a layer that opened by itself does with touches. While it settles its style sheet gives it
 * every touch (`data-settling`); a tap whose finger came down meanwhile and lifts after does
 * nothing either.
 */
function useSettling(alone: boolean) {
  const [settling, setSettling] = useState(alone);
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

interface SheetProps {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** A row pinned under the body, outside its scroll. */
  readonly foot?: ReactNode;
  /** The reader lies over the sheet: its buttons that send are held, and wait anew after it. */
  readonly covered?: boolean;
  /** It opened by itself, not by a tap. */
  readonly alone?: boolean;
}

export function Sheet({
  title,
  onClose,
  children,
  foot,
  covered = false,
  alone = false,
}: SheetProps) {
  const panel = useRef<HTMLDivElement>(null);
  const settling = useSettling(alone);
  const titleId = useId();
  useModalFocus(panel, {
    onEscape: onClose,
    fallback: '[data-layout="phone"] [role="tab"][aria-selected="true"]',
  });
  const tallest = useRef(0);
  useLayoutEffect(() => {
    const element = panel.current;
    if (element === null || element.offsetHeight <= tallest.current) return;
    tallest.current = element.offsetHeight;
    element.style.minHeight = `${String(tallest.current)}px`;
  });
  // Whether the body holds more below what it shows, measured after each render and scroll.
  const body = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const measure = () => {
    const element = body.current;
    if (element === null) return;
    setMore(element.scrollHeight - element.scrollTop - element.clientHeight > MORE_PX);
  };
  useLayoutEffect(measure);
  const from = useRef<number | null>(null);
  const [drag, setDrag] = useState(0);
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
          data-more={more ? "" : undefined}
          style={drag > 0 ? { transform: `translateY(${String(drag)}px)` } : undefined}
          onContextMenu={(event) => {
            event.preventDefault();
          }}
        >
          <div
            className={styles.handle}
            data-sheet-handle=""
            aria-hidden="true"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture?.(event.pointerId);
              from.current = event.clientY;
            }}
            onPointerMove={(event) => {
              if (from.current !== null) setDrag(Math.max(0, event.clientY - from.current));
            }}
            onPointerUp={(event) => {
              const moved = from.current === null ? 0 : event.clientY - from.current;
              from.current = null;
              setDrag(0);
              if (moved >= CLOSE_PX) onClose();
            }}
            onPointerCancel={() => {
              from.current = null;
              setDrag(0);
            }}
          />
          <header className={styles.head}>
            <h2 id={titleId}>{title}</h2>
            <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
              <span aria-hidden="true">✕</span>
            </button>
          </header>
          <div ref={body} className={styles.body} onScroll={measure}>
            {children}
          </div>
          {foot !== undefined && <div className={styles.foot}>{foot}</div>}
        </div>
      </div>
    </ArmContext>,
    document.body,
  );
}
