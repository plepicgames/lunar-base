// Which table a window gets (architecture, Phone table): the phone table for
// a coarse pointer under 768 px wide, or at most 500 px high, which is a phone
// on its side. A tablet and a narrow desktop window keep the desktop table.
// `?shell=phone` and `?shell=desk` override the window.

import { useSyncExternalStore } from "react";

export type ShellKind = "phone" | "desk";

export const PHONE_QUERY =
  "(pointer: coarse) and (max-width: 767px), (pointer: coarse) and (max-height: 500px)";

/**
 * A phone on its side, as every style sheet has it: a sheet lies beside the Base. The narrowest is
 * 568 px wide; an upright phone whose keyboard leaves the page wider than high is none.
 */
export const SIDE_QUERY = "(orientation: landscape) and (min-width: 560px) and (max-height: 500px)";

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

const watch = (query: string) => (changed: () => void) => {
  if (typeof window.matchMedia !== "function") return NOTHING;
  const list = window.matchMedia(query);
  list.addEventListener("change", changed);
  return () => {
    list.removeEventListener("change", changed);
  };
};

const phoneChanges = watch(PHONE_QUERY);
const sideChanges = watch(SIDE_QUERY);

/** The table for this window. It changes when the window crosses the query, as a phone turns. */
export function useShell(): ShellKind {
  return useSyncExternalStore(phoneChanges, () => chooseShell(window.location.search, matches));
}

/** Whether the window is a phone on its side. */
export const useOnSide = (): boolean =>
  useSyncExternalStore(sideChanges, () => matches(SIDE_QUERY));
