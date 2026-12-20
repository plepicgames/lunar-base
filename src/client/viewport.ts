// The classes of decision 0012. Media queries and not `innerWidth`, which a
// pinch of the page changes on some phones.

import { useSyncExternalStore } from "react";

export type ViewportClass = "compact" | "short" | "medium" | "wide";

const WIDE = "(min-width: 1024px)";
const LOW = "(max-height: 500px)";
const ROOMY = "(min-width: 640px)";

export function viewportClass(): ViewportClass {
  if (typeof window.matchMedia !== "function") return "wide";
  if (window.matchMedia(WIDE).matches) return "wide";
  if (window.matchMedia(LOW).matches) return "short";
  return window.matchMedia(ROOMY).matches ? "medium" : "compact";
}

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const queries = [WIDE, LOW, ROOMY].map((query) => window.matchMedia(query));
  for (const query of queries) query.addEventListener("change", onChange);
  return () => {
    for (const query of queries) query.removeEventListener("change", onChange);
  };
}

export function useViewportClass(): ViewportClass {
  return useSyncExternalStore(subscribe, viewportClass, () => "wide");
}
