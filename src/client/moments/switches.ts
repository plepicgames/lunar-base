// What this browser's player has switched on (architecture, Moments). At
// first the fancy visuals are on and the sound is off: a page makes no sound
// that nobody asked for. The background music is on at first too, and is heard
// only while the sound is on. With the fancy visuals off the table is as it was
// before the moments: a card slides to its place and nothing else moves. A
// choice is kept in `localStorage`, so it holds for the next game too. Where
// storage is blocked it holds until the page is closed.

import { useSyncExternalStore } from "react";

const FANCY = "lunar-base.fancy";
const SOUND = "lunar-base.sound";
const MUSIC = "lunar-base.music";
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

/** The player's own choice of fancy visuals. On until they switch it off. */
export function fancyWanted(): boolean {
  return read(FANCY) !== "off";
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

/** The player's own choice of background music, which the sound switch rules: on until they switch it off. */
export function musicWanted(): boolean {
  return read(MUSIC) !== "off";
}

export function setMusicWanted(on: boolean): void {
  write(MUSIC, on ? "on" : "off");
}

/** Tells `listener` when a switch or the system's setting changes. */
export const watchSwitches = subscribe;

export function useFancyWanted(): boolean {
  return useSyncExternalStore(subscribe, fancyWanted);
}

export function useSoundWanted(): boolean {
  return useSyncExternalStore(subscribe, soundWanted);
}

export function useMusicWanted(): boolean {
  return useSyncExternalStore(subscribe, musicWanted);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, reducedMotion);
}

/** For tests: every switch is as it is at first. */
export function resetSwitches(): void {
  kept.clear();
  try {
    window.localStorage.clear();
  } catch {
    // Storage can be blocked: there is nothing kept there then.
  }
  for (const listener of listeners) listener();
}
