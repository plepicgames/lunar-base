// The classes of decision 0012. Media queries and not `innerWidth`, which a
// pinch of the page changes on some phones.

import { useSyncExternalStore } from "react";

export type ViewportClass = "compact" | "short" | "medium" | "wide";

const WIDE = "(min-width: 1024px)";
const LOW = "(max-height: 500px)";
/** Too low for the stacked table: with six seats it leaves the Base no height. */
const TOO_LOW_TO_STACK = "(max-height: 899px)";
const ROOMY = "(min-width: 640px)";

export function viewportClass(): ViewportClass {
  if (typeof window.matchMedia !== "function") return "wide";
  if (window.matchMedia(WIDE).matches) return "wide";
  if (window.matchMedia(LOW).matches) return "short";
  if (!window.matchMedia(ROOMY).matches) return "compact";
  return window.matchMedia(TOO_LOW_TO_STACK).matches ? "short" : "medium";
}

/** The classes that have the phone table: one pane at a time, with a tab bar. */
export function isPhone(viewport: ViewportClass): boolean {
  return viewport === "compact" || viewport === "short";
}

const COARSE = "(pointer: coarse)";

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const queries = [WIDE, LOW, TOO_LOW_TO_STACK, ROOMY, COARSE].map((query) =>
    window.matchMedia(query),
  );
  for (const query of queries) query.addEventListener("change", onChange);
  return () => {
    for (const query of queries) query.removeEventListener("change", onChange);
  };
}

export function useViewportClass(): ViewportClass {
  return useSyncExternalStore(subscribe, viewportClass, () => "wide");
}

function forFingers(): boolean {
  if (isPhone(viewportClass())) return true;
  return typeof window.matchMedia === "function" && window.matchMedia(COARSE).matches;
}

/** Set on the phone table, and on a larger one whose main pointer is a finger: a tablet. */
export function useForFingers(): boolean {
  return useSyncExternalStore(subscribe, forFingers, () => false);
}
