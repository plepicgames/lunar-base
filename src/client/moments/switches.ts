// What this browser's player has switched on (architecture, Moments). Every
// switch is off at first, and the table is then as it was before the moments:
// a card slides to its place and nothing else moves. A choice is kept in
// `localStorage`, so it holds for the next game too. Where storage is blocked
// it holds until the page is closed.

import { useSyncExternalStore } from "react";

const FANCY = "lunar-base.fancy";
const SOUND = "lunar-base.sound";
const REDUCED = "(prefers-reduced-motion: reduce)";

const kept = new Map<string, string>();
const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? kept.get(key) ?? null;
  } catch {
    return kept.get(key) ?? null;
  }
}

function write(key: string, value: string): void {
  kept.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked. The choice then lasts as long as the page.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab of the game changed it.
  window.addEventListener("storage", listener);
  const query = typeof window.matchMedia === "function" ? window.matchMedia(REDUCED) : null;
  query?.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
    query?.removeEventListener("change", listener);
  };
}

/** The system asks for less motion: no switch of the game turns motion on then. */
export function reducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(REDUCED).matches;
}

/** The player's own choice of fancy visuals. Off until they switch it on. */
export function fancyWanted(): boolean {
  return read(FANCY) === "on";
}

export function setFancyWanted(on: boolean): void {
  write(FANCY, on ? "on" : "off");
}

/** Whether a moment may be shown now: the player's choice, unless the system asks for less motion. */
export function fancyOn(): boolean {
  return fancyWanted() && !reducedMotion();
}

/** The player's own choice of sound. Off until they switch it on. */
export function soundWanted(): boolean {
  return read(SOUND) === "on";
}

export function setSoundWanted(on: boolean): void {
  write(SOUND, on ? "on" : "off");
}

/** Tells `listener` when a switch or the system's setting changes. */
export const watchSwitches = subscribe;

export function useFancyWanted(): boolean {
  return useSyncExternalStore(subscribe, fancyWanted);
}

export function useSoundWanted(): boolean {
  return useSyncExternalStore(subscribe, soundWanted);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, reducedMotion);
}
