// The focus rules of a modal dialog (architecture, Behaviour): focus goes in
// when it opens, Tab and Shift+Tab stay inside, stray focus is pulled back, and
// on close the focus returns to the control that had it.

import { useEffect, useState } from "react";
import type { RefObject } from "react";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

interface Options {
  /** Called for Escape pressed anywhere while the dialog is open and no other lies on it. */
  readonly onEscape?: () => void;
  /** A selector for the control to focus when the one that had focus is gone. */
  readonly fallback?: string;
  /** On close, a control owed the focus from a dialog that closed earlier comes before `fallback`. */
  readonly owedFirst?: boolean;
  /**
   * Where the focus goes in: to the first control, or to the dialog itself, which needs a
   * tabIndex of -1. The dialog itself is for one that is read from its top.
   */
  readonly initialFocus?: "first" | "root";
  /** Set to false for a view that a hover opened: Escape closes it, and the focus is not touched. */
  readonly modal?: boolean;
}

const DIALOG = '[role="dialog"]';
const MODAL = `${DIALOG}[aria-modal="true"]`;

/**
 * The control that the last modal to close would have given the focus to, while another was still
 * open. That other one may have been opened from the closed one: then it gives the focus back here.
 */
let owed: HTMLElement | null = null;

/** What takes the focus when the last open modal closes, in place of the control that had it. */
let instead: (() => void) | null = null;

/** Calls `focus` now, or when the last open modal has closed. Null takes back what still waits. */
export function focusInstead(focus: (() => void) | null): void {
  const waits = focus !== null && document.querySelector(MODAL) !== null;
  instead = waits ? focus : null;
  if (!waits) focus?.();
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
}

function isTop(root: HTMLElement, kind: string): boolean {
  const dialogs = document.querySelectorAll<HTMLElement>(kind);
  return dialogs[dialogs.length - 1] === root;
}

/**
 * Makes `ref` a modal dialog while it is mounted. The element that has the
 * focus at the first render is read before any effect can move it, so a
 * dialog that takes focus in a child still gives it back to the right place.
 */
export function useModalFocus(
  ref: RefObject<HTMLElement | null>,
  { onEscape, fallback, owedFirst = false, initialFocus = "first", modal = true }: Options = {},
): void {
  const [before] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs again only when `modal` changes; the handlers read the latest callbacks through the closure of this run
  useEffect(() => {
    const root = ref.current;
    if (root === null) return;
    // A dialog that made way for this one has by now given the focus back to its own control.
    const at = document.activeElement;
    const origin =
      before?.isConnected !== true && at instanceof HTMLElement && !root.contains(at) ? at : before;
    const enter = () => {
      if (initialFocus === "root") root.focus({ preventScroll: true });
      else (focusables(root)[0] ?? root).focus();
    };
    const outer = root.parentElement?.closest(MODAL);
    if (modal && isTop(root, MODAL) && !root.contains(document.activeElement)) enter();

    const keepIn = (event: FocusEvent) => {
      if (!isTop(root, MODAL) || root.contains(event.target as Node)) return;
      enter();
    };
    // A key is for the dialog that lay on top when it was pressed. One that closes on it must not
    // hand the same key on to the dialog under it.
    let ours = false;
    const beforeKey = () => {
      ours = isTop(root, DIALOG);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && ours && isTop(root, DIALOG)) onEscape?.();
      if (event.key !== "Tab" || !isTop(root, MODAL)) return;
      const stops = focusables(root);
      if (stops.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = stops[0];
      const last = stops[stops.length - 1];
      const at = document.activeElement;
      if (!root.contains(at) || (at === root && event.shiftKey)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (at === first || at === root)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && at === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("focusin", keepIn);
    document.addEventListener("keydown", beforeKey, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("focusin", keepIn);
      document.removeEventListener("keydown", beforeKey, true);
      document.removeEventListener("keydown", onKey);
      // One that closes together with the dialog it lies in leaves the focus to that dialog.
      if (!modal || outer?.isConnected === false) return;
      if (instead !== null && document.querySelector(MODAL) === null) {
        owed = null;
        focusInstead(instead);
        return;
      }
      const back = origin?.isConnected === true && origin !== document.body ? origin : null;
      const other = fallback === undefined ? null : document.querySelector<HTMLElement>(fallback);
      const debt = origin?.isConnected === false && owed?.isConnected === true ? owed : null;
      (back ?? (owedFirst ? (debt ?? other) : (other ?? debt)))?.focus();
      // A control in a dialog goes with that dialog: what is owed already lies further back.
      const kept = owed?.isConnected === true && back?.closest(MODAL) != null ? owed : back;
      owed = document.querySelector(MODAL) === null ? null : (kept ?? owed);
    };
  }, [modal]);
}
