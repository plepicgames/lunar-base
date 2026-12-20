// Which table a window gets (architecture, Phone table): the phone table for
// a coarse pointer under 768 px wide, or at most 500 px high, which is a phone
// on its side. A tablet and a narrow desktop window keep the desktop table.
// `?shell=phone` and `?shell=desk` override the window.

import { useSyncExternalStore } from "react";

export type ShellKind = "phone" | "desk";

export const PHONE_QUERY =
  "(pointer: coarse) and (max-width: 767px), (pointer: coarse) and (max-height: 500px)";

export function chooseShell(search: string, matches: (query: string) => boolean): ShellKind {
  const forced = new URLSearchParams(search).get("shell");
  if (forced === "phone" || forced === "desk") return forced;
  return matches(PHONE_QUERY) ? "phone" : "desk";
}

/** A window without `matchMedia`, such as the test DOM, is a desk. */
function matches(query: string): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}

const NOTHING = () => undefined;

function subscribe(changed: () => void): () => void {
  if (typeof window.matchMedia !== "function") return NOTHING;
  const list = window.matchMedia(PHONE_QUERY);
  list.addEventListener("change", changed);
  return () => {
    list.removeEventListener("change", changed);
  };
}

/** The table for this window. It changes when the window crosses the query, as a phone turns. */
export function useShell(): ShellKind {
  return useSyncExternalStore(subscribe, () => chooseShell(window.location.search, matches));
}
