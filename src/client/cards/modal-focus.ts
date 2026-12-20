// The focus rules of a modal dialog (architecture, Behaviour): focus goes in
// when it opens, Tab and Shift+Tab stay inside, stray focus is pulled back, and
// on close the focus returns to the control that had it, or to the decision.

import { useEffect, useState } from "react";
import type { RefObject } from "react";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** What the player goes on with: the buttons of the decision, then the cards of the hand. */
const NEXT_CONTROL =
  'section[aria-label="Your decision"] button:not([data-zoom-card]), section[aria-label="Your hand"] button';

interface Options {
  /** Called for Escape pressed anywhere while the dialog is open. */
  readonly onEscape?: () => void;
  /** Focus the decision or the hand on close when the control that had the focus cannot take it. */
  readonly fallback?: boolean;
  /** Set to false for a view that is not modal; nothing is trapped. */
  readonly enabled?: boolean;
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
}

/** The control that had the focus when each dialog opened, also of a dialog that is gone. */
const origins = new WeakMap<Element, HTMLElement | null>();

/**
 * Gives the focus back to the control a dialog was opened from. When that went with a dialog of its
 * own, to the one that dialog was opened from.
 */
function giveBack(origin: HTMLElement | null): boolean {
  if (origin === null || origin === document.body) return false;
  if (takesFocus(origin)) return true;
  const dialog = origin.closest('[role="dialog"]');
  return dialog !== null && giveBack(origins.get(dialog) ?? null);
}

/** A dialog on a locked screen is inert: it cannot take the focus, so it must not hold it. */
export function isTopModal(root: HTMLElement): boolean {
  if (root.closest("[inert]") !== null) return false;
  const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
  return dialogs[dialogs.length - 1] === root;
}

/** A control that is gone, disabled or in a pane out of view does not take the focus. */
function takesFocus(control: HTMLElement): boolean {
  control.focus();
  return document.activeElement === control;
}

/**
 * Makes `ref` a modal dialog while it is mounted. The element that has the
 * focus at the first render is read before any effect can move it, so a
 * dialog that takes focus in a child still gives it back to the right place.
 */
export function useModalFocus(
  ref: RefObject<HTMLElement | null>,
  { onEscape, fallback = false, enabled = true }: Options = {},
): void {
  const [before] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs again only when `enabled` changes; the handlers read the latest callbacks through the closure of this run
  useEffect(() => {
    const root = ref.current;
    if (!enabled || root === null) return;
    origins.set(root, before);
    if (isTopModal(root) && !root.contains(document.activeElement))
      (focusables(root)[0] ?? root).focus();

    const keepIn = (event: FocusEvent) => {
      if (!isTopModal(root) || root.contains(event.target as Node)) return;
      (focusables(root)[0] ?? root).focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (!isTopModal(root)) return;
      if (event.key === "Escape") {
        onEscape?.();
        return;
      }
      if (event.key !== "Tab") return;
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
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("focusin", keepIn);
      document.removeEventListener("keydown", onKey);
      if (giveBack(before)) return;
      if (fallback) [...document.querySelectorAll<HTMLElement>(NEXT_CONTROL)].some(takesFocus);
    };
  }, [enabled]);
}
